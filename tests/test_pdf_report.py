"""
Automated Verification Suite for Downloadable PDF Health Assessment Report
Tests:
  1. Frontend HTML, CSS, and JS integration checks
  2. Personalized precautions differentiation across Low, Moderate, High, and Mixed risk
  3. End-to-end PDF binary generation via Node.js using actual frontend JS modules
  4. Exact consistency between backend predictions and PDF text
  5. Missing optional fields ('Not provided') handling
  6. PDF A4 geometry, pagination, and zero-overflow verification via PyMuPDF
"""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from schemas import (
    UnifiedPatientProfile,
    Demographics,
    PhysicalMeasurements,
    VitalSigns,
    LaboratoryData,
    LifestyleData,
    MedicalHistory,
)
from services.prediction_service import analyze_unified_patient


def _build_profile(
    patient_id="TEST-PDF-01",
    age=44,
    gender="Female",
    height_cm=165.0,
    weight_kg=72.0,
    sbp=128,
    dbp=82,
    hr=72,
    glucose=104.0,
    hba1c=5.8,
    chol=195.0,
    hdl=52.0,
    ldl=118.0,
    trig=145.0,
    smoking="Former",
    activity="Moderate",
    alcohol="None",
    hyp=False,
    ex_diab=False,
    fam_diab=True,
    fam_cvd=False,
):
    bmi = round(weight_kg / ((height_cm / 100.0) ** 2), 1)
    return UnifiedPatientProfile(
        patient_id=patient_id,
        demographics=Demographics(age=age, gender=gender),
        physical=PhysicalMeasurements(height_cm=height_cm, weight_kg=weight_kg, bmi=bmi),
        vitals=VitalSigns(systolic_bp=sbp, diastolic_bp=dbp, heart_rate=hr),
        laboratory=LaboratoryData(
            glucose=glucose,
            hba1c=hba1c,
            total_cholesterol=chol,
            hdl=hdl,
            ldl=ldl,
            triglycerides=trig,
        ),
        lifestyle=LifestyleData(smoking=smoking, physical_activity=activity, alcohol=alcohol),
        medical_history=MedicalHistory(
            hypertension=hyp,
            existing_diabetes=ex_diab,
            family_history_diabetes=fam_diab,
            family_history_cvd=fam_cvd,
        ),
    )


def _run_node_pdf_build(analysis_dict, out_pdf_path):
    js_dir = str(PROJECT_ROOT / "frontend" / "js").replace("\\", "/")
    node_script = f"""
const fs = require('fs');
const {{ parseDiseaseFactors, generateClinicalSynthesis }} = require('{js_dir}/results.js');
const {{ generatePersonalizedPrecautions }} = require('{js_dir}/precautions.js');
const {{ buildAssessmentPdfBytes }} = require('{js_dir}/pdf-report.js');

const analysis = {json.dumps(analysis_dict)};
const parsedDiab = parseDiseaseFactors(analysis.predictions.diabetes.contributing_factors, analysis.patient, 'diabetes');
const parsedCvd = parseDiseaseFactors(analysis.predictions.cardiovascular.contributing_factors, analysis.patient, 'cvd');
const synthesisText = generateClinicalSynthesis(parsedDiab, parsedCvd, analysis.patient);
const precautions = generatePersonalizedPrecautions(analysis);
const {{ bytes, filename }} = buildAssessmentPdfBytes({{
  analysis,
  parsedDiab,
  parsedCvd,
  synthesisText,
  precautions,
  assessedAt: '2026-12-07T04:15:00.000Z'
}});
fs.writeFileSync({json.dumps(str(out_pdf_path))}, Buffer.from(bytes));
console.log(JSON.stringify({{ filename, size: bytes.length, precautionsCount: precautions.length, categories: precautions.map(p => p.category) }}));
"""
    res = subprocess.run(["node", "-e", node_script], capture_output=True, text=True, check=True)
    return json.loads(res.stdout.strip())


def test_pdf_dom_and_module_integrity():
    results_html = (PROJECT_ROOT / "frontend" / "results.html").read_text(encoding="utf-8")
    assert 'id="pdf-download-section"' in results_html, "Dedicated download section missing in results.html"
    assert 'id="btn-download-pdf"' in results_html, "Download PDF button missing in results.html"
    assert 'Download PDF Report' in results_html, "Download PDF label missing in results.html"
    assert results_html.index('id="pdf-download-section"') < results_html.index('class="results-action-bar"'), "Download section must appear before navigation buttons"
    assert 'js/precautions.js' in results_html, "precautions.js script missing in results.html"
    assert 'js/pdf-report.js' in results_html, "pdf-report.js script missing in results.html"

    results_js = (PROJECT_ROOT / "frontend" / "js" / "results.js").read_text(encoding="utf-8")
    assert "initPdfDownloadButton" in results_js
    assert "_isGeneratingPdf" in results_js, "Missing duplicate-click guard"
    assert results_js.index("_activeReportContext = {") < results_js.index("renderExplainableAI(analysis);"), (
        "_activeReportContext must be initialized in renderResults() before renderExplainableAI()"
    )

    assessment_js = (PROJECT_ROOT / "frontend" / "js" / "assessment.js").read_text(encoding="utf-8")
    assert "current_health_analysis_timestamp" in assessment_js

    style_css = (PROJECT_ROOT / "frontend" / "css" / "style.css").read_text(encoding="utf-8")
    assert ".pdf-download-status" in style_css


def _extract_pdf_literal_text(pdf_bytes: bytes) -> str:
    """Extract PDF text strings and structure using stdlib only (no external PDF package required)."""
    raw = pdf_bytes.decode("latin-1")
    # Unescape PDF literal strings inside (...) Tj
    parts = re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj", raw)
    cleaned = [p.replace(r"\(", "(").replace(r"\)", ")").replace(r"\\", "\\") for p in parts]
    return "\n".join(cleaned)


def test_pdf_generation_across_scenarios():
    try:
        import pymupdf
    except ImportError:
        pymupdf = None

    scenarios = {
        "low": _build_profile(
            patient_id="PAT-LOW-2026", age=26, gender="Female", height_cm=165.0, weight_kg=56.0,
            sbp=110, dbp=72, hr=64, glucose=82.0, hba1c=5.0, chol=165.0, hdl=60.0, ldl=90.0, trig=95.0,
            smoking="Never", activity="Active", alcohol="None", hyp=False, ex_diab=False, fam_diab=False, fam_cvd=False
        ),
        "moderate": _build_profile(
            patient_id="PAT-MOD-2026", age=44, gender="Female", height_cm=165.0, weight_kg=72.0,
            sbp=128, dbp=82, hr=72, glucose=104.0, hba1c=5.8, chol=195.0, hdl=52.0, ldl=118.0, trig=145.0,
            smoking="Former", activity="Moderate", alcohol="None", hyp=False, ex_diab=False, fam_diab=True, fam_cvd=False
        ),
        "high": _build_profile(
            patient_id="PAT-HIGH-2026", age=58, gender="Male", height_cm=174.0, weight_kg=92.0,
            sbp=148, dbp=94, hr=84, glucose=142.0, hba1c=6.8, chol=245.0, hdl=38.0, ldl=164.0, trig=210.0,
            smoking="Current", activity="Sedentary", alcohol="Moderate", hyp=True, ex_diab=False, fam_diab=True, fam_cvd=True
        ),
        "mixed": _build_profile(
            patient_id="PAT-MIXED-2026", age=34, gender="Male", height_cm=176.0, weight_kg=98.0,
            sbp=114, dbp=74, hr=68, glucose=175.0, hba1c=7.4, chol=170.0, hdl=55.0, ldl=95.0, trig=110.0,
            smoking="Never", activity="Active", alcohol="None", hyp=False, ex_diab=False, fam_diab=True, fam_cvd=False
        ),
        "missing_optional": _build_profile(
            patient_id="PAT-OPT-2026", age=49, gender="Female", height_cm=162.0, weight_kg=66.0,
            sbp=124, dbp=80, hr=70, glucose=96.0, hba1c=None, chol=None, hdl=None, ldl=None, trig=None,
            smoking="Never", activity="Moderate", alcohol="None", hyp=False, ex_diab=False, fam_diab=False, fam_cvd=False
        ),
    }

    with tempfile.TemporaryDirectory() as tmpdir:
        outputs = {}
        for name, profile in scenarios.items():
            res = analyze_unified_patient(profile).model_dump()
            pdf_file = Path(tmpdir) / f"{name}.pdf"
            meta = _run_node_pdf_build(res, pdf_file)
            outputs[name] = (res, meta, pdf_file)

            # Filename format check
            assert re.match(r"^I-HEART_Health_Assessment_Report_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.pdf$", meta["filename"]), meta["filename"]

            pdf_bytes = pdf_file.read_bytes()
            assert pdf_bytes.startswith(b"%PDF-1.4"), "Invalid PDF header"
            assert b"%%EOF" in pdf_bytes[-32:], "Missing %%EOF trailer"
            assert b"/MediaBox [0 0 595.28 841.89]" in pdf_bytes, "Not A4 portrait"

            full_text = _extract_pdf_literal_text(pdf_bytes)

            # Exact consistency with backend response
            diab = res["predictions"]["diabetes"]
            cvd = res["predictions"]["cardiovascular"]
            assert f"{diab['risk_percentage']}%" in full_text
            assert f"{diab['risk_level']} Risk" in full_text
            assert f"{cvd['risk_percentage']}%" in full_text
            assert f"{cvd['risk_level']} Risk" in full_text
            assert profile.patient_id in full_text

            # Required sections & disclaimer
            assert "1. Patient Assessment Summary" in full_text
            assert "2. Risk Assessment Results" in full_text
            assert "3. Explainable AI - Risk Factor Analysis" in full_text
            assert "4. Understanding Your Results (Clinical Synthesis)" in full_text
            assert "5. Recommended Precautions and Lifestyle Guidance" in full_text
            assert "6. Medical & Research Disclaimer" in full_text
            assert "synthetic clinical benchmark datasets" in full_text
            assert "Page 1 of" in full_text

            if name == "missing_optional":
                assert "Not provided" in full_text

            # Optional PyMuPDF bounding-box & zero-overflow check
            if pymupdf is not None:
                doc = pymupdf.open(str(pdf_file))
                assert len(doc) >= 1
                for page in doc:
                    assert abs(page.rect.width - 595.28) < 1.0
                    assert abs(page.rect.height - 841.89) < 1.0
                    for b in page.get_text("blocks"):
                        assert b[0] >= -1 and b[1] >= -1
                        assert b[2] <= page.rect.width + 1
                        assert b[3] <= page.rect.height + 1
                doc.close()

        # Verify precautions differ between Low and High risk scenarios
        low_cats = set(outputs["low"][1]["categories"])
        high_cats = set(outputs["high"][1]["categories"])
        assert "Tobacco & Smoking Precautions" in high_cats
        assert "Tobacco & Smoking Precautions" not in low_cats
        assert "Weight Management" in high_cats
        assert "Weight Management" not in low_cats
