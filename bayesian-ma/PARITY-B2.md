# Optional sensitivity and frequentist comparisons

Open the second optional panel below the app, select a feature, and click
**Run selected comparison**. It reads the current study input above. Each result
is separate from the main analysis and the batch-1 conditional tools.

The conditional curve uses a comma-separated tau grid and its own normal or flat
effect prior. Its plot shows the conditional mean; the table also gives the SD.
These are fixed-tau calculations, not an integrated posterior or shrinkage trace.
I2 is a conditional fraction (0 to 1), using the usual typical within-study
variance. It requires at least two studies with positive SEs. For consistency
with bayesmeta, signed tau values produce the same conditional moments as their
absolute values, while negative tau returns NA for I2. Usually use tau >= 0.

DL, HE, HS, HSk, SJ, and EB provide intercept-only frequentist tau-squared
comparisons. The pooled comparison adds the inverse-variance mean, SE, normal
95% confidence limits, and z statistic for the selected method. These ignore the
effect prior. Signed SEs are squared, as in metafor's `sei` argument. DL, HS, and
HSk reject zero SEs; HE, SJ, and EB accept them. Undefined zero-SE pooled inference
is reported explicitly. A single study gives tau squared zero.

Results clear when study input or panel controls change, or a main-app data
button is clicked. Run again after a change. Input errors identify the row or
control and value. No user text is inserted as unescaped HTML.

Run `node --test bayesian-ma/tests/*.test.cjs` from the repository root.
`tests/parity-b2-oracle.R` regenerates `tests/fixtures/parity-b2-oracle.json`
from synthetic numerical cases using bayesmeta 3.5 and metafor 5.2-1. Set R_LIBS
to your installed libraries; optionally set P47_R_LIB for an additional library.
No package installation is performed. `node bayesian-ma/tests/b2-differences.cjs`
prints maximum errors using |app - R| / max(1, |R|). Limits are 1e-6 for closed
forms and 1e-4 for EB and its pooled results.

Integrated Bayesian inference, predictive and shrinkage distributions, Bayesian
meta-regression, and the other missing audit features remain unavailable. This
batch does not establish full bayesmeta/metafor feature parity. Browser and
accessibility review remain separate from the Node DOM-double tests.
