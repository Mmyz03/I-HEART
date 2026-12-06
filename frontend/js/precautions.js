/**
 * I-HEART — Personalized Rule-Based Precautions & Lifestyle Guidance
 * Separate from ML prediction and XAI factor attribution logic.
 * Generates medically responsible, non-prescriptive, non-diagnostic health guidance
 * tailored to the patient's submitted measurements and risk assessment.
 */

(function (global) {
  'use strict';

  /**
   * Generates tailored, rule-based lifestyle and monitoring precautions.
   * @param {Object} analysis - The AnalysisResponse object from /api/analyze
   * @returns {Array<{category: string, relevance: string, guidance: string}>}
   */
  function generatePersonalizedPrecautions(analysis) {
    if (!analysis || !analysis.patient || !analysis.predictions) {
      return [
        {
          category: 'Professional Medical Consultation',
          relevance: 'General',
          guidance:
            'Please consult a qualified healthcare professional to review your health parameters and determine appropriate screening or follow-up steps.'
        }
      ];
    }

    const p = analysis.patient;
    const demo = p.demographics || {};
    const phys = p.physical || {};
    const vitals = p.vitals || {};
    const lab = p.laboratory || {};
    const life = p.lifestyle || {};
    const hist = p.medical_history || {};

    const diabLevel = (analysis.predictions.diabetes && analysis.predictions.diabetes.risk_level) || 'Low';
    const cvdLevel = (analysis.predictions.cardiovascular && analysis.predictions.cardiovascular.risk_level) || 'Low';

    const items = [];

    // 1. Blood Glucose Management
    const glucose = typeof lab.glucose === 'number' ? lab.glucose : null;
    const hba1c = typeof lab.hba1c === 'number' ? lab.hba1c : null;

    if ((glucose !== null && glucose >= 126) || (hba1c !== null && hba1c >= 6.5)) {
      items.push({
        category: 'Blood Glucose Management',
        relevance: 'Elevated Glycemic Markers',
        guidance:
          'Your recorded glycemic values are above standard reference limits. Consider scheduling a prompt appointment with a qualified healthcare professional for confirmatory laboratory testing, and focus on limiting refined sugars and sugary beverages while spacing balanced meals evenly.'
      });
    } else if ((glucose !== null && glucose >= 100) || (hba1c !== null && hba1c >= 5.7) || diabLevel !== 'Low') {
      items.push({
        category: 'Blood Glucose Management',
        relevance: 'Intermediate Glycemic Focus',
        guidance:
          'Your glucose profile or diabetes screening tier warrants periodic glycemic monitoring. Favoring high-fiber whole grains, non-starchy vegetables, and lean proteins can help support steady blood sugar levels alongside routine follow-up.'
      });
    } else {
      items.push({
        category: 'Blood Glucose Management',
        relevance: 'Maintenance',
        guidance:
          'Your fasting glucose is within the standard reference range. Continue balanced meal timing and limit excess added sugars to support long-term metabolic wellness.'
      });
    }

    // 2. Blood Pressure Monitoring
    const sbp = typeof vitals.systolic_bp === 'number' ? vitals.systolic_bp : null;
    const dbp = typeof vitals.diastolic_bp === 'number' ? vitals.diastolic_bp : null;

    if ((sbp !== null && sbp >= 140) || (dbp !== null && dbp >= 90) || hist.hypertension) {
      items.push({
        category: 'Blood Pressure Monitoring',
        relevance: 'Elevated Blood Pressure / History',
        guidance:
          'Monitor resting blood pressure regularly using a properly sized cuff and keep a log to share with your clinician. Reducing dietary sodium, managing daily stress, and avoiding excessive caffeine may support healthier vascular pressure.'
      });
    } else if ((sbp !== null && sbp >= 130) || (dbp !== null && dbp >= 80) || cvdLevel !== 'Low') {
      items.push({
        category: 'Blood Pressure Monitoring',
        relevance: 'Preventive Monitoring',
        guidance:
          'Your resting blood pressure or cardiovascular screening tier suggests periodic blood pressure checks. Moderating salt intake and incorporating potassium-rich fruits and vegetables are supportive general habits.'
      });
    } else {
      items.push({
        category: 'Blood Pressure Monitoring',
        relevance: 'Maintenance',
        guidance:
          'Your recorded blood pressure is within the optimal baseline range. Continue routine blood pressure checks during standard wellness visits.'
      });
    }

    // 3. Healthy Dietary Habits & Lipid Awareness
    const chol = typeof lab.total_cholesterol === 'number' ? lab.total_cholesterol : null;
    const ldl = typeof lab.ldl === 'number' ? lab.ldl : null;
    const hdl = typeof lab.hdl === 'number' ? lab.hdl : null;
    const trig = typeof lab.triglycerides === 'number' ? lab.triglycerides : null;

    const hasLipidConcern =
      (chol !== null && chol >= 200) ||
      (ldl !== null && ldl >= 130) ||
      (trig !== null && trig >= 150) ||
      (hdl !== null && hdl < 40);

    if (hasLipidConcern) {
      items.push({
        category: 'Healthy Dietary Habits & Lipids',
        relevance: 'Lipid Panel Attention',
        guidance:
          'Your lipid measurements indicate an area to discuss with your physician. Emphasize soluble fiber (oats, legumes, vegetables), nuts, and unsaturated fats while limiting saturated fats, trans fats, and fried foods.'
      });
    } else {
      items.push({
        category: 'Healthy Dietary Habits',
        relevance: 'General Wellness',
        guidance:
          'Adopt a balanced dietary pattern rich in vegetables, whole grains, legumes, and lean protein sources, while moderating ultra-processed foods and excess dietary sodium.'
      });
    }

    // 4. Weight Management
    const bmi = typeof phys.bmi === 'number' ? phys.bmi : null;
    if (bmi !== null && bmi >= 30.0) {
      items.push({
        category: 'Weight Management',
        relevance: 'BMI in Obese Range',
        guidance:
          'Consider working with a healthcare provider or registered dietitian on a gradual, sustainable nutrition and activity plan aimed at supporting metabolic and cardiovascular comfort.'
      });
    } else if (bmi !== null && bmi >= 25.0) {
      items.push({
        category: 'Weight Management',
        relevance: 'BMI in Overweight Range',
        guidance:
          'Mindful portion sizes, reduced sugary drinks, and consistent daily movement can help support a healthy body weight over time.'
      });
    } else if (bmi !== null && bmi < 18.5) {
      items.push({
        category: 'Weight Management',
        relevance: 'BMI Below Reference Range',
        guidance:
          'Because your calculated BMI is below 18.5 kg/m², consider discussing balanced nutrient-dense meal planning with a healthcare professional.'
      });
    }

    // 5. Appropriate Physical Activity
    const activity = (life.physical_activity || '').toLowerCase();
    if (activity === 'sedentary') {
      items.push({
        category: 'Appropriate Physical Activity',
        relevance: 'Low Activity Level',
        guidance:
          'Gradually introduce light-to-moderate daily movement, such as short brisk walks and breaking up prolonged sitting. If you have elevated blood pressure or high cardiovascular risk, consult a clinician before starting vigorous exercise.'
      });
    } else if (activity === 'moderate') {
      items.push({
        category: 'Appropriate Physical Activity',
        relevance: 'Active Support',
        guidance:
          'Continue regular moderate-intensity aerobic movement (such as walking, cycling, or swimming) paired with light strength exercises as appropriate for your fitness level.'
      });
    } else if (activity === 'active') {
      items.push({
        category: 'Appropriate Physical Activity',
        relevance: 'Maintenance',
        guidance:
          'Maintain your consistent physical activity routine while prioritizing adequate hydration, warm-up, and recovery.'
      });
    }

    // 6. Smoking and Alcohol-Related Precautions
    const smoking = (life.smoking || '').toLowerCase();
    const alcohol = (life.alcohol || '').toLowerCase();

    if (smoking === 'current') {
      items.push({
        category: 'Tobacco & Smoking Precautions',
        relevance: 'Active Smoking',
        guidance:
          'Tobacco use is strongly associated with vascular strain. Consider speaking with a healthcare provider about structured smoking cessation programs, behavioral counseling, or local support resources.'
      });
    } else if (smoking === 'former') {
      items.push({
        category: 'Tobacco & Smoking Precautions',
        relevance: 'Former Smoker',
        guidance:
          'Continuing to remain tobacco-free provides ongoing cardiovascular benefits. Seek support if cravings arise.'
      });
    }

    if (alcohol === 'frequent') {
      items.push({
        category: 'Alcohol-Related Precautions',
        relevance: 'Frequent Alcohol Intake',
        guidance:
          'Frequent alcohol consumption can affect blood pressure, triglycerides, and glycemic control. Consider cutting back and discussing safe limits with a healthcare professional.'
      });
    } else if (alcohol === 'moderate') {
      items.push({
        category: 'Alcohol-Related Precautions',
        relevance: 'Moderate Intake',
        guidance:
          'Keep alcohol consumption within conservative limits or choose alcohol-free days to support blood pressure and metabolic stability.'
      });
    }

    // 7. Routine Health Checkups & Healthcare Consultation
    const isAnyHigh = diabLevel === 'High' || cvdLevel === 'High';
    const isAnyMod = diabLevel === 'Moderate' || cvdLevel === 'Moderate';
    const age = typeof demo.age === 'number' ? demo.age : null;

    if (isAnyHigh) {
      items.push({
        category: 'Routine Checkups & Clinical Consultation',
        relevance: 'Priority Follow-Up',
        guidance:
          'Because one or both screening categories are High, schedule an evaluation with a qualified healthcare professional to review these measurements, verify laboratory panels, and discuss individualized preventive care.'
      });
    } else if (isAnyMod || (age !== null && age >= 45) || hist.family_history_diabetes || hist.family_history_cvd) {
      items.push({
        category: 'Routine Checkups & Clinical Consultation',
        relevance: 'Scheduled Preventive Care',
        guidance:
          'Share this summary during your next routine clinical visit. Periodic monitoring of fasting glucose, HbA1c, blood pressure, and lipid panels is advisable given your intermediate indicators or family history.'
      });
    } else {
      items.push({
        category: 'Routine Checkups & Clinical Consultation',
        relevance: 'Routine Wellness',
        guidance:
          'Maintain routine annual or periodic preventive health checkups with a qualified healthcare professional to track metabolic and cardiovascular trends over time.'
      });
    }

    return items;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { generatePersonalizedPrecautions };
  }
  if (global) {
    global.generatePersonalizedPrecautions = generatePersonalizedPrecautions;
  }
})(typeof window !== 'undefined' ? window : globalThis);
