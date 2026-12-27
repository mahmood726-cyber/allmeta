# NMA Dose-Response Studio

## Installation
Use the dependency files in this directory (for example `requirements.txt`, `environment.yml`, `DESCRIPTION`, or equivalent project-specific files) to create a clean local environment before running analyses.
Document any package-version mismatch encountered during first run.

**Version 2.0.1** | Browser-based Network Meta-Analysis with Dose-Response Modeling

[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

## Overview

NMA Dose-Response Studio is a comprehensive, browser-based statistical analysis tool for conducting network meta-analyses with dose-response modeling. Validation status: see the section **Validation status** below; only the estimators listed there have been checked against R.

## Features

### Core Meta-Analysis
- **Heterogeneity Estimation**: DerSimonian-Laird, REML (default), Paule-Mandel, Sidik-Jonkman, Empirical Bayes
- **Confidence Intervals**: Wald, Hartung-Knapp-Sidik-Jonkman (recommended for small k)
- **Prediction Intervals**: 6 different methods
- **Bootstrap**: Up to 10,000 iterations with reproducible seeds

### Network Meta-Analysis
- **Ranking**: SUCRA, P-scores, P(best)
- **Inconsistency**: Node-splitting, design-by-treatment interaction
- **Transitivity**: Covariate balance assessment
- **Visualization**: Network graphs, rankograms

### Dose-Response Modeling
- **Models**: Linear, Emax, Sigmoid Emax (Hill), Log-linear, Restricted cubic splines, Fractional polynomials
- **Bayesian**: Gaussian Process (non-parametric)
- **Optimal Dose**: MED finding, risk-adjusted optimization

### Publication Bias (8+ methods)
- Egger's regression test
- Begg-Mazumdar rank correlation
- Peters', Harbord's, Macaskill's tests
- Trim-and-fill (L0/R0/Q0 estimators)
- PET-PEESE
- Selection models (Vevea-Hedges, Copas, 3PSM)
- P-curve, Z-curve
- Fail-safe N (Rosenthal, Orwin, Rosenberg)

### Diagnostic Accuracy Meta-Analysis
- **Bivariate Model**: Joint pooling of sensitivity/specificity (Reitsma et al. 2005)
- **HSROC Model**: Hierarchical summary ROC
- **SROC Curve**: Summary ROC with AUC calculation
- **Diagnostic Odds Ratio**: DOR pooling with heterogeneity
- **Likelihood Ratios**: LR+/LR- pooling
- **Threshold Effect**: Assessment of heterogeneity from threshold variation

### IPD Meta-Analysis
- **One-Stage Model**: Mixed-effects with patient-level data (Debray et al. 2015)
- **Two-Stage Model**: Study-level aggregation approach
- **IPD Dose-Response**: Non-linear mixed-effects with individual covariates
- **Subgroup Analysis**: Patient-level subgroup effects
- **Treatment Interactions**: Covariate-treatment interaction modeling
- **Pseudo-IPD**: Aggregate data to pseudo-IPD conversion

### Time-to-Event Meta-Analysis
- **Hazard Ratio Pooling**: Random-effects HR meta-analysis
- **RMST Pooling**: Restricted mean survival time analysis
- **Survival NMA**: Network meta-analysis for survival outcomes (Woods et al. 2010)
- **Time-Varying HR**: Fractional polynomial models
- **KM Reconstruction**: Digitize and reconstruct Kaplan-Meier curves

### Advanced Features
- **Bayesian Model Averaging**: MCMC with posterior distributions
- **Living Review Simulation**: Predict evidence stability
- **Component NMA**: Decompose complex interventions
- **Data Quality Tests**: GRIME, SPRITE, RIVETS, Benford's law
- **Interactive Tutorial**: 8-step guided walkthrough
- **Keyboard Shortcuts**: Full accessibility support (press ? for help)

## Quick Start

### Option 1: Open in Browser
Simply open `index.html` in a modern web browser (Chrome, Firefox, Edge, Safari).

### Option 2: Use the Wizard
1. Click the **"🚀 Quick Start"** button
2. Follow the 4-step guided setup
3. Load sample data or upload your CSV
4. View results in the Results Panel

### CSV Format
Your data should have these columns:
```csv
study,treatment,dose,effect,se
Study1,DrugA,10,0.5,0.1
Study1,Placebo,0,0,0.1
Study2,DrugA,20,0.8,0.12
...
```

**Required columns:**
- `study`: Study identifier
- `treatment`: Treatment name
- `dose`: Dose level (numeric)
- `effect`: Effect size (mean difference, log-OR, etc.)
- `se`: Standard error

**Optional columns:**
- `covariate`: Moderator variable for meta-regression

## Recommended Settings

For publication-quality analyses, we recommend:

| Setting | Recommendation | Rationale |
|---------|---------------|-----------|
| τ² Estimator | REML | Gold standard (Veroniki et al. 2016) |
| Confidence Intervals | Hartung-Knapp | Better coverage for small k (IntHout et al. 2014) |
| Bootstrap Seed | Set explicitly | Reproducibility for publication |
| I² CI | Q-profile method | Standard practice (Higgins & Thompson 2002) |

## Validation status (P61 validation archive `dosenma-reproducible`)

- Auto uses the joint weighted least-squares solution when its selected curves are linear in their
  coefficients, fitting weights are fixed, and covariate adjustment is off. Heterogeneity summaries are
  recomputed after that solve. If a random-effects run then has positive tau², study offsets and
  curve coefficients are jointly refitted using weights from those recomputed tau² estimates;
  this is a conditional weighted refit, not an iterative joint heterogeneity estimator.
  After that refit, Global Q, df, Q p-value, Q/df, I² and H² retain the initial fixed-effect
  joint-solve diagnostics. Per-treatment Q values remain weighted residual sums from the final refit
  and therefore need not sum to Global Q.
  For random effects, this joint-solve branch is entered only when all preliminary tau² estimates are zero.
  Random-effects runs with positive tau² after the three preliminary sweeps bypass this joint-solve branch
  and retain the existing alternating-fit path. Thus the three-sweep limitation does not apply to the
  zero-to-positive case described above.
  Target MA and AUC MA use AICc weights after refitting alternatives to the final study-adjusted response;
  they are conditional model averages, not a new joint model-selection search. Curves confounded with
  study offsets are withheld with an unidentifiability warning. The displayed global df remains the sum
  of per-curve residual df; it does not subtract the fitted study offsets.
- The former badges "tests 79/79 passing" and "validated R metafor" are withdrawn. The 79 tests in
  `comprehensive_test_results_v2.json` check that functions and page elements exist or run without error; none of them
  compares a page result with an R result.
- The former table "All core statistical functions have been validated against R packages (max deviation < 0.001)" is
  withdrawn: it was not reproduced by a script in this repository.
- A pre-registered validation of the dose-response network engine (fixed-effect log-linear, restricted cubic spline and
  fractional polynomial network fits against the joint weighted least-squares solution in R; dose-split networks against
  netmeta; per-treatment residual tau^2 against metafor; the Emax and sigmoid Emax optimisers against R `optim`) is in
  the validation archive `dosenma-reproducible` (to be released). The corrections it led to are in `app.js`, with
  regression tests in `tests/p61_engine.test.cjs` (`node --test tests/p61_engine.test.cjs`).
- General validation has not been established for Bayesian/MCMC components, bootstrap ranks (SUCRA, P(best)) and
  intervals, random-effects target values, inconsistency tests, publication-bias, DTA, IPD, survival and the other
  "advanced" modules. Beyond the specific regression fixtures, treat these as unvalidated.
- The main network fit estimates one residual tau^2 with the selected estimator from the joint design, including study
  offsets and curve parameters. For Emax and sigmoid Emax, it uses the fitted curve's Jacobian; parameters at search
  limits are held fixed in this design. Interior ED50 and Hill estimates, even near a limit, retain their parameter
  counts and Jacobian columns; only endpoint roundoff is tolerated. The search evaluates exact endpoints and keeps
  one only when its objective is no worse. Regression coverage is in `tests/review-918-interior-boundary.test.mjs`.
  Random-effects fitting alternates curve and tau^2 estimation. Results are
  withheld with a warning if that iteration does not converge within 100 rounds; a reported fit retains the tau^2
  used for its weights. An unestimable tau^2 can fall back to sampling weights only when no positive tau^2 was applied.
- Study bootstrap draws receive distinct replicate IDs, keeping each draw's arms together and estimating a separate
  study offset even when the same source study is drawn repeatedly. Regression coverage is in
  `tests/review-918-blockers.test.mjs`; these specific checks do not establish general interval or rank calibration.
- Auto compares candidate fits using joint network AICc, including identified curves whose per-treatment AICc is
  unavailable. It starts from the best common model and tries per-treatment substitutions for up to three passes;
  this is not an exhaustive search of model combinations. Small-network regression coverage is in
  `tests/review-918-auto-joint-aicc.test.mjs`. Its Target MA, AUC MA and model weights are withheld because a
  jointly fitted, identified and jointly scored model ensemble is not available. Summary cells show `-`, JSON
  exports use `null`, and CSV exports use `NaN` for these averages. Target and AUC still describe the selected fit;
  a manually selected model retains its single-model summaries. Regression coverage is in
  `tests/review-918-model-average.test.mjs`.

## Method References

### Heterogeneity
- DerSimonian R, Laird N. (1986). Control Clin Trials. 7(3):177-188.
- Veroniki AA, et al. (2016). Res Synth Methods. 7(1):55-79.

### Confidence Intervals
- Hartung J, Knapp G. (2001). Stat Med. 20(24):3875-3889.
- IntHout J, et al. (2014). BMC Med Res Methodol. 14:25.

### Publication Bias
- Egger M, et al. (1997). BMJ. 315(7109):629-634.
- Duval S, Tweedie R. (2000). Biometrics. 56(2):455-463.
- Stanley TD, Doucouliagos H. (2014). Res Synth Methods. 5(1):60-78.

### Network Meta-Analysis
- Lu G, Ades AE. (2004). Stat Med. 23(20):3105-3124.
- Salanti G, et al. (2014). Ann Intern Med. 160(3):191-198.

### Dose-Response
- Crippa A, Orsini N. (2016). BMC Med Res Methodol. 16:91.

## Citation

If you use NMA Dose-Response Studio in your research, please cite:

```bibtex
@software{nma_dose_response_studio,
  title = {NMA Dose-Response Studio},
  version = {2.0.1},
  year = {2025},
  url = {https://github.com/nma-dose-response-studio},
  note = {Browser-based network meta-analysis with dose-response modeling}
}
```

**Plain text:**
> NMA Dose-Response Studio (Version 2.0.0) [Computer software]. Available from https://github.com/nma-dose-response-studio

## Browser Support

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | 90+ | ✅ Full support |
| Firefox | 88+ | ✅ Full support |
| Edge | 90+ | ✅ Full support |
| Safari | 14+ | ✅ Full support |

## Development

### Project Structure
```
nma-dose-response-app/
├── index.html          # Main application (production)
├── app.js              # Consolidated JavaScript (25K lines)
├── app.min.js          # Minified version (302 KB)
├── src/                # Modular source code
│   ├── core/           # Statistical distributions
│   ├── meta-analysis/  # Robust methods
│   ├── network-meta-analysis/
│   ├── dose-response/
│   ├── publication-bias/
│   └── utils/
├── bench/              # R validation benchmarks
└── js/utils/           # Export utilities
```

### Running Tests
```bash
npm install
npm test
```

The browser workflow suite in `hub/shared/tests/nma-dose-response-app-e2e.spec.mjs`
checks selected exported CSV/JSON/LaTeX values against the page, parses DOCX ZIP/XML and
compares its report table, opens each chart before decoding its PNG, and checks
PRISMA template content. It does not audit Word rendering or PRISMA compliance. The offline Node
regressions in `hub/shared/tests/unit/nma-dose-workflow-guards.test.mjs` exercise the Results panel and stale
warnings and confirm that corrupt DOCX, PNG and PRISMA downloads are rejected.
They require an installed Playwright Chromium browser and Python 3 (standard library
only); run `node --test hub/shared/tests/unit/nma-dose-workflow-guards.test.mjs` from
the repository root, with `NODE_PATH` pointing to the installed Playwright modules
if they are outside the normal module search path.

The Results target label uses the accepted analysis dose after clamping and rounding.
A rejected CSV can clear the main summary while ancillary outputs such as Orwin remain;
the stale-data warnings therefore retain the last accepted data text. Parsing valid data
refreshes the main analysis; ancillary tools must be rerun for changed data.

### Building
```bash
npm run build
```

## License

MIT License - see LICENSE file for details.

## Support

- **Issues**: [GitHub Issues](https://github.com/nma-dose-response-studio/issues)
- **Documentation**: This README and inline help tooltips
- **Validation**: See `bench/` directory for R comparisons

---

**Built with care for the meta-analysis community.**

---

## Code & Data Availability

The Ahmadmeta evidence-synthesis toolkit described here is openly archived on Zenodo and citable via its concept DOI, which always resolves to the latest released version:

> Ahmad, Mahmood. *Ahmadmeta — open browser-only tools for evidence synthesis.* Zenodo. https://doi.org/10.5281/zenodo.20516880
