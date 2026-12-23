# Living replay benchmark: protocol

Written and committed before either script was run. Changes after that are listed at the end.

## Question

If a review re-tests its meta-analysis at 5% every time a study is added, how often does the first "significant" alert not hold up, and how does the anytime-valid sequence with a heterogeneity ceiling compare?

## Part 1. Real data: every dated metadat dataset with at least 8 studies

**Candidates (mechanical).** Every data frame in metadat with a column in which at least 80% of the values start with a plausible year (1900 to 2029). `derive.R` lists them all.

**Eligible** if all hold; otherwise the dataset is excluded by name with the reason:

- A. it compares two groups, or is a correlation or slope, so that "no effect" has a defined value (single-arm proportions, prevalences, reliabilities and diagnostic accuracy do not);
- B. it gives one independent estimate per study, directly or after keeping one named outcome (the first in the file). Networks, several dose arms per study, and clustered or repeated estimates are excluded;
- C. at least 8 studies have a year and an estimable effect;
- D. it is not mostly the same trials as a larger included dataset.

**Effects.** Event counts: log odds ratio (metafor `escalc`, defaults). Person-time: log incidence rate ratio. Means: standardised mean difference. Correlations: Fisher z. Otherwise the supplied effect. Order: year (letters after the year are dropped, except that they order studies of the same year), ties in file order.

**Rules replayed after every study.**

- *Repeated conventional*: random-effects REML fit, 95% Wald interval, from the 2nd study on. This is `cumul(rma(...))` in metafor. Alert = the interval excludes no effect.
- *Repeated conventional, Hartung-Knapp* (secondary): the same with the t interval, multiplier floored at 1.
- *Anytime-valid*: alpha 0.05, tuned to 10 planned studies, ceiling tau 0.5 (log ratios, SMD) or 0.25 (Fisher z). Sensitivity: ceiling 0 and twice the primary ceiling. Alert = first exclusion of no effect.

**Definitions, for the first alert of each rule in each dataset.**

- *Reversed later*: at some later update the same rule's current interval includes no effect again, or excludes it on the other side.
- *Not supported at the end*: the final analysis of all studies (REML, Hartung-Knapp, floored) has a 95% interval that includes no effect, or excludes it on the other side.
- *Not upheld* = either. **Primary number: not-upheld first alerts / datasets, for each rule.**

Real data have no known truth, so none of these is called a false alert. Also reported: datasets where the final analysis excludes no effect but the anytime-valid rule never alerted (missed), and how many studies later it alerted.

## Part 2. Simulation: the actual false-alert rate

True mean 0. 20 studies per path, looked at after each. Standard errors uniform on 0.1 to 0.5. True tau 0, 0.25, 0.5 (at the ceiling) and 0.75 (above it, where the guarantee does not apply). 10,000 paths per scenario; seeds 7101 to 7104. Rules as above with ceiling 0.5, plus ceiling 0 (the common-effect rule, as in R's safestats) and one single Hartung-Knapp test after study 20. False alert = the rule ever excludes 0.

Power: true mean 0.3 and 0.6 with tau 0.25, seeds 7105 and 7106. Reported: probability of ever alerting and mean number of studies at the alert.

Monte Carlo standard error of a rate near 5% with 10,000 paths: 0.22 percentage points.

## Part 3. Worked replay

Six placebo-controlled JAK-inhibitor trials in atopic dermatitis (2020 to 2021), counts as stored in the rapidmeta-finerenone page `JAKI_AD_REVIEW.html` (commit bf7531236). It has fewer than 8 studies, so it is an illustration and is not counted in Part 1. The counts were not re-checked against the publications here.

## Changes

1. Before any replay was run: `dat.anand1999` has 34 rows from 31 trials (its help page says some trials are multi-arm and share a control group), which breaks rule B. The first comparison of each trial is kept, so k = 31. The other datasets with a repeated author and year (6 of them) are separate studies by the same authors.
