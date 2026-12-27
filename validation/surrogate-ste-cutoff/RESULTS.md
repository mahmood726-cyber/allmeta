# Surrogate cut-off: model-based versus ROC-based (pROC)

**Verdict: beats pROC's Youden cut-off** (rule in `PREREG.md`), and by a smaller margin cutpointr's normal-theory cut-off.
Agreement of the ROC part itself with pROC is parity.

Page: surrogate-validation, panel "How large must the surrogate effect be?". Zhu et al. (BMC Med Res Methodol 2026,
doi:10.1186/s12874-026-02846-9) propose choosing the surrogate threshold effect (STE) as the ROC cut-off with the largest Youden index for D =
"the trial's final-outcome benefit is statistically significant". They compare it with a regression STE that has a
different aim, by random splits of one data set, and state that they ran no simulation with a known truth. Here the regression is
given the SAME aim: P(D = 1 | surrogate effect) from the random-effects meta-regression, cut where it equals the prevalence
(which maximises the Youden index). Derivation in `surrogate-validation/ste-cutoff.js`.

Versions: R 4.6.0, pROC 1.19.1, metafor 5.2-1, cutpointr (CRAN, December 2026), Node. Both ROC pieces are available in R; what neither pROC nor
cutpointr offers is a cut-off that uses the size and standard error of the final effects.

## Parity on 200 datasets (`reference.R`, test `ste-cutoff.test.cjs`)
AUC to 1e-12, DeLong limits to 1e-10, Youden cut-offs identical; model cut-off and prediction limit equal metafor + uniroot to
1e-6 and 1e-5. In 2 of the 9 datasets with exactly tied Youden cut-offs pROC returns only one of the two, because it compares
rounded sums; the page compares integers and reports the tie.

## Simulation (`simulate.cjs`, 2,000 repetitions x 42 scenarios, truth from 400,000 new trials each)
Youden index in new trials, mean over the 8 main scenarios with each k:

| k | best possible | ROC (pROC) | normal (cutpointr) | model (page) | RMSE of cut-off: ROC / normal / model | claimed minus true Youden: ROC / model |
|---|---|---|---|---|---|---|
| 10 | 0.438 | 0.366 | 0.392 | **0.410** | 0.157 / 0.125 / **0.070** | +0.325 / +0.002 |
| 20 | 0.438 | 0.387 | 0.410 | **0.427** | 0.130 / 0.095 / **0.049** | +0.233 / -0.007 |
| 40 | 0.438 | 0.403 | 0.425 | **0.433** | 0.104 / 0.063 / **0.035** | +0.160 / -0.004 |
| 80 | 0.438 | 0.413 | 0.431 | **0.436** | 0.085 / 0.043 / **0.025** | +0.106 / -0.003 |

- Primary, model minus ROC: **+0.0344 (MCSE 0.0003)** over the 32 main scenarios; above 2 MCSE in 32 of 32, and in 10 of 10
  scenarios where the model is wrong (+0.018 to +0.040).
- Against the normal-theory cut-off: +0.0124 (0.0002); better in 32 of 32 main scenarios and 9 of 10 wrong-model ones; **worse in one**
  (threshold-shaped relation, k = 40: -0.0060, MCSE 0.0005).
- Accuracy, model minus ROC: +0.0069 (0.0003) on average; better in 20 main scenarios, **worse in 4**. With the threshold-shaped
  relation it is 0.030 lower: more true benefits found, more false "benefit" calls (47% of positive calls against 39-40%).
- False "benefit" share overall: 0.475 (model) against 0.453 (ROC) at k = 10. The Youden index does not control it.
- The prediction-limit STE is not uniformly strict. With a weak surrogate (R2 0.2) it finds 14-54% of D = 1 trials; with R2 = 0.9 and k = 40-80 it
  finds 97-98% at a specificity of 0.33-0.42, because it asks for some true benefit rather than a significant trial. The two kinds of STE
  answer different questions, so "higher sensitivity" is not by itself an advantage of either.

Repetitions without both kinds of trial (706 of 64,000 in the main set, mostly k = 10) have no ROC cut-off and are left out for all methods.

## Limits
- The target is statistical significance, which depends on trial size; it is not clinical benefit. Future trials are assumed to resemble the past ones.
- Zhu et al.'s regression STE uses lm weighted by trial size and the prediction limit for an observed effect; the page's is a random-effects version
  for the true effect. Their data are not posted in reusable form (the linked repository held only a licence and a README on
  2026-12-23), so their table is not reproduced.
- After a 10-repetition smoke run nothing in the plan changed. The first full run used the normal cut-off without the range restriction that
  cutpointr applies; it was added and the whole study rerun, which helps that comparator (its gap was 0.0131 before, 0.0124 after).

## Wording for the paper
"For the cut-off proposed by Zhu et al., the page reproduces pROC. It adds a cut-off with the same aim taken from the random-effects
meta-regression. In 32 simulated scenarios with 10 to 80 trials its Youden index in new trials was 0.034 higher on average than that of the
ROC cut-off (Monte Carlo SE 0.0003) and higher in every scenario. With a threshold-shaped relation it kept that
advantage but gave more false calls of benefit and 3 points lower accuracy."
