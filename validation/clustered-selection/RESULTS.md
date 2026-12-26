# Selection model for studies with several effects: against metafor, weightr and metaselection

**In short: better than metafor and weightr, level with metaselection.**

**Question.** When studies contribute several effects, do 95% intervals for the mean from a selection model cover 95%?

**Compared.** The page's one-step selection model with a two-stage cluster bootstrap (Pustejovsky and colleagues 2026, doi:10.1017/rsm.2026.10117; 399 draws here, 999 in
the page) against `metafor::selmodel(type = "stepfun")` 5.2-1 and `weightr::weightfunct()` 2.0.2, which treat all effects as independent. The method's
authors already provide it in R as `metaselection` 0.3.0 (CRAN, 2026-08-31), so against that package the claim can only be agreement. R 4.6.0. Data, metric and verdict rule were fixed first (`PROTOCOL.md`): 8 cells of 300 data sets, all run, no failed fit in any program.

## Coverage of the true mean, % (MCSE), and median interval width

| Interval | All 2,400 | Range over cells | Median width |
|---|---|---|---|
| Page, bootstrap | **94.5 (0.46)** | 91.7 to 96.7 | 0.274 |
| Page, cluster-robust | 92.8 (0.53) | 90.7 to 95.0 | 0.260 |
| metafor `selmodel()` | 80.5 (0.81) | 72.0 to 90.0 | 0.184 |
| weightr | 80.5 (0.81) | 72.0 to 90.0 | 0.184 |
| metaselection, cluster-robust | 92.8 (0.53) | 90.7 to 95.0 | 0.260 |

Paired differences, page bootstrap minus: metafor **+14.0 (0.71)**; weightr +14.0 (0.71); the cluster-robust interval +1.8 (0.30). In every cell the gain over metafor
exceeded 2 MCSE, from +4.3 (1.18) to +22.7 (2.42).

**Verdict: beats metafor and weightr** on coverage, at 1.5 times the width. The narrower intervals are the ones that miss.

## Each setting: coverage, % (MCSE)

300 data sets each. Selection: how often a non-significant effect is reported.

| Studies | SD between studies | Selection | Page, bootstrap | Page, robust | metaselection, robust | metafor | weightr | Width: page bootstrap / metafor |
|---|---|---|---|---|---|---|---|---|
| 30 | 0.15 | all | 94.7 (1.3) | 94.7 (1.3) | 94.7 (1.3) | 78.7 (2.4) | 79.0 (2.4) | 0.22 / 0.14 |
| 30 | 0.15 | 20% | 94.3 (1.3) | 92.3 (1.5) | 92.3 (1.5) | 90.0 (1.7) | 90.0 (1.7) | 0.26 / 0.22 |
| 30 | 0.35 | all | 94.7 (1.3) | 91.0 (1.6) | 91.0 (1.6) | 72.0 (2.6) | 72.0 (2.6) | 0.40 / 0.24 |
| 30 | 0.35 | 20% | 91.7 (1.6) | 90.7 (1.7) | 90.7 (1.7) | 82.3 (2.2) | 82.3 (2.2) | 0.43 / 0.34 |
| 60 | 0.15 | all | 94.0 (1.4) | 92.0 (1.6) | 92.0 (1.6) | 76.3 (2.5) | 76.3 (2.5) | 0.17 / 0.10 |
| 60 | 0.15 | 20% | 96.0 (1.1) | 93.3 (1.4) | 93.3 (1.4) | 86.7 (2.0) | 86.7 (2.0) | 0.19 / 0.15 |
| 60 | 0.35 | all | 94.3 (1.3) | 93.0 (1.5) | 93.0 (1.5) | 74.3 (2.5) | 74.3 (2.5) | 0.29 / 0.17 |
| 60 | 0.35 | 20% | 96.7 (1.0) | 95.0 (1.3) | 95.0 (1.3) | 83.7 (2.1) | 83.7 (2.1) | 0.33 / 0.25 |

Weakest setting for the page: 91.7% with 30 studies, SD 0.35 and strong selection.

## Agreement with metaselection

- Estimated mean: largest difference 1e-8 over 2,400 data sets. Cluster-robust standard error: within 1.2%.
- Bootstrap limits on 16 data sets with 399 draws each differ by at most 0.054, as expected from different random draws.

**Verdict: level.** Its bootstrap interval was run on those 16 data sets only, so the 94.5% is not a gain over it. metaselection also covers several steps, moderators, beta-density selection and other bootstraps, which the page does not. The page needs no R installation.

## Limits

- metafor and weightr do not offer a cluster option for this model, so this shows what happens when clustering is ignored, not a fault in their code. An R user could
  also keep one effect per study or program a cluster bootstrap by hand; neither was compared.
- 30 or 60 studies with 1 + Poisson(3) effects before selection, within-study error correlation 0.8, true mean 0.2, selection at the step the model assumes. With 30 studies, large
  heterogeneity and strong selection, coverage was 91.7% (1.6).
- The penalties are metaselection's defaults, chosen for standardised mean differences.
- With fewer than 30 studies the page shows a caution; that range was not simulated.

## Reproduce

`node simulate.cjs data d.csv 300`; `node simulate.cjs page d.csv p.csv`; `Rscript packages.R d.csv r.csv`; `node simulate.cjs table p.csv r.csv`.

## Wording for the paper

Better than metafor and weightr, level with metaselection. In 2,400 simulated meta-analyses with several effects per study, 95% intervals from a step-function selection model that ignores clustering (metafor 5.2-1, weightr 2.0.2) covered
the true mean in 80.5% (MCSE 0.8). The two-stage cluster bootstrap of Pustejovsky and colleagues, as implemented in the page, covered it in 94.5% (0.5), and in 91.7% (1.6) in the weakest of eight settings. The page reproduces the
estimates of the authors' R package metaselection 0.3.0 and offers the method without an R installation.
