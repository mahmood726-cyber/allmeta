/* Hub layout: 10 ordered groups, plus the pages the hub does not list.
 *
 * hub/projects.js stays the full catalogue (every page, every field). This file
 * only decides how the hub groups and lists it, so other PRs can keep adding
 * entries to projects.js without touching the layout. Key = the entry's folder
 * without the leading "allmeta/". Pages are never deleted: hidden and unlisted
 * pages keep their folder and URL.
 */
window.HUB_GROUPS = [
  { id: "plan",       label: "1. Plan & search the review" },
  { id: "appraise",   label: "2. Screen, extract & appraise" },
  { id: "pairwise",   label: "3. Pairwise & rare-event pooling" },
  { id: "hetero",     label: "4. Heterogeneity, dependence & dose-response" },
  { id: "smallstudy", label: "5. Small-study effects & robustness" },
  { id: "network",    label: "6. Network meta-analysis" },
  { id: "survival",   label: "7. Time-to-event, IPD & surrogates" },
  { id: "bayes",      label: "8. Bayesian, decision & trial design" },
  { id: "diagnostic", label: "9. Diagnostics, prediction & effect-size tools" },
  { id: "platform",   label: "10. Living evidence, reporting & platform" }
];

window.HUB_GROUP_OF = {
  "design": "plan", "pico": "plan", "prospero-templater": "plan", "search": "plan",
  "search-translator": "plan", "search-completeness": "plan", "citation-chaser": "plan",

  "screen": "appraise", "citation-dedup": "appraise", "extract": "appraise", "rct-extractor": "appraise",
  "revman-importer": "appraise", "rayyanreplacement": "appraise", "rob": "appraise", "rob2": "appraise",
  "robins-i": "appraise", "robins-e": "appraise", "quadas-2": "appraise", "rob-traffic-light": "appraise",
  "amstar-2": "appraise", "cerqual": "appraise", "inspect-sr": "appraise", "grade-sof": "appraise", "etd": "appraise", "guideline": "appraise",
  "reporting-bias": "appraise", "thematic-synthesis": "appraise",

  "analyse-my-data": "pairwise", "review-dashboard": "pairwise", "review-checker": "pairwise", "assumption-sliders": "pairwise", "proportion-ma": "pairwise", "mh-peto": "pairwise", "rare-events-glmm": "pairwise",
  "beta-binomial-ma": "pairwise", "exact-rare-events": "pairwise", "rate-glmm": "pairwise",
  "prediction-interval-ma": "pairwise", "bma-tau-priors": "pairwise", "rve-meta": "pairwise",
  "forest-plot": "pairwise", "influence": "pairwise", "gosh": "pairwise", "cumulative-subgroup": "pairwise",
  "fragility": "pairwise",

  "heterogeneity": "hetero", "meta-regression": "hetero", "gosh-metareg": "hetero", "multilevel-ma": "hetero",
  "crossed-ma": "hetero", "multivariate-ma": "hetero", "multivariate-outcomes": "hetero",
  "multi-outcome-ma": "hetero", "quantile-ma": "hetero", "dose-response-ma": "hetero",
  "multiplicative-ma": "hetero", "personalised-te": "hetero", "transportability": "hetero",

  "pubbias-tests": "smallstudy", "copas": "smallstudy", "limit-ma": "smallstudy", "p-curve": "smallstudy",
  "pet-peese": "smallstudy", "funnel-plot": "smallstudy", "registry-pubbias": "smallstudy", "robma": "smallstudy",
  "benford-screen": "smallstudy", "vibration-of-effects": "smallstudy", "missing-outcome-ma": "smallstudy",
  "spec-collapse": "smallstudy",

  "cross-network": "network", "multi-outcome-nma": "network", "nma-meta-reg": "network",
  "nma-survival-nph": "network", "nmi": "network", "bayesian-nma": "network", "bucher": "network",
  "cinema": "network", "component-nma": "network", "multiplicative-nma": "network",
  "nma-dose-response-app": "network", "nma-global-inconsistency": "network", "nma-inconsistency": "network",
  "poth": "network", "transitivity": "network", "transported-nma": "network",

  "rmst-ma": "survival", "km-reconstructor": "survival", "registry-survival": "survival",
  "surrogate-validation": "survival", "new-methods": "survival", "IPD-Meta-Pro": "survival",

  "bayesian-ma": "bayes", "bayesian-mcmc": "bayes", "mapriors": "bayes", "reverse-bayes": "bayes",
  "tsa": "bayes", "sequential-ma": "bayes", "gsdesign": "bayes", "powerma": "bayes", "mcid": "bayes",
  "benefit-risk": "bayes", "HTA": "bayes", "adaptsim": "bayes",

  "dta-sroc": "diagnostic", "hsroc": "diagnostic", "dta-glmm": "diagnostic", "prediction-model-ma": "diagnostic",
  "correlation-ma": "diagnostic", "effect-size-converter": "diagnostic", "evalue": "diagnostic",
  "median-to-mean": "diagnostic", "cardiooracle": "diagnostic", "nice-cardiology-guidance": "diagnostic",
  "al-mizan": "diagnostic",

  "living-meta": "platform", "everything-model": "platform", "evidenceos": "platform", "living-rob-pool": "platform",
  "cross-design": "platform", "cardiosynth": "platform", "umbrella-overlap": "platform", "prisma-flow": "platform",
  "prisma-checklist": "platform", "prisma-screen": "platform", "prisma-nma": "platform", "paper": "platform",
  "workbench": "platform", "project": "platform", "review-project": "platform", "synthesis-journal": "platform",
  "webr-validator": "platform", "webr-studio": "platform", "parity": "platform", "local-install": "platform",
  "local-ai": "platform", "checked-against-r": "platform"
};

/* Retired standalone pages: not listed in the hub (folders stay, URLs still work). */
window.HUB_RETIRED = [
  "focus-studio", "kanban-lab", "evidence-board", "Pairwiseai", "Truthcert1", "nma-pro-v2", "dosehtml"
];

/* Legacy Shinylive exports: reachable by link, not listed in the hub. */
window.HUB_UNLISTED = [
  "r-shiny/annualised-plot", "r-shiny/dta-diagnostic", "r-shiny/mean-single-group"
];

/* The page the hub puts first, above the search box. */
window.HUB_FRONT_DOOR = "analyse-my-data";

/* Common starting points shown above the catalogue (hand-picked, not a usage ranking).
 * Order is the display order. Every tool, including these, stays in the catalogue. */
window.HUB_STARTING_POINTS = [
  "analyse-my-data", "review-dashboard", "forest-plot", "rob2",
  "prisma-flow", "grade-sof", "bayesian-nma", "dta-sroc"
];
