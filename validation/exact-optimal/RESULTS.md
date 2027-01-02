# Exact interval for one common ratio: the optimal conditional confidence distribution

Page: `exact-rare-events`, panel "Optimal exact interval for a common ratio". Engine: `shared/exact-optimal.js`.

## Verdict
**Odds ratio, 36 scenarios with one common effect.** The optimal (mid-p) interval undercovers in none (coverage 0.940 to 0.963).
- **Beats gmeta "exact1" on width only.** Narrower in 36 of 36 scenarios, by about 2.7% in the median scenario and up to 17% with very rare
  events; under 1% when the control risk is 5-20%. Coverage is a tie: on the same 500 data sets each undercovers in 1 scenario (0.914, 0.918).
- **Beats `stats::mantelhaen.test(exact = TRUE)` on width only.** Narrower in 36 of 36, by 1.4% to 11%. That is the known effect of the
  mid-p convention; R's interval guarantees at least 95% if the model holds, ours does not.
- **Beats Peto on coverage.** Peto undercovers in 7 scenarios (lowest 0.878, MCSE 0.007), all with ratio 0.5 and 2:1 allocation.
- **Mantel-Haenszel: in practice a tie.** The rule fixed before the run says "beats" (0 against 1 undercovering scenario), but that one
  scenario comes from data sets with no events in one arm, where Mantel-Haenszel has no interval and was counted as missing the truth.
  Where it has an interval, its coverage there is 0.975. Our interval is never narrower (0% to 7% wider). The gain is that it always exists.

**Rate ratio, 36 scenarios: no gain worth claiming.** The rule again says "beats" for the same reason; the interval is wider than
Mantel-Haenszel's in all 36 (1% to 8%).

**When effects differ between studies every method here fails**, ours included (coverage 0.62 with tau² 0.25 and common events).

## Method
- Cunen C, Hjort NL 2026, arXiv 2602.18087 (read in full). With one common ratio the sum of the treatment events, given each study's
  total, carries all the information; its conditional distribution gives a confidence distribution that is optimal in their sense.
- Odds ratio: noncentral hypergeometric studies. Rate ratio: Poisson pairs, the paper's own model.
- The paper simulates the distribution of the sum; here it is computed exactly by convolution, so there is no simulation error.
- "Strict" is the same distribution without the half-correction. For the odds ratio that is the interval of `mantelhaen.test(exact = TRUE)`.
- Not new as an idea: exact conditional and mid-p intervals for a common odds ratio are decades old.

## R software, checked 2026-12-23
- **gmeta** 2.3-1 (exact1) was archived by CRAN on 2023-09-11 and is not installed here. The page's engine is a port pinned to stored output
  of the real package; the simulation uses a faster version that differs from that output by at most 7e-5 on the log scale.
- **metafor** 5.2.1 (current on CRAN): `rma.mh` and `rma.peto` give normal-approximation intervals for these models.
- **stats** (R 4.6.0): the strict interval only, no mid-p. It stopped with an error on one pair of large tables (1500/2000 against 100/2000
  and 900/1200 against 60/1200); this engine's estimate there agrees with a base-R `uniroot` solution.
- We did not search every CRAN package for a mid-p version, so we do not claim that R has none.

## Design, fixed before any simulation result was seen (2026-12-23)
Methods. OPT: the optimal conditional confidence distribution of Cunen & Hjort (arXiv 2602.18087, section 2): the sum of the
treatment events given each study's total, half-correction (mid-P). Two parameters: common odds ratio (binomial arms, noncentral
hypergeometric) and common rate ratio (Poisson pairs, the paper's own model).
Rivals for the odds ratio: gmeta "exact1" and its adjusted version (Liu, Liu & Xie 2014), the page's current method; the exact
interval of stats::mantelhaen.test(exact = TRUE); Mantel-Haenszel and Peto with Wald intervals (metafor rma.mh, rma.peto).
Rival for the rate ratio: Mantel-Haenszel risk ratio (metafor rma.mh, measure "RR").
Truth, common effect: k = 4, 8, 16; ratio 1 or 0.5; control risk uniform on 0.002-0.01, 0.01-0.04 or 0.05-0.2; control arm 50-500,
allocation 1:1 or 2:1 (treatment twice as large). 36 scenarios for the odds ratio and the same 36 for the risk ratio, 2000 data sets
each. Stress, reported but not part of the verdict: k = 8, log OR ~ N(log 0.5, 0.25), three risk ranges.
Data sets without events in all studies are redrawn and counted.
Metrics. Coverage over all data sets, a method without an interval counting as not covering and its failures counted. A scenario
undercovers when coverage < 0.95 - 3 MCSE = 0.9354. Width on the log scale, on data sets where both compared intervals are finite:
median of the paired ratio width(OPT) / width(rival).
"Beats X": OPT undercovers in no more scenarios than X, and either in fewer, or its median width ratio is below 1 in at least 30
of the 36 scenarios. Otherwise "not better", or "parity" when the width ratio is within 0.98-1.02 in at least 30.
Amendment before any result was seen: gmeta's weight fit takes 5-20 s per data set on this PC, so exact1 and its adjusted version run
on the first 500 data sets of each scenario (undercoverage threshold for them, and for OPT when compared with them, 0.95 - 3 MCSE = 0.9208).
Second amendment, also before any result: the adjusted version of exact1 is not compared. The fast code reproduces R's exact1 interval
(largest difference 7e-5) but not the adjusted one (up to 0.19 where the fitted beta distribution collapses to a point).

**How the exact1 comparison was judged.** Amendment 1 asks for both methods on the first 500 data sets with the 0.9208 limit; the table
below shows the optimal interval on all 2000. `first500.cjs`, added after the run, supplies the missing number (`results/first500.txt`):
1 of 36 for each method. The verdict is the same but rests on width alone.

## Results
### OR: 36 scenarios, coverage (then median width ratio optimal / rival)
| k | ratio | control risk | allocation | opt | exact1 | strict | mh | peto |
|---|---|---|---|---|---|---|---|---|
| 4 | 1 | 0.002-0.01 | 1:1 | 0.948 | 0.974 (0.891) | 0.970 (0.899) | 0.951 (1.049) | 0.945 (1.073) |
| 4 | 1 | 0.002-0.01 | 2:1 | 0.947 | 0.970 (0.923) | 0.970 (0.909) | 0.960 (1.035) | 0.944 (1.044) |
| 4 | 1 | 0.01-0.04 | 1:1 | 0.952 | 0.966 (0.977) | 0.967 (0.941) | 0.955 (1.011) | 0.947 (1.016) |
| 4 | 1 | 0.01-0.04 | 2:1 | 0.956 | 0.962 (0.983) | 0.964 (0.948) | 0.956 (1.008) | 0.956 (1.010) |
| 4 | 1 | 0.05-0.2 | 1:1 | 0.942 | 0.932 (0.996) | 0.952 (0.970) | 0.942 (1.002) | 0.942 (1.003) |
| 4 | 1 | 0.05-0.2 | 2:1 | 0.948 | 0.958 (0.997) | 0.958 (0.973) | 0.948 (1.001) | 0.948 (1.002) |
| 4 | 0.5 | 0.002-0.01 | 1:1 | 0.960 | 0.984 (0.845) | 0.979 (0.886) | 0.918 (1.074) | 0.960 (1.154) |
| 4 | 0.5 | 0.002-0.01 | 2:1 | 0.963 | 0.982 (0.893) | 0.980 (0.900) | 0.966 (1.049) | 0.950 (1.012) |
| 4 | 0.5 | 0.01-0.04 | 1:1 | 0.952 | 0.966 (0.965) | 0.963 (0.932) | 0.952 (1.016) | 0.957 (1.074) |
| 4 | 0.5 | 0.01-0.04 | 2:1 | 0.944 | 0.948 (0.976) | 0.957 (0.942) | 0.945 (1.010) | 0.923 (0.959) |
| 4 | 0.5 | 0.05-0.2 | 1:1 | 0.951 | 0.966 (0.993) | 0.961 (0.965) | 0.952 (1.003) | 0.956 (1.047) |
| 4 | 0.5 | 0.05-0.2 | 2:1 | 0.955 | 0.960 (0.996) | 0.963 (0.970) | 0.956 (1.002) | 0.925 (0.953) |
| 8 | 1 | 0.002-0.01 | 1:1 | 0.956 | 0.984 (0.886) | 0.970 (0.922) | 0.961 (1.023) | 0.951 (1.034) |
| 8 | 1 | 0.002-0.01 | 2:1 | 0.953 | 0.986 (0.916) | 0.967 (0.931) | 0.958 (1.017) | 0.950 (1.020) |
| 8 | 1 | 0.01-0.04 | 1:1 | 0.958 | 0.958 (0.973) | 0.963 (0.957) | 0.958 (1.005) | 0.957 (1.008) |
| 8 | 1 | 0.01-0.04 | 2:1 | 0.951 | 0.958 (0.981) | 0.956 (0.962) | 0.951 (1.004) | 0.950 (1.004) |
| 8 | 1 | 0.05-0.2 | 1:1 | 0.959 | 0.964 (0.995) | 0.964 (0.978) | 0.959 (1.001) | 0.959 (1.001) |
| 8 | 1 | 0.05-0.2 | 2:1 | 0.950 | 0.936 (0.996) | 0.958 (0.981) | 0.950 (1.001) | 0.950 (1.000) |
| 8 | 0.5 | 0.002-0.01 | 1:1 | 0.952 | 0.982 (0.828) | 0.971 (0.909) | 0.958 (1.035) | 0.959 (1.101) |
| 8 | 0.5 | 0.002-0.01 | 2:1 | 0.955 | 0.976 (0.884) | 0.967 (0.922) | 0.956 (1.023) | 0.940 (0.975) |
| 8 | 0.5 | 0.01-0.04 | 1:1 | 0.954 | 0.958 (0.960) | 0.967 (0.949) | 0.956 (1.008) | 0.964 (1.065) |
| 8 | 0.5 | 0.01-0.04 | 2:1 | 0.955 | 0.954 (0.974) | 0.960 (0.957) | 0.955 (1.005) | 0.927 (0.951) |
| 8 | 0.5 | 0.05-0.2 | 1:1 | 0.952 | 0.942 (0.993) | 0.958 (0.975) | 0.954 (1.001) | 0.958 (1.045) |
| 8 | 0.5 | 0.05-0.2 | 2:1 | 0.940 | 0.918 (0.995) | 0.944 (0.979) | 0.940 (1.001) | 0.902 (0.952) |
| 16 | 1 | 0.002-0.01 | 1:1 | 0.952 | 0.978 (0.880) | 0.962 (0.941) | 0.953 (1.011) | 0.951 (1.016) |
| 16 | 1 | 0.002-0.01 | 2:1 | 0.950 | 0.974 (0.911) | 0.961 (0.948) | 0.949 (1.008) | 0.948 (1.010) |
| 16 | 1 | 0.01-0.04 | 1:1 | 0.955 | 0.954 (0.972) | 0.961 (0.968) | 0.955 (1.003) | 0.954 (1.004) |
| 16 | 1 | 0.01-0.04 | 2:1 | 0.954 | 0.958 (0.980) | 0.959 (0.972) | 0.954 (1.002) | 0.954 (1.003) |
| 16 | 1 | 0.05-0.2 | 1:1 | 0.949 | 0.964 (0.995) | 0.953 (0.984) | 0.949 (1.000) | 0.949 (1.001) |
| 16 | 1 | 0.05-0.2 | 2:1 | 0.946 | 0.942 (0.996) | 0.949 (0.986) | 0.948 (1.000) | 0.948 (1.000) |
| 16 | 0.5 | 0.002-0.01 | 1:1 | 0.956 | 0.984 (0.835) | 0.971 (0.931) | 0.961 (1.017) | 0.968 (1.079) |
| 16 | 0.5 | 0.002-0.01 | 2:1 | 0.945 | 0.968 (0.884) | 0.957 (0.941) | 0.945 (1.011) | 0.922 (0.959) |
| 16 | 0.5 | 0.01-0.04 | 1:1 | 0.940 | 0.962 (0.957) | 0.949 (0.962) | 0.941 (1.004) | 0.951 (1.062) |
| 16 | 0.5 | 0.01-0.04 | 2:1 | 0.948 | 0.948 (0.972) | 0.959 (0.969) | 0.949 (1.003) | 0.912 (0.948) |
| 16 | 0.5 | 0.05-0.2 | 1:1 | 0.952 | 0.962 (0.992) | 0.956 (0.982) | 0.952 (1.001) | 0.951 (1.045) |
| 16 | 0.5 | 0.05-0.2 | 2:1 | 0.953 | 0.956 (0.995) | 0.955 (0.985) | 0.952 (1.000) | 0.878 (0.951) |

optimal: undercovers in 0 of 36, coverage 0.940 to 0.963
vs exact1: beats; exact1 undercovers in 1, coverage 0.918 to 0.986, no interval in 0 of 18000; optimal narrower in 36 scenarios, width ratio 0.828 to 0.997, middle 0.974
vs strict: beats; strict undercovers in 0, coverage 0.944 to 0.980, no interval in 0 of 72000; optimal narrower in 36 scenarios, width ratio 0.886 to 0.986, middle 0.957
vs mh: beats; mh undercovers in 1, coverage 0.918 to 0.966, no interval in 181 of 72000; optimal narrower in 0 scenarios, width ratio 1.000 to 1.074, middle 1.005
vs peto: beats; peto undercovers in 7, coverage 0.878 to 0.968, no interval in 0 of 72000; optimal narrower in 9 scenarios, width ratio 0.948 to 1.154, middle 1.010

### RR: 36 scenarios, coverage (then median width ratio optimal / rival)
| k | ratio | control risk | allocation | opt | mh |
|---|---|---|---|---|---|
| 4 | 1 | 0.002-0.01 | 1:1 | 0.966 | 0.967 (1.054) |
| 4 | 1 | 0.002-0.01 | 2:1 | 0.939 | 0.945 (1.039) |
| 4 | 1 | 0.01-0.04 | 1:1 | 0.951 | 0.949 (1.025) |
| 4 | 1 | 0.01-0.04 | 2:1 | 0.960 | 0.960 (1.022) |
| 4 | 1 | 0.05-0.2 | 1:1 | 0.968 | 0.957 (1.079) |
| 4 | 1 | 0.05-0.2 | 2:1 | 0.963 | 0.951 (1.078) |
| 4 | 0.5 | 0.002-0.01 | 1:1 | 0.965 | 0.914 (1.076) |
| 4 | 0.5 | 0.002-0.01 | 2:1 | 0.954 | 0.956 (1.051) |
| 4 | 0.5 | 0.01-0.04 | 1:1 | 0.954 | 0.957 (1.026) |
| 4 | 0.5 | 0.01-0.04 | 2:1 | 0.953 | 0.951 (1.022) |
| 4 | 0.5 | 0.05-0.2 | 1:1 | 0.961 | 0.948 (1.052) |
| 4 | 0.5 | 0.05-0.2 | 2:1 | 0.954 | 0.945 (1.058) |
| 8 | 1 | 0.002-0.01 | 1:1 | 0.953 | 0.955 (1.027) |
| 8 | 1 | 0.002-0.01 | 2:1 | 0.952 | 0.956 (1.021) |
| 8 | 1 | 0.01-0.04 | 1:1 | 0.958 | 0.955 (1.019) |
| 8 | 1 | 0.01-0.04 | 2:1 | 0.951 | 0.949 (1.018) |
| 8 | 1 | 0.05-0.2 | 1:1 | 0.963 | 0.951 (1.078) |
| 8 | 1 | 0.05-0.2 | 2:1 | 0.966 | 0.951 (1.079) |
| 8 | 0.5 | 0.002-0.01 | 1:1 | 0.954 | 0.964 (1.037) |
| 8 | 0.5 | 0.002-0.01 | 2:1 | 0.952 | 0.953 (1.026) |
| 8 | 0.5 | 0.01-0.04 | 1:1 | 0.961 | 0.960 (1.017) |
| 8 | 0.5 | 0.01-0.04 | 2:1 | 0.955 | 0.952 (1.016) |
| 8 | 0.5 | 0.05-0.2 | 1:1 | 0.961 | 0.953 (1.051) |
| 8 | 0.5 | 0.05-0.2 | 2:1 | 0.970 | 0.958 (1.058) |
| 16 | 1 | 0.002-0.01 | 1:1 | 0.958 | 0.962 (1.015) |
| 16 | 1 | 0.002-0.01 | 2:1 | 0.956 | 0.953 (1.012) |
| 16 | 1 | 0.01-0.04 | 1:1 | 0.953 | 0.948 (1.017) |
| 16 | 1 | 0.01-0.04 | 2:1 | 0.954 | 0.949 (1.016) |
| 16 | 1 | 0.05-0.2 | 1:1 | 0.963 | 0.949 (1.079) |
| 16 | 1 | 0.05-0.2 | 2:1 | 0.966 | 0.949 (1.078) |
| 16 | 0.5 | 0.002-0.01 | 1:1 | 0.952 | 0.958 (1.019) |
| 16 | 0.5 | 0.002-0.01 | 2:1 | 0.942 | 0.946 (1.014) |
| 16 | 0.5 | 0.01-0.04 | 1:1 | 0.956 | 0.957 (1.013) |
| 16 | 0.5 | 0.01-0.04 | 2:1 | 0.956 | 0.953 (1.013) |
| 16 | 0.5 | 0.05-0.2 | 1:1 | 0.962 | 0.954 (1.051) |
| 16 | 0.5 | 0.05-0.2 | 2:1 | 0.962 | 0.948 (1.057) |

optimal: undercovers in 0 of 36, coverage 0.939 to 0.970
vs mh: beats; mh undercovers in 1, coverage 0.914 to 0.967, no interval in 204 of 72000; optimal narrower in 0 scenarios, width ratio 1.012 to 1.079, middle 1.027

### Stress (tau² = 0.25, k = 8), coverage
0.002-0.01: opt 0.922, strict 0.946, peto 0.931, exact1 0.962, mh 0.929
0.01-0.04: opt 0.822, strict 0.845, peto 0.824, exact1 0.852, mh 0.819
0.05-0.2: opt 0.620, strict 0.630, peto 0.631, exact1 0.610, mh 0.621

redrawn data sets without any event: 7

## Check against R
The first 25 data sets of every scenario were analysed in R as well (`r-check.R`):

```
R 4.6.0 metafor 5.2.1
mh       1875 intervals, largest difference on the log scale 5.3e-15, availability differs in 0, infinite in R and here 0
peto      975 intervals, largest difference on the log scale 5.3e-15, availability differs in 0, infinite in R and here 0
strict    975 intervals, largest difference on the log scale 0.0034, availability differs in 0, infinite in R and here 4
```

The strict differences come from the root-finding tolerance of `mantelhaen.test` (largest at an odds ratio near 0.0013). The panel's base-R
script recomputes the median and both intervals; it matched on 8 analyses (40 of 40 numbers within 1e-6). In 540 random data sets
every limit met its target probability to 6e-11.

## A slip in the paper
Its Table 1 prints the lidocaine trials with the two arm sizes exchanged relative to `metadat::dat.hine1989`. The printed interval, 1.01 to
3.01, follows from the metadat arms (exact: 1.019 to 3.009), not from the printed table (1.053 to 3.110).

## Limits
- One common ratio is assumed. This is for homogeneous rare-event data and no substitute for a random-effects model.
- The mid-p interval has no guaranteed coverage; 0.939 was the lowest seen in 72 scenarios of 2000 data sets.
- The rate-ratio version treats binomial arms as Poisson and is conservative when events are common (up to 0.970).
- exact1 ran on 500 data sets per scenario (MCSE about 0.010). Its "adjusted" version was not compared.
- Two ratios (1 and 0.5), arms of 50 to 1000. Checked in Chromium only.

## Wording for the paper
"For a common odds ratio, an exact conditional mid-p interval based on the optimal confidence distribution of Cunen and Hjort kept coverage
between 0.940 and 0.963 in 36 simulated scenarios. It was narrower than the exact interval in base R (by 1 to 11%) and than the exact1 method
of the archived gmeta package (by up to 17% with very rare events, under 1% when events were common). It performed like Mantel-Haenszel when
both arms had events, and unlike it still gave an interval when one arm had none. With heterogeneous effects all common-effect intervals
undercovered."

## Reproduce
`node sim.cjs run` · `node sim.cjs export` · `Rscript r-check.R` · `node summarise.cjs` · `node first500.cjs` · `node exact1-fast.cjs`
