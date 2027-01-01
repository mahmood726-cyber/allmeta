# GRADE SoF Builder

Interactive Summary of Findings table builder following GRADE guidance. Exports a formatted table for systematic review reports.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/grade-sof/

## Optimal information size calculator

The separate imprecision panel calculates binary OIS from baseline risk, a planned relative risk reduction, alpha and power, or continuous OIS from a standardised effect. It assumes equal allocation to two independent arms. Binary sample sizes match `power.prop.test`; continuous sample sizes use the normal approximation. Totals round up each arm. Power must be at least 50% and below 100%.

For RR and OR, the panel compares participants with OIS and checks the strict CI-ratio cutoffs of 3 and 2.5 from GRADE guidance 34 (doi:10.1016/j.jclinepi.2022.07.014). The width comparison assumes a 95% log-Wald interval at the planned risks; disagreement does not establish the cause of imprecision. These are judgement prompts. The temporary panel inputs never change saved outcomes or ratings. Copying an outcome transfers its measure, participants and CI only; the reviewer must supply the planning assumptions.

Run `node --test --test-isolation=none grade-sof/tests/*.test.mjs` from the repository root. Regenerate the constructed reference with `Rscript grade-sof/tests/gen_reference.R` (base R calculations; jsonlite for serialization). Browser coverage is in `grade-sof/tests/ois.spec.mjs`; run the installed Playwright CLI with `test --config=grade-sof/tests/playwright.config.mjs` to include the existing GRADE behavior and consistency tests. No published-review data are used.

## Rule-checked consistency panel (beyond-R)

In the GRADE wizard, optional inputs (I², prediction interval, MCID bounds, OIS, high-RoB study count, k, Egger p) produce a **suggested** downgrade per domain, with the rule and the numbers stated. Where your manual judgement is below a suggestion it is shown as a *Check* prompt; it is never overridden. The level arithmetic (start level, upgrades only when observational with no downgrades, clamp to 1..4) lives in `shared/grade-rules.js`, is exhaustively tested over all 5,832 input states, and is checked equal to the page's own `__almGrade`.

The thresholds are explicit conventions (I² >= 75, PI crossing the null, CI versus MCID/OIS, share of high-RoB studies, Egger only for k >= 10), not an official GRADE algorithm. `benchmark/beyond-r/grade-consistency/rows.json` holds 14 *illustrative* rows with hand-coded expectations; they are not real assessments, so the match rate shows the code follows its stated rules, not that the rules are correct. GRADEpro's documentation describes manual judgement entry only; this was not tested against the product.
