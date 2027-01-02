# Class-4 hub pages: live R comparison (GitHub Actions)

Workflow: `.github/workflows/validation-class4.yml` (runs on pull requests touching this folder, or by hand). One job per page:
seeded synthetic inputs (`inputs.mjs`, no real data) -> R, freshly installed in the job (`panels/<panel>.R`) -> the page's own engine
loaded in Node (`panels/<panel>.mjs`) -> `compare.py`. Both sides write a flat `{"group|field": value}` map; `null` = refused / NA.
`compare.py` prints every difference and fails on any unexplained one (default tolerance 1e-6 absolute-or-relative, per-panel
overrides in `tols/<panel>.json`, known causes in `expected/<panel>.json`). ML/REML fits where page and R stop at different
optima are adjudicated by the log-likelihood: the higher one is the better optimum; a page at the lower one fails.

| Page | Page engine | R counterpart |
|---|---|---|
| prediction-interval-ma | shared/pima.js | pimeta::pima / cima (HTS, HK, SJ, KR, APX, PL, BC, bootstrap) |
| multilevel-ma | shared/multilevel-reml.js, multilevel-ma/che-engine.js | metafor::rma.mv (+ vcalc), clubSandwich::coef_test CR2, metafor::robust |
| multi-outcome-ma | shared/multi-outcome-ma.js | metafor::rma.mv(struct = "UN"), rma |
| gosh | gosh/estimators.js, gosh/exact-enum.js | metafor::gosh on rma(method = ...) |
| rare-events-glmm | shared/rare-events-glmm.js | metafor::rma.glmm (UM.FS, UM.RS, CM.AL, CM.EL) |
| nma-inconsistency | inline engine of nma-inconsistency/index.html | netmeta (netsplit, decomp.design), the function definitions of validate/multiarm-oracle.R |
| dose-response-ma | shared/dose-response.js fitDR | dosresmeta::dosresmeta through hub/shared/tests/_dr_parity_gen.R fitone() |
| HTA | HTA/src/engine/metaMethods.js | metafor::rma (DL, REML, PM, EB; z and adhoc) |
