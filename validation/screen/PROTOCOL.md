# Screen page vs ASReview: protocol (written and committed before any result was seen)

**Question.** Does the allmeta `screen` ranker match or beat ASReview LAB v2 models on labelled reviews?

**Data.** SYNERGY 1.0 (DOI 10.34894/HE6NAQ, CC0), title + abstract + final inclusion label. All 26 sets are exported.
`Brouwer_2019` (38,114 records) and `Walker_2018` (48,375) are not part of the primary analysis: per-record
retraining on them does not fit the available CPU. That leaves 24 sets; denominators are always stated.

**Split.** Seed 20261223, in `datasets.json`. 12 tuning sets, 12 test sets. The three SYNERGY sets that earlier rounds
used to tune the page's Naive Bayes (Appenzeller-Herzog, Bos, Wolters) are forced into the tuning half.
All choices for a new page model are made on the tuning half only. **One** candidate is then run on the test half, once.
ASReview's own source states its ELAS parameters "have been optimized on the SYNERGY dataset", so ASReview is in-sample on
both halves and the page is held out on the test half. This asymmetry favours ASReview.

**Simulation.** 10 prior sets per dataset (1 relevant + 1 irrelevant, `priors.json`), the same for every tool. One record
per query, retrain after every label, highest score first. A run ends when every relevant record is found; later order
cannot change any metric.

**Metrics.** One script (`analyse.py`) computes all metrics from the label sequence, for every tool. The two priors are
excluded, so N = records - 2 and P = relevant - 1. s95 = records screened when ceil(0.95 P) are found.

* recall at 10, 20 and 50% screened
* WSS@95 = 0.95 - s95/N
* ATD = mean over relevant records of (rank found)/N, lower is better
* loss = `asreview.metrics.loss`, lower is better
* TNR@95 = irrelevant records not screened at s95 / all irrelevant records
* precision and F1 at s95

**Primary outcome:** WSS@95. **Key secondary:** loss. The rest is descriptive.

**Statistics.** Unit = dataset (mean over its 10 priors). Two-sided Wilcoxon signed-rank test, wins/ties/losses (tie: absolute
difference < 0.0005), mean paired difference with 95% percentile bootstrap CI over datasets (10,000 resamples, seed 1).
No multiplicity correction; p-values are reported as they are.

**Wording rule.** "Beats" needs a mean difference in the page's favour and p < 0.05 on the test half. "Not separable" is used
when p >= 0.05; that is not evidence of equality. Otherwise "behind".

**Tuning objective.** mean(WSS@95) - mean(loss) over the 12 tuning sets.

**Shipping gate.** The candidate replaces the page's default only if, on the test half, it improves on the current page in both
mean WSS@95 and mean loss, with p < 0.05 on at least one of the two.

**Stopping rules**, applied to each tool's own sequence: 50 and 100 consecutive irrelevant records; consecutive irrelevant records
equal to 5% of N; and the page's `mlBuscarP` (hypergeometric, target recall 95%, confidence 95%, checked every 1% of N).
Reported: recall at stop, relevant records missed, share of runs reaching 95% recall, work saved (1 - screened/N).

**Secondary runs** (only if CPU time allows): the 15 Cohen sets as an external collection; ELAS-heavy and ELAS-lang on
the smallest sets.

## Amendments (dated; the text above is unchanged)

**2026-12-23, before any candidate was chosen and before any page-vs-ASReview comparison on a test dataset.**

1. *Competitor.* ASReview 3.3 (21 Dec 2026) made ELAS-u5 its default (same method as u4; C 0.024, ratio 9.242, max_df 1.0;
   optimised on SYNERGY+ according to its source). u5 becomes the main competitor. u4 (default of v2 and of v3 before 3.3) and
   u3 (v1-style Naive Bayes) stay.
2. *Tuning cadence.* Tuning runs refit every max(1, 0.5% of labelled) records and use 4 prior sets, for reference and candidates
   alike. Test runs keep one record per query and 10 prior sets.
3. *What was seen of the test half.* While checking the harness against ASReview, the number of records screened by ASReview until
   the last relevant one was printed for Donners, Meijboom and Oud (u3, u4), and the u4 loss for one Meijboom run. No page or
   candidate result on a test set was seen, and nothing was chosen from these.
4. *Several machines.* Datasets may be divided over machines. All tools for one dataset run on the same machine.

**2026-12-24, before any test-half result was produced.** The test half is launched now from the frozen candidate
(`FINAL_CONFIG.json`, page sha256 verified equal to `page_sha256_lf` at launch). Baselines (ELAS u5/u4/u3, page NB) and the
candidate run in parallel on one machine (`pc2`), 10 priors, one record per query. No other candidate will be run on the test half.
