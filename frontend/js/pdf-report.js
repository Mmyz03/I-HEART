/**
 * I-HEART — Local Client-Side A4 PDF Report Generator (Pure JS PDF 1.4)
 * Generates a clean, printable healthcare-style A4 assessment report without
 * external CDN libraries or third-party servers.
 */

(function (global) {
  'use strict';

  // A4 Portrait dimensions in PDF points (1 pt = 1/72 inch)
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const MARGIN_L = 42;
  const MARGIN_R = 42;
  const MARGIN_TOP = 46;
  const MARGIN_BOT = 46;
  const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R; // 511.28 pt

  // Standard Helvetica character width approximations (per 1000 units)
  const NARROW_CHARS = new Set('ijlI!|.,:;\'"` ');
  const MEDIUM_NARROW = new Set('frt[]()-/\\');
  const WIDE_CHARS = new Set('mwMWGOQ@#%&');

  function charWidth(ch) {
    if (NARROW_CHARS.has(ch)) return 278;
    if (MEDIUM_NARROW.has(ch)) return 360;
    if (WIDE_CHARS.has(ch)) return 780;
    if (ch >= 'A' && ch <= 'Z') return 675;
    if (ch >= '0' && ch <= '9') return 556;
    return 520;
  }

  function measureText(str, fontSize, isBold) {
    const s = String(str || '');
    let total = 0;
    for (let i = 0; i < s.length; i++) {
      total += charWidth(s[i]);
    }
    const factor = isBold ? 1.05 : 1.0;
    return (total / 1000) * fontSize * factor;
  }

  /**
   * Sanitizes Unicode characters unsupported by WinAnsiEncoding (PDF Type1 Helvetica)
   * into clean ASCII / WinAnsi equivalents so no missing glyphs appear.
   */
  function toPdfWinAnsi(str) {
    return String(str == null ? '' : str)
      .replace(/\u2014/g, ' - ')
      .replace(/\u2013/g, '-')
      .replace(/\u2022/g, '*')
      .replace(/\u00b2/g, '^2')
      .replace(/\u2265/g, '>=')
      .replace(/\u2264/g, '<=')
      .replace(/\u00b1/g, '+/-')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
  }

  function pdfEscape(str) {
    return toPdfWinAnsi(str)
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function wrapText(text, maxWidth, fontSize, isBold) {
    const clean = toPdfWinAnsi(text).replace(/\s+/g, ' ').trim();
    if (!clean) return [''];
    const words = clean.split(' ');
    const lines = [];
    let current = '';

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      const candidate = current ? current + ' ' + w : w;
      if (measureText(candidate, fontSize, isBold) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Break oversized single token if needed
        if (measureText(w, fontSize, isBold) > maxWidth) {
          let chunk = '';
          for (let j = 0; j < w.length; j++) {
            if (measureText(chunk + w[j], fontSize, isBold) <= maxWidth) {
              chunk += w[j];
            } else {
              if (chunk) lines.push(chunk);
              chunk = w[j];
            }
          }
          current = chunk;
        } else {
          current = w;
        }
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  // RGB color helpers (0..1)
  function rgb(hex) {
    const h = hex.replace('#', '');
    const r = parseInt(h.substring(0, 2), 16) / 255;
    const g = parseInt(h.substring(2, 4), 16) / 255;
    const b = parseInt(h.substring(4, 6), 16) / 255;
    return [r.toFixed(3), g.toFixed(3), b.toFixed(3)];
  }

  const PALETTE = {
    teal: '#0D9488',
    tealDark: '#0F766E',
    blue: '#2563EB',
    navy: '#0F172A',
    slate: '#334155',
    muted: '#64748B',
    border: '#CBD5E1',
    bgLight: '#F8FAFC',
    bgTeal: '#F0FDFA',
    bgBlue: '#EFF6FF',
    bgAmber: '#FFFBEB',
    low: '#059669',
    lowBg: '#ECFDF5',
    mod: '#D97706',
    modBg: '#FFFBEB',
    high: '#E11D48',
    highBg: '#FFF1F2',
    white: '#FFFFFF'
  };

  function getRiskColors(level) {
    const l = (level || '').toLowerCase();
    if (l === 'high') return { fg: PALETTE.high, bg: PALETTE.highBg };
    if (l === 'moderate') return { fg: PALETTE.mod, bg: PALETTE.modBg };
    return { fg: PALETTE.low, bg: PALETTE.lowBg };
  }

  /**
   * Stateful multi-page PDF document writer
   */
  class PdfWriter {
    constructor(meta) {
      this.meta = meta;
      this.pages = [];
      this.cur = [];
      this.y = PAGE_H - MARGIN_TOP;
      this.newPage(true);
    }

    newPage(isFirst) {
      if (this.cur.length > 0) {
        this.pages.push(this.cur.join('\n'));
      }
      this.cur = [];
      this.y = PAGE_H - MARGIN_TOP;
      if (!isFirst) {
        // Compact running header on pages 2+
        this.text(MARGIN_L, PAGE_H - 26, 'I-HEART - Health Risk Assessment Report', 8.5, 'F2', PALETTE.muted);
        this.textRight(PAGE_W - MARGIN_R, PAGE_H - 26, `Patient ID: ${this.meta.patientId}`, 8.5, 'F1', PALETTE.muted);
        this.line(MARGIN_L, PAGE_H - 32, PAGE_W - MARGIN_R, PAGE_H - 32, PALETTE.border, 0.6);
        this.y = PAGE_H - 48;
      }
    }

    ensureSpace(neededHeight) {
      if (this.y - neededHeight < MARGIN_BOT + 18) {
        this.newPage(false);
      }
    }

    fillRect(x, yBottom, w, h, hex) {
      const [r, g, b] = rgb(hex);
      this.cur.push(`q ${r} ${g} ${b} rg ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`);
    }

    strokeRect(x, yBottom, w, h, hex, lw = 0.7) {
      const [r, g, b] = rgb(hex);
      this.cur.push(`q ${r} ${g} ${b} RG ${lw} w ${x.toFixed(2)} ${yBottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`);
    }

    line(x1, y1, x2, y2, hex, lw = 0.7) {
      const [r, g, b] = rgb(hex);
      this.cur.push(`q ${r} ${g} ${b} RG ${lw} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`);
    }

    text(x, y, str, size, fontKey = 'F1', hex = PALETTE.navy) {
      const [r, g, b] = rgb(hex);
      this.cur.push(`BT /${fontKey} ${size} Tf ${r} ${g} ${b} rg ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfEscape(str)}) Tj ET`);
    }

    textRight(xRight, y, str, size, fontKey = 'F1', hex = PALETTE.navy) {
      const w = measureText(toPdfWinAnsi(str), size, fontKey === 'F2');
      this.text(xRight - w, y, str, size, fontKey, hex);
    }

    drawPulseIcon(x, yBottom, boxSize) {
      // I-HEART ECG waveform icon inside rounded/clean badge
      this.fillRect(x, yBottom, boxSize, boxSize, PALETTE.teal);
      const s = boxSize / 24;
      const pts = [
        [2, 12], [6, 12], [9, 3], [15, 21], [18, 12], [22, 12]
      ];
      const cmds = pts.map((pt, idx) => {
        const px = x + pt[0] * s;
        // SVG y is top-down; PDF y is bottom-up
        const py = yBottom + (24 - pt[1]) * s;
        return `${px.toFixed(2)} ${py.toFixed(2)} ${idx === 0 ? 'm' : 'l'}`;
      });
      this.cur.push(`q 1 1 1 RG 1.8 w 1 J 1 j ${cmds.join(' ')} S Q`);
    }

    sectionHeading(title, extraFollowSpace = 0) {
      this.ensureSpace(28 + extraFollowSpace);
      this.y -= 6;
      this.text(MARGIN_L, this.y, title, 11.5, 'F2', PALETTE.navy);
      this.y -= 5;
      this.line(MARGIN_L, this.y, PAGE_W - MARGIN_R, this.y, PALETTE.teal, 1.1);
      this.y -= 12;
    }

    finalize() {
      if (this.cur.length > 0) {
        this.pages.push(this.cur.join('\n'));
      }
      const total = this.pages.length;
      const finalizedPages = this.pages.map((stream, idx) => {
        const pageNum = idx + 1;
        const [r, g, b] = rgb(PALETTE.muted);
        const [lr, lg, lb] = rgb(PALETTE.border);
        const footerY = 26;
        const leftText = 'I-HEART Academic Health Risk Screening Prototype - Not a Medical Diagnosis';
        const rightText = `Page ${pageNum} of ${total}`;
        const rw = measureText(rightText, 8.5, false);
        const footerCmds = [
          `q ${lr} ${lg} ${lb} RG 0.6 w ${MARGIN_L} ${footerY + 11} m ${PAGE_W - MARGIN_R} ${footerY + 11} l S Q`,
          `BT /F1 8.5 Tf ${r} ${g} ${b} rg ${MARGIN_L} ${footerY} Td (${pdfEscape(leftText)}) Tj ET`,
          `BT /F1 8.5 Tf ${r} ${g} ${b} rg ${(PAGE_W - MARGIN_R - rw).toFixed(2)} ${footerY} Td (${pdfEscape(rightText)}) Tj ET`
        ].join('\n');
        return stream + '\n' + footerCmds;
      });

      return buildPdfBinary(finalizedPages);
    }
  }

  /**
   * Assemble minimal valid PDF 1.4 byte buffer using built-in Type1 Helvetica fonts.
   */
  function buildPdfBinary(pageStreams) {
    const objects = [];
    const addObj = (body) => {
      objects.push(body);
      return objects.length; // 1-based obj id
    };

    const fontRegular = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const fontBold = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const fontItalic = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');

    const pagesPlaceholderId = addObj(''); // reserved for /Pages
    const pageIds = [];

    for (let i = 0; i < pageStreams.length; i++) {
      const stream = pageStreams[i];
      const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesPlaceholderId} 0 R ` +
        `/MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R /F3 ${fontItalic} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }

    objects[pagesPlaceholderId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
    const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesPlaceholderId} 0 R >>`);

    let out = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i++) {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefOffset = out.length;
    out += `xref\n0 ${objects.length + 1}\n`;
    out += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i++) {
      out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) {
      bytes[i] = out.charCodeAt(i) & 0xFF;
    }
    return bytes;
  }

  function formatDisplayDate(isoOrDate) {
    const d = isoOrDate ? new Date(isoOrDate) : new Date();
    const dt = isNaN(d.getTime()) ? new Date() : d;
    const pad = (n) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
  }

  function buildReportFilename(dateObj) {
    const dt = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const datePart = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    const timePart = `${pad(dt.getHours())}-${pad(dt.getMinutes())}-${pad(dt.getSeconds())}`;
    return `I-HEART_Health_Assessment_Report_${datePart}_${timePart}.pdf`;
  }

  function valOrNotProvided(val, unit = '') {
    if (val === null || val === undefined || val === '') return 'Not provided';
    return unit ? `${val} ${unit}` : String(val);
  }

  function boolLabel(flag) {
    return flag ? 'Yes' : 'No';
  }

  /**
   * Builds the complete PDF byte array for an assessment.
   * @param {Object} params
   * @returns {{ bytes: Uint8Array, filename: string }}
   */
  function buildAssessmentPdfBytes(params) {
    const {
      analysis,
      parsedDiab = [],
      parsedCvd = [],
      synthesisText = '',
      precautions = [],
      assessedAt = null
    } = params || {};

    if (!analysis || !analysis.patient || !analysis.predictions) {
      throw new Error('Cannot generate report: incomplete assessment data.');
    }

    const patient = analysis.patient;
    const preds = analysis.predictions;
    const demo = patient.demographics || {};
    const phys = patient.physical || {};
    const vitals = patient.vitals || {};
    const lab = patient.laboratory || {};
    const life = patient.lifestyle || {};
    const hist = patient.medical_history || {};

    const nowDate = new Date();
    const assessedDisplay = formatDisplayDate(assessedAt || nowDate);
    const patientId = patient.patient_id || 'PAT-DEMO';

    const w = new PdfWriter({ patientId });

    // ------------------------------------------------------------------
    // A. Report Header Banner (Page 1)
    // ------------------------------------------------------------------
    const hdrH = 62;
    w.fillRect(MARGIN_L, w.y - hdrH + 10, CONTENT_W, hdrH, PALETTE.bgLight);
    w.strokeRect(MARGIN_L, w.y - hdrH + 10, CONTENT_W, hdrH, PALETTE.border, 0.7);
    w.fillRect(MARGIN_L, w.y + 8, CONTENT_W, 3, PALETTE.teal);
    w.drawPulseIcon(MARGIN_L + 12, w.y - 34, 30);

    w.text(MARGIN_L + 50, w.y - 11, 'I-HEART - Intelligent Health Evaluation And Risk Tracking', 12, 'F2', PALETTE.navy);
    w.text(MARGIN_L + 50, w.y - 25, 'Health Risk Assessment Report', 10, 'F2', PALETTE.tealDark);
    w.text(MARGIN_L + 50, w.y - 39, `Patient ID: ${patientId}`, 8.5, 'F1', PALETTE.slate);
    w.textRight(PAGE_W - MARGIN_R - 12, w.y - 39, `Assessment Date & Time: ${assessedDisplay}`, 8.5, 'F1', PALETTE.slate);
    w.y -= hdrH + 6;

    // ------------------------------------------------------------------
    // B. Patient Assessment Summary (All 6 Categories)
    // ------------------------------------------------------------------
    w.sectionHeading('1. Patient Assessment Summary');

    const categories = [
      {
        title: 'Demographics',
        rows: [
          ['Patient Identifier', valOrNotProvided(patientId)],
          ['Age', valOrNotProvided(demo.age, 'years')],
          ['Biological Sex', valOrNotProvided(demo.gender)]
        ]
      },
      {
        title: 'Physical Measurements',
        rows: [
          ['Height', valOrNotProvided(phys.height_cm, 'cm')],
          ['Weight', valOrNotProvided(phys.weight_kg, 'kg')],
          ['Body Mass Index (BMI)', typeof phys.bmi === 'number' ? `${phys.bmi.toFixed(1)} kg/m^2` : 'Not provided']
        ]
      },
      {
        title: 'Vital Signs',
        rows: [
          ['Systolic Blood Pressure', valOrNotProvided(vitals.systolic_bp, 'mmHg')],
          ['Diastolic Blood Pressure', valOrNotProvided(vitals.diastolic_bp, 'mmHg')],
          ['Resting Heart Rate', valOrNotProvided(vitals.heart_rate, 'bpm')]
        ]
      },
      {
        title: 'Laboratory Data',
        rows: [
          ['Fasting Blood Glucose', valOrNotProvided(lab.glucose, 'mg/dL')],
          ['Glycated Hemoglobin (HbA1c)', valOrNotProvided(lab.hba1c, '%')],
          ['Total Cholesterol', valOrNotProvided(lab.total_cholesterol, 'mg/dL')],
          ['HDL / LDL / Triglycerides', `${valOrNotProvided(lab.hdl, 'mg/dL')} / ${valOrNotProvided(lab.ldl, 'mg/dL')} / ${valOrNotProvided(lab.triglycerides, 'mg/dL')}`]
        ]
      },
      {
        title: 'Lifestyle Factors',
        rows: [
          ['Tobacco Smoking Status', valOrNotProvided(life.smoking)],
          ['Physical Activity Level', valOrNotProvided(life.physical_activity)],
          ['Alcohol Consumption', valOrNotProvided(life.alcohol)]
        ]
      },
      {
        title: 'Medical History',
        rows: [
          ['Diagnosed Hypertension', boolLabel(hist.hypertension)],
          ['Existing Diabetes', boolLabel(hist.existing_diabetes)],
          ['Family History of Diabetes', boolLabel(hist.family_history_diabetes)],
          ['Family History of CVD', boolLabel(hist.family_history_cvd)]
        ]
      }
    ];

    const colGap = 10;
    const cardW = (CONTENT_W - colGap) / 2;

    for (let idx = 0; idx < categories.length; idx += 2) {
      const leftCat = categories[idx];
      const rightCat = categories[idx + 1];
      const maxRows = Math.max(leftCat.rows.length, rightCat ? rightCat.rows.length : 0);
      const boxH = 22 + maxRows * 14;
      w.ensureSpace(boxH + 6);

      const drawCatBox = (cat, bx) => {
        if (!cat) return;
        const yBot = w.y - boxH + 8;
        w.fillRect(bx, yBot, cardW, boxH, PALETTE.white);
        w.strokeRect(bx, yBot, cardW, boxH, PALETTE.border, 0.6);
        w.fillRect(bx, w.y - 10, cardW, 18, PALETTE.bgLight);
        w.text(bx + 8, w.y - 4, cat.title, 9, 'F2', PALETTE.navy);

        let ry = w.y - 23;
        for (const [lbl, val] of cat.rows) {
          w.text(bx + 8, ry, lbl + ':', 8.2, 'F1', PALETTE.muted);
          const isMissing = val === 'Not provided';
          const valLines = wrapText(val, cardW - 115, 8.2, !isMissing);
          w.textRight(bx + cardW - 8, ry, valLines[0], 8.2, isMissing ? 'F3' : 'F2', isMissing ? PALETTE.muted : PALETTE.navy);
          ry -= 14;
        }
      };

      drawCatBox(leftCat, MARGIN_L);
      drawCatBox(rightCat, MARGIN_L + cardW + colGap);
      w.y -= boxH + 6;
    }

    // ------------------------------------------------------------------
    // C. Risk Assessment Results
    // ------------------------------------------------------------------
    w.sectionHeading('2. Risk Assessment Results');

    const drawRiskCard = (title, domainLabel, accentHex, res, bx) => {
      const pct = typeof res.risk_percentage === 'number' ? res.risk_percentage : 0;
      const level = res.risk_level || 'Low';
      const note = res.summary_note || '';
      const rc = getRiskColors(level);
      const noteLines = wrapText(note, cardW - 18, 8.2, false);
      const boxH = 82 + noteLines.length * 10.5;
      return { title, domainLabel, accentHex, pct, level, rc, noteLines, boxH, bx };
    };

    const diabCard = drawRiskCard('Type 2 Diabetes', 'Metabolic Screening Pipeline', PALETTE.teal, preds.diabetes || {}, MARGIN_L);
    const cvdCard = drawRiskCard('Cardiovascular Disease', 'Cardiovascular Screening Pipeline', PALETTE.blue, preds.cardiovascular || {}, MARGIN_L + cardW + colGap);
    const riskBoxH = Math.max(diabCard.boxH, cvdCard.boxH);

    w.ensureSpace(riskBoxH + 8);
    [diabCard, cvdCard].forEach((c) => {
      const yBot = w.y - riskBoxH + 8;
      w.fillRect(c.bx, yBot, cardW, riskBoxH, PALETTE.white);
      w.strokeRect(c.bx, yBot, cardW, riskBoxH, PALETTE.border, 0.7);
      w.fillRect(c.bx, w.y + 5, cardW, 3, c.accentHex);

      w.text(c.bx + 9, w.y - 8, c.domainLabel, 7.5, 'F2', c.accentHex);
      w.text(c.bx + 9, w.y - 21, c.title, 10.5, 'F2', PALETTE.navy);

      // Risk Category Pill
      const badgeLabel = `${c.level} Risk`;
      const bw = measureText(badgeLabel, 8.5, true) + 14;
      const bxBadge = c.bx + cardW - 9 - bw;
      w.fillRect(bxBadge, w.y - 25, bw, 15, c.rc.bg);
      w.strokeRect(bxBadge, w.y - 25, bw, 15, c.rc.fg, 0.6);
      w.text(bxBadge + 7, w.y - 20.5, badgeLabel, 8.5, 'F2', c.rc.fg);

      // Score & Progress Bar
      w.text(c.bx + 9, w.y - 40, 'Model-Estimated Risk Score:', 8.5, 'F1', PALETTE.slate);
      w.textRight(c.bx + cardW - 9, w.y - 40, `${c.pct}%`, 12.5, 'F2', c.rc.fg);

      const barX = c.bx + 9;
      const barW = cardW - 18;
      const barY = w.y - 52;
      w.fillRect(barX, barY, barW, 7, '#E2E8F0');
      const fillW = Math.max(2, (Math.min(Math.max(c.pct, 0), 100) / 100) * barW);
      w.fillRect(barX, barY, fillW, 7, c.rc.fg);

      w.text(barX, barY - 10, 'Low (<35%)', 7, 'F1', PALETTE.muted);
      w.text(barX + barW * 0.36, barY - 10, 'Moderate (35-69%)', 7, 'F1', PALETTE.muted);
      w.textRight(barX + barW, barY - 10, 'High (>=70%)', 7, 'F1', PALETTE.muted);

      let ny = barY - 23;
      for (const nl of c.noteLines) {
        w.text(barX, ny, nl, 8.2, 'F1', PALETTE.slate);
        ny -= 10.5;
      }
    });
    w.y -= riskBoxH + 8;

    // ------------------------------------------------------------------
    // D. Explainable AI — Risk Factor Analysis
    // ------------------------------------------------------------------
    w.sectionHeading('3. Explainable AI - Risk Factor Analysis');

    const xaiIntro =
      'The factors below are generated by deterministic, rule-based clinical threshold comparisons on your submitted values. They provide transparent clinical context and do not represent SHAP/LIME scores, causal claims, or mathematical model-coefficient attributions.';
    const introLines = wrapText(xaiIntro, CONTENT_W, 8.5, false);
    w.ensureSpace(introLines.length * 11 + 8);
    for (const il of introLines) {
      w.text(MARGIN_L, w.y, il, 8.5, 'F3', PALETTE.muted);
      w.y -= 11;
    }
    w.y -= 4;

    const renderFactorSection = (sectionTitle, accentHex, factors) => {
      w.ensureSpace(26);
      w.text(MARGIN_L, w.y, sectionTitle, 10, 'F2', accentHex);
      w.y -= 13;

      if (!factors || factors.length === 0) {
        w.ensureSpace(22);
        w.text(MARGIN_L + 8, w.y, 'Detailed factor attribution is currently unavailable, but your risk prediction completed successfully.', 8.5, 'F3', PALETTE.muted);
        w.y -= 16;
        return;
      }

      for (const f of factors) {
        const valDisplay = f.unit ? `${f.value} ${f.unit}` : String(f.value || '--');
        const whyLines = wrapText(f.whyItMatters || '', CONTENT_W - 20, 8.3, false);
        const cardH = 38 + whyLines.length * 10.5;
        w.ensureSpace(cardH + 6);

        const yBot = w.y - cardH + 8;
        const statusColor = f.status === 'Elevated' ? PALETTE.high : (f.status === 'Normal' ? PALETTE.low : PALETTE.blue);
        const statusBg = f.status === 'Elevated' ? PALETTE.highBg : (f.status === 'Normal' ? PALETTE.lowBg : PALETTE.bgBlue);

        w.fillRect(MARGIN_L, yBot, CONTENT_W, cardH, PALETTE.white);
        w.strokeRect(MARGIN_L, yBot, CONTENT_W, cardH, PALETTE.border, 0.6);
        w.fillRect(MARGIN_L, yBot, 3, cardH, statusColor);

        // Top row: Name + Value + Badges
        w.text(MARGIN_L + 10, w.y - 5, `${f.index ? f.index + '. ' : ''}${f.name}: ${valDisplay}`, 9, 'F2', PALETTE.navy);

        const contribTxt = f.contributionText || '';
        const statusTxt = `Status: ${f.status || 'Relevant'}`;
        const sw = measureText(statusTxt, 7.5, true) + 10;
        const cw = measureText(contribTxt, 7.5, false) + 10;
        const sx = PAGE_W - MARGIN_R - 8 - sw;
        const cx = sx - 6 - cw;

        if (contribTxt) {
          w.fillRect(cx, w.y - 9, cw, 13, PALETTE.bgLight);
          w.text(cx + 5, w.y - 5, contribTxt, 7.5, 'F1', PALETTE.slate);
        }
        w.fillRect(sx, w.y - 9, sw, 13, statusBg);
        w.text(sx + 5, w.y - 5, statusTxt, 7.5, 'F2', statusColor);

        // Reference range
        w.text(MARGIN_L + 10, w.y - 19, `Reference Range: ${f.referenceRange || 'Standard baseline'}`, 8, 'F2', PALETTE.muted);

        // Explanation text
        let wy = w.y - 31;
        for (const wl of whyLines) {
          w.text(MARGIN_L + 10, wy, wl, 8.3, 'F1', PALETTE.slate);
          wy -= 10.5;
        }
        w.y -= cardH + 5;
      }
    };

    renderFactorSection('Type 2 Diabetes - Identified Factors', PALETTE.tealDark, parsedDiab);
    renderFactorSection('Cardiovascular Disease - Identified Factors', PALETTE.blue, parsedCvd);

    // ------------------------------------------------------------------
    // E. Understanding Your Results ("What this means" synthesis)
    // ------------------------------------------------------------------
    const synLines = wrapText(
      synthesisText || 'Your assessment values have been evaluated across both metabolic and cardiovascular screening pipelines.',
      CONTENT_W - 20,
      8.8,
      false
    );
    const synH = 22 + synLines.length * 11.5;
    w.sectionHeading('4. Understanding Your Results (Clinical Synthesis)', synH + 8);
    const synBot = w.y - synH + 8;
    w.fillRect(MARGIN_L, synBot, CONTENT_W, synH, PALETTE.bgTeal);
    w.strokeRect(MARGIN_L, synBot, CONTENT_W, synH, PALETTE.teal, 0.7);
    w.text(MARGIN_L + 10, w.y - 5, 'What This Means', 9.5, 'F2', PALETTE.tealDark);

    let sy = w.y - 19;
    for (const sl of synLines) {
      w.text(MARGIN_L + 10, sy, sl, 8.8, 'F1', PALETTE.navy);
      sy -= 11.5;
    }
    w.y -= synH + 8;

    // ------------------------------------------------------------------
    // F. Recommended Precautions and Lifestyle Guidance
    // ------------------------------------------------------------------
    const firstPrecH = precautions.length > 0
      ? 22 + wrapText(precautions[0].guidance, CONTENT_W - 20, 8.5, false).length * 11 + 5
      : 30;
    w.sectionHeading('5. Recommended Precautions and Lifestyle Guidance', firstPrecH);

    for (let i = 0; i < precautions.length; i++) {
      const item = precautions[i];
      const gLines = wrapText(item.guidance, CONTENT_W - 20, 8.5, false);
      const itemH = 22 + gLines.length * 11;
      w.ensureSpace(itemH + 5);

      const yBot = w.y - itemH + 8;
      w.fillRect(MARGIN_L, yBot, CONTENT_W, itemH, i % 2 === 0 ? PALETTE.white : PALETTE.bgLight);
      w.strokeRect(MARGIN_L, yBot, CONTENT_W, itemH, PALETTE.border, 0.5);

      w.text(MARGIN_L + 10, w.y - 5, `${i + 1}. ${item.category}`, 9, 'F2', PALETTE.navy);
      if (item.relevance) {
        w.textRight(PAGE_W - MARGIN_R - 10, w.y - 5, item.relevance, 8, 'F3', PALETTE.tealDark);
      }

      let gy = w.y - 18;
      for (const gl of gLines) {
        w.text(MARGIN_L + 10, gy, gl, 8.5, 'F1', PALETTE.slate);
        gy -= 11;
      }
      w.y -= itemH + 4;
    }

    // ------------------------------------------------------------------
    // G. Medical Disclaimer
    // ------------------------------------------------------------------
    const disclaimerText =
      'I-HEART is an academic health risk screening prototype developed for educational and research demonstration purposes. ' +
      'Its underlying machine learning models were trained using synthetic clinical benchmark datasets rather than prospective hospital cohorts. ' +
      'All reported risk percentages are model-estimated risk scores and not clinically validated absolute disease probabilities. ' +
      'This report is not a medical diagnosis, treatment plan, or substitute for professional medical advice. ' +
      'Please consult a qualified healthcare professional for confirmatory testing and individualized clinical evaluation.';

    const dLines = wrapText(disclaimerText, CONTENT_W - 22, 8.4, false);
    const dH = 22 + dLines.length * 11;
    w.sectionHeading('6. Medical & Research Disclaimer', dH + 6);
    const dBot = w.y - dH + 8;
    w.fillRect(MARGIN_L, dBot, CONTENT_W, dH, PALETTE.bgAmber);
    w.strokeRect(MARGIN_L, dBot, CONTENT_W, dH, PALETTE.mod, 0.8);
    w.fillRect(MARGIN_L, dBot, 3.5, dH, PALETTE.mod);
    w.text(MARGIN_L + 11, w.y - 5, 'Important Notice', 9, 'F2', PALETTE.mod);

    let dy = w.y - 18;
    for (const dl of dLines) {
      w.text(MARGIN_L + 11, dy, dl, 8.4, 'F1', PALETTE.navy);
      dy -= 11;
    }
    w.y -= dH + 6;

    return {
      bytes: w.finalize(),
      filename: buildReportFilename(nowDate)
    };
  }

  /**
   * Triggers browser file download for the generated PDF.
   */
  function downloadHealthReportPdf(params) {
    const { bytes, filename } = buildAssessmentPdfBytes(params);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 1000);
    return filename;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildAssessmentPdfBytes, buildReportFilename };
  }
  if (global) {
    global.buildAssessmentPdfBytes = buildAssessmentPdfBytes;
    global.downloadHealthReportPdf = downloadHealthReportPdf;
  }
})(typeof window !== 'undefined' ? window : globalThis);
