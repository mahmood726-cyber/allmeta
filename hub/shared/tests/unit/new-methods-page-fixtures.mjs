// Page-level golden values; provenance and settings are in
// validation/new-methods-page/RESULTS.md. These are never loaded by the page.
export const examples = {
  'ce-meta': { cost: -77.88235294117648, effectiveness: 0.02611764705882353, icer: -2981.9819819819822, arc_cb: -5056.818181818182, arc_ccb: 1677.4193548387098 },
  'poisson-tte': { log_ratio: -0.35667494393873234, log_ratio_lo: -0.6621130864575544, log_ratio_hi: -0.05123680141991027, se: 0.1558387444947941 },
  'nma-design-influence': { tau: 0.32530575377928356, design_4_W: 136.94118528058397, design_4_psi: 99.12911936442364 },
  'fiducial-re': { median: 0.32144739811451517, median_lo: -0.10703899335076902, median_hi: 0.7241156460268572 },
  'surrogate-roc': { auc: 2 / 3, auc_lo: 0.13323203553046126, ste: 2, splits: 902, split_ste: 4 }
};
export const limits = {
  'ce-meta': 'costs in one currency and year; ICER arc is approximate; Ratio method needs N; 3+ studies; quadrant counts are descriptive.',
  'poisson-tte': 'common-effect only; arms with zero events use person-time; all-zero arm refused; base R glm on the same pseudo-data gives the same fit, so this is convenience not a new estimator.',
  'nma-design-influence': 'needs a connected network; bootstrap B≥2000 for stable O-values; bridge designs skipped; borderline O-values (≈0.05) must be shown as borderline; tau² for one-study designs is set to 0.',
  'fiducial-re': '3+ studies (two-study example NOT reproduced: do not offer k=2); estimate is the median.',
  'surrogate-roc': 'pROC already gives AUC/CI/Youden, only the surrogate-threshold use is new; Table S2 data not shipped.'
};
