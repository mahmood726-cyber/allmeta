# Known-truth benchmark: allmeta and R scored against the true answer

Protocol written 26 Dec 2026 (committed 23:04 UTC, commit 62b51fe) and committed before any result of this benchmark was produced.
allmeta commit benchmarked first: `262ccdc` (main, 26 Dec 2026). The run is repeated on main after the open merge sets land;
both commits are reported.

## Why this is not another comparison with R
Agreement with R shows that two programs compute the same number, not that the number is right. Here the data are simulated, so
the true effect is known, and every program is scored against that truth: allmeta's engines, allmeta's own suggested analysis
(the plan the "Analyse my data" page proposes), and the calls an R user would type (metafor 4.8-0 and meta 8.3-0 defaults and
their documented options, run in real R).

## What is already published, and what is new here
- Few studies, normal model: IntHout 2014, Röver 2015, Langan 2019, Veroniki 2019; in this repository
  `benchmark/beyond-r/few-study-ci/` (50 cells; nothing beat REML with Hartung-Knapp). Not repeated.
- Rare events: Sweeting 2004, Bradburn 2007, Kuss 2015, Jackson 2018, Efthimiou 2018, Beisemann 2020, Felsch 2022 (BMC Med Res
  Methodol 22:319), Mathes, Schulz and Kuss 2026 (arXiv 2606.27971). These compare methods as formulas.
- Publication bias: Carter 2019, Hong and Reed 2021, and the living synthetic benchmark of Bartoš, Pawel and Siepe
  (arXiv 2510.19489; R package PublicationBiasBenchmark 0.5.0; data release 2026.3, doi 10.5281/zenodo.25010084), which stores
  1,000 simulated meta-analyses for each of 1,673 conditions with the results of about 20 R methods.
- New here: (1) programs are scored as shipped, defaults, failures and warnings included, side by side on the same datasets;
  (2) for publication bias no new simulation is designed: allmeta is run on the published benchmark's own datasets and scored
  beside its stored R results; (3) the few-study and rare-event part is stored in the same open layout (conditions, datasets,
  results, measures), so others can add methods; (4) extra conditions are proposed by three language models (Claude, GPT via
  Codex, Gemini via agy) that are asked where a named method will break; the simulation, not the model, decides.
  A claim that any of this is "first" is not made; only what was searched is stated (web search 26 Dec 2026).

## Part 1: binary outcomes, few studies and rare events (own simulation)
### Data-generating model (fixed)
Study i of k: total size N_i log-uniform on 50 to 1000, rounded; allocation 1:1 or 1:3 (treatment arm larger).
a_i ~ N(logit(p0), 0.5^2); theta_i ~ N(theta, tau^2); logit(control risk) = a_i - theta_i / 2, logit(treatment risk) = a_i + theta_i / 2
(the symmetric form of Jackson et al. 2018). Events are binomial. A dataset with no event in any arm of any study is kept and
counted as "no information" for every method (not redrawn).
Grid: k = 3, 5, 10, 20; p0 = 0.005, 0.02, 0.10; theta = 0, log(0.5); tau = 0, 0.3, 0.7; allocation 1:1, 1:3. 144 cells.
Truth scored: theta, the mean of the study log odds ratios. Common-effect methods are scored against the same theta when tau > 0;
that is deliberate, because a user gets that number whatever the heterogeneity.
Repetitions: 2,000 per cell for the JavaScript engines (Monte Carlo SE of a coverage near 0.95 is 0.0049), seed =
hash(cell index, repetition), generator xoshiro128**; the first 500 repetitions of each cell are also run in real R
(SE 0.0097). R mixed-model fits (rma.glmm) are slow in WebAssembly R: first 100 repetitions of 24 cells here, the rest on pc2.

### Methods
allmeta engines (repository code, called from Node): inverse-variance REML with Wald and with Hartung-Knapp intervals after
the 0.5 correction (`shared/ma-core.js`); Mantel-Haenszel and Peto without correction (`shared/analysis-plan-pairwise.js`);
binomial-normal mixed models UM.FS, UM.RS, CM.AL, CM.EL (`shared/rare-events-glmm.js`); beta-binomial
(`shared/beta-binomial-ma.js`); exact combination of confidence distributions (`shared/gmeta-exact.js`); optimal conditional
confidence distribution (`shared/exact-optimal.js`); Bayesian half-normal(0.5) (`shared/prior-sensitivity.js`);
**allmeta's suggested analysis**: the primary analysis of the plan that `shared/analysis-plan.js` proposes for the table,
with every option left as proposed.
R calls: `metafor::rma(measure="OR")` default; the same with `test="knha"`; `rma.mh`; `rma.peto`; `rma.glmm` UM.FS and CM.AL;
`meta::metabin(sm="OR")` default, common-effect row and random-effects row; the same with `method.random.ci="HK"`.

### Measures (per cell)
Failure rate (error, no estimate, or no finite interval); bias and root mean squared error of the estimate of theta over the
repetitions that returned one; coverage of the 95% interval and its median width over those that returned one; and "coverage of
answers given", in which a failure counts as a miss. Monte Carlo SEs are reported. Type I error is 1 - coverage at theta = 0.

## Part 2: publication bias (published benchmark, release 2026.3)
Datasets and R results are downloaded from Zenodo, checksums verified. Conditions: all 8 `no_bias` and all 324 `Stanley2017`
conditions (the medical set: log odds ratios and standardised mean differences, 5 to 80 studies), every one of the 1,000
repetitions. `Carter2019`, `Bom2019` and `Alinaghi2018` follow on pc2 (17 GB) with no change of rule.
allmeta engines: REML (`ma-core.js`), trim-and-fill (`trimfill.js`), three-parameter selection model (`selmodel.js`),
Andrews-Kasy (`andrews-kasy.js`), unrestricted weighted least squares (`uwls.js`), PET, PEESE and PET-PEESE (the pet-peese
page's functions, extracted unchanged). Measures: the benchmark's own definitions of bias, RMSE, coverage, interval width and
convergence, recomputed here for allmeta and read from the release for R. Two questions: does each allmeta engine give the
same answer as the R method of the same name on the same dataset (agreement), and is any allmeta engine better against the
truth where the two differ (convergence, optimiser, interval)?

## What will count as "beyond R" (fixed now)
A cell is "in band" for a method when coverage of the 95% interval is 0.93 to 0.97 and the failure rate is at most 1%.
1. Suggested analysis: allmeta's suggested analysis is in band in at least 10 more of the 144 cells than each of the three R
   default calls (rma default, metabin common-effect row, metabin random-effects row), and its lowest coverage is higher.
2. Engine: an allmeta engine that R ships under the same name is in band, or converges, in at least 5% more cells or datasets
   than the R implementation, at a matching answer elsewhere.
3. Where both fail: cells where no shipped method is in band are listed. Any new rule or method written to repair them is
   tuned on the listed cells only and judged on fresh seeds plus the model-proposed conditions below, which stay unseen until
   the rule is frozen.
If none holds, the result is "allmeta matches R against the truth and is not better", and it is reported as that. Cells where R
is better than allmeta are tabled with the same prominence.

## Model-proposed conditions (held out)
Each of three models gets the same prompt (`adversarial/PROMPT.md`) and may propose up to 12 conditions inside an extended
family: k 2 to 40; p0 0.001 to 0.5; theta -2 to 2; tau 0 to 1.5; allocation up to 1:9; spread of baseline risk 0 to 1.5; one
dominant study; random effects normal, skewed, two-cluster or heavy-tailed; study size related to effect or to baseline risk;
share of studies with no events. Each proposal names the method predicted to fail and how. Proposals are frozen in
`adversarial/conditions.json` before any of them is run; all are run and all are reported, hits and misses, per model.

## Not decided after seeing results
No cell, measure, seed, repetition count or band is changed after the first run. Additions are labelled as additions.

## Additions after the protocol was first committed (each dated; none changes a rule above)
- 26 Dec 23:21 UTC. Real R runs on the first 100 repetitions of each cell, not 500 (WebAssembly R needs about 40 s per cell for
  100). To score R's defaults on every repetition, the defaults of `meta::metabin` were also written in JavaScript
  (`methods.cjs`, `emu_*`); they and the engines that share a method with an R call are accepted as "the R call" only where
  they reproduce real R on those 100 repetitions. `gmeta-exact.js` takes 0.6 s a dataset and runs on fewer repetitions.
- Published bias benchmark: R package PublicationBiasBenchmark 0.5.0 (GPL-3; used as data and as the description of settings,
  no code copied), data release 2026.3 (Zenodo record 25010084, catalogue SHA-256 1b869db4...2268). Engines run tonight: REML
  with Hartung-Knapp, trim-and-fill, three-parameter selection model, unrestricted weighted least squares. Andrews-Kasy and
  PET-PEESE are still to run.
- Model-proposed conditions. `claude.json`: Claude Fable 5.2, written after a preliminary table of 82 cells at 500 repetitions
  had been seen (not blind). `codex.json`: gpt-6-astra at high effort through Codex on pc2, 23:17:56 to 23:19:37 UTC, given only
  PROMPT.md from an empty folder; newer GPT models were refused by the account, so this is not the most advanced one.
  `agy.json`: agy on pc2 set to Gemini Neon (XHigh) (the setting; the tool did not confirm the model name), about 23:18 to 23:36 UTC,
  same prompt, empty folder; committed before it was run. Condition ids 1001-1012 Claude, 1013-1024 Codex, 1025-1036 agy.

## Repair of the suggested analysis: rule and test fixed before the test is run (27 Dec 2026, 00:30 UTC)
Shaped on: the 144 cells, repetitions 1 to 500 (tables in RESULTS.md, plus a comparison of four interval rules on the same
repetitions: Hartung-Knapp always 81 cells in band, Cochrane's rule 55, Hartung-Knapp with floor 31, wider of Wald and
Hartung-Knapp 57). The 36 model-proposed conditions had been scored before the rule was chosen, so they are not a clean test.
New rule for two-arm count data, odds ratio or risk ratio:
1. Studies with no events in both arms, or events in every participant of both arms, are left out of the inverse-variance
   analysis and named (they stay in for the risk difference).
2. The interval is Hartung-Knapp whenever at least three studies are pooled; with two, as before.
3. The random-effects analysis stays the main one whatever the share of empty cells; Mantel-Haenszel is shown beside it.
4. When Mantel-Haenszel without correction cannot be computed (every event in one arm), it is computed with 0.5 added to
   studies with an empty cell, and says so.
This is what `meta::metabin(method.random.ci = "HK")` computes, so the claim tested is about defaults, not a new method.
Test, on data that did not shape the rule: (a) the 144 cells, repetitions 501 to 1500; (b) 48 new cells: k = 4, 8, 15;
control risk 0.01, 0.05; theta = 0, log 0.7; tau = 0.15, 0.5; allocation 1:1, 1:2; ids 2001 to 2048, 1,000 repetitions.
Arms: the repaired suggested analysis (the page's plan code, run as is), the old one, and R's three default calls.
Pass, as rule 1 of the protocol: in band in at least 10 more of the 144 cells (a), and at least 4 more of the 48 (b), than each
R default, with a higher lowest coverage. Anything else is reported as not passed.

## Second and last repair: rule and test fixed before the test is run (27 Dec 2026, 00:51 UTC)

The first repair missed the bar (binary/RESULTS-fresh.md). Every round is reported, passed or missed.

**Why R's Hartung-Knapp option scored best** (from data already used, `binary/cand2.cjs`). It is the first repair in all but one respect: on every dataset where at least three studies have an event the two give the same numbers. They differ only when one or two studies are left. R then reports the one study, or a Hartung-Knapp interval on two studies (t with 1 degree of freedom, median width 6.4 against 4.2 on the log scale at 3 studies and 0.5% risk, coverage 0.90 to 0.92). The page gave no result with one study, which the rule counts as a failure. A rule that copies R's option exactly scores as R's option does (79 of 144, 32 of 48), so suggesting it would equal an R option, not pass it.

**The rule** (chosen on repetitions 501 to 1500 and the 48 settings of the first fresh test, which are now used data):
1. As the first repair: no-event studies left out of ratios, Hartung-Knapp from three studies, Wald with two, random effects is the main analysis.
2. When only one study has an event, its own estimate and Wald interval are shown, and the page says that nothing was pooled.
3. For a study with an empty cell, the amount added depends on the arm sizes instead of 0.5 everywhere: n1/(n1+n0) to both cells of arm 1 and n0/(n1+n0) to both cells of arm 0 (Sweeting, Sutton and Lambert 2004, the "treatment arm" correction; an option `incr = "TACC"` in R's meta). With equal arms this is 0.5 as before. Applied to odds ratios and risk ratios; only odds ratios are simulated here.

On the used data this rule is in band in 91 of 144 and 36 of 48 settings, lowest coverage 0.853 and 0.917. These figures chose the rule and are not evidence for it.

**The last test.** (a) The 144 settings, repetitions 1501 to 2500. (b) 48 further settings never run: 6, 12, 25 studies; control risk 0.75%, 3%; true odds ratio 0.6, 1.25; tau 0.1, 0.4; allocation 1:1, 1:4; ids 3001 to 3048, 1,000 repetitions. Arms as before plus the first repair. Pass = the same bar: in band in at least 10 more of the 144 and at least 4 more of the 48 settings than each of R's three defaults, with a higher lowest coverage than each. R's Hartung-Knapp option is reported beside it; passing it is not part of the bar and will be stated either way.

**If it misses, we stop**: no third rule is tried on this benchmark, and the write-up says what would be needed.
