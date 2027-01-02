# New methods page — draft checks

Scope: five libraries already on main, unchanged. The page uses their public
calculation functions and adds input checks, a worker, tables, visible limits,
methods text, autosave and shared JSON/CSV exports. It **does not show these
specific faults on the tested inputs**; this is not a general accuracy claim.

The existing topic notes were read first:
[cost-effectiveness](../ce-meta/RESULTS.md),
[Poisson](../poisson-tte/RESULTS.md),
[NMA design influence](../nma-design-influence/RESULTS.md),
[fiducial](../fiducial-few-study/RESULTS.md),
[surrogate ROC](../surrogate-roc/RESULTS.md).
Several of their numerical targets require restricted paper tables. Those
tables are not copied or reconstructed here. Except for the CC BY Poisson
example, the page targets below are **new artificial-example regression
baselines**, not reproductions of those paper examples. The fiducial paper
is dated 2025 in the existing header, despite the brief's 2026 shorthand.

| Tab / input provenance | Settings | Quantity | Expected value |
|---|---|---|---|
| ce-meta: six made-up rows from its unit test | Ratio, B=1000, seed=20261230 | cost | -77.88235294117648 |
| same | same | effectiveness | 0.02611764705882353 |
| same | same | ICER | -2981.9819819819822 |
| same | same | clockwise / counterclockwise arc slopes | -5056.818181818182 (SE) / 1677.4193548387098 (NE) |
| poisson-tte: White et al. CC BY 4.0 hypothetical Table 1; inputs in existing unit test | common effect, unweighted | log ratio | -0.35667494393873234 |
| same | same | 95% limits | -0.6621130864575544 / -0.05123680141991027 |
| same | same | SE | 0.1558387444947941 |
| nma-design-influence: made-up 13-study network recipe from its unit test, inflated B–C design | reference P, B=0, seed=1 | tau | 0.32530575377928356 |
| same | same | B vs C Wald W | 136.94118528058397 |
| same | same | B vs C psi | 99.12911936442364 |
| fiducial-re: six made-up effect/variance rows from its unit test | B=20000, seed=5 | median | 0.32144739811451517 |
| same | same | 95% limits | -0.10703899335076902 / 0.7241156460268572 |
| surrogate-roc: made-up y=1..6, d=0,1,0,1,0,1 | observed threshold; R=1000, seed=20261230 | AUC / 95% lower / upper | 0.6666666666666666 / 0.13323203553046126 / 1 |
| same | same | STE / usable splits / split STE median | 2 / 902 / 4 |

Cost arithmetic independently gives ΣN=425, ΣN·dC=−33100, ΣN·dE=11.1.
Poisson matches its existing RESULTS.md rounded target −0.357 (−0.662,
−0.051). Surrogate AUC is 6/9 ordered pairs by hand. Seeded fiducial limits
are also checked against numerical integration at tolerance 0.05. All pinned
page regressions use absolute tolerance 1e-6 (display: nine decimals), with
the same seeds and explicit settings. NMA B=0 reports no bootstrap O-values.

| Hardcode disclosure | Static | Computed at run time |
|---|---|---|
| Registry | Titles, script paths, schemas, limits, example inputs and initial settings | Input parsing and method dispatch |
| Results | Expected numbers only in tests and this note | Every displayed statistic, interval, count, export and methods result |
| Resource bounds | 2000 input rows, 100000 characters; draw caps labelled in controls | User-supplied data and accepted settings |
| Hub | One draft entry using an existing group label | Existing hub renderer includes it without other hub edits |

Known boundaries: 3+ studies for fiducial; disconnected NMA refused; bridge
designs explicitly skipped; one-study design tau² remains the library's zero
choice. NMA bootstrap accepts B=0 or B≥2000; O-values in [0.04,0.06] are
labelled borderline as a UI convention. Undefined ratios become JSON null
and “Not estimable” on screen. Missing required numeric cells never become
zero. Poisson double-zero exclusions and surrogate unusable splits are counted.
The page uses HTTP-served local workers, not direct file:// launching.

Local checks on 2026-12-30 (one test process/worker at a time):

| Check | Result |
|---|---|
| New page Node suite | 19 passed |
| Existing five library Node suites | 37 passed, 5 skipped (external paper datasets absent) |
| Hub Node/Python contracts | 8 + 6 passed |
| Playwright, one worker | 10 passed: five per-tab smoke checks and five state/worker checks |
| `python -I scripts/lint_repo.py` | PASS; 332 shipped assets clean, two pre-existing non-gating math notes |

Each tab's smoke check asserts its numerical baseline, visible limits,
JSON/CSV contents, zero console errors, zero external requests, no horizontal
scroll at 390 px, and zero axe WCAG 2/2.1 A/AA/best-practice violations.
Additional checks cover keyboard navigation, stale results, refusals,
autosave, cancellation and a real B=2000 NMA worker run. The first browser
run found a terminated-worker error race (9 passed, 1 failed); the worker
identity guard fixed it, then the targeted check and full rerun passed.

Final suite totals: **80 passed, 5 skipped, 0 failed** (excluding repeated
runs). No CI run, deployment or release is claimed. The tests are discoverable
by the existing shared Playwright and Node unit CI configurations. Full local
commands and cleanup evidence are in the requested scratch report.
