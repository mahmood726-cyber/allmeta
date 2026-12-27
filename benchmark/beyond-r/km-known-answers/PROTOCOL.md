# B5 check against known answers: protocol (written 26 Dec 2026, before any result was produced)

Question: when patients with known survival are turned into a published-style curve and at-risk table, how close is the page's
reconstruction (km-guyot-v1.js, which equals IPDfromKM 0.1.10 row for row) to the truth? Agreement with R is a different question.

## Truth
Each replicate simulates two arms of individual patients (time, event). Truth is that simulated data: its Kaplan-Meier curve,
its Cox hazard ratio (arm 2 vs arm 1, Efron ties, the page's own engine), its median per arm, its event count per arm.
Follow-up is 36 months (administrative censoring), plus the dropout named in the scenario. 1,000 replicates per scenario, seeds fixed
in run.mjs (seed = 5000 + 7919 x scenario index + replicate).

## What the "publication" gives (the input)
The truth curve is read at the stated reading step (months), with independent normal noise of the stated SD on the survival scale
(clipped to 0..1, rounded to 4 decimals), a number-at-risk table at the stated interval (exact counts) or only the starting N, and
the true total events when the scenario says "total reported". Reconstruction is plain `AlmKmGuyot.reconstruct` (IPDfromKM 0.1.10
semantics). The page's optional "match reported total" is reported separately, only where a total is given.

## Scenarios (fixed now)
| id | arm size | control median (mo) | HR | dropout | reading step | noise SD | at-risk table | total events |
|---|---|---|---|---|---|---|---|---|
| S1 reference | 200 | 24 | 0.7 | none | 1 | 0 | every 6 | no |
| S2 small trial | 30 | 24 | 0.7 | none | 1 | 0 | every 6 | no |
| S3 few events | 100 | 120 | 0.7 | none | 1 | 0 | every 6 | no |
| S4 sparse at-risk | 200 | 24 | 0.7 | none | 1 | 0 | every 12 | no |
| S5 start N only | 200 | 24 | 0.7 | none | 1 | 0 | start only | no |
| S5t start N + total | 200 | 24 | 0.7 | none | 1 | 0 | start only | yes |
| S6 noisy reading | 200 | 24 | 0.7 | none | 1 | 0.01 | every 6 | no |
| S7 coarse reading | 200 | 24 | 0.7 | none | 3 | 0 | every 6 | no |
| S8 heavy early dropout | 200 | 24 | 0.7 | 40% lost, exponential mean 8 mo | 1 | 0 | every 6 | no |
| S9 crossing hazards | 200 | 24 (shape 1.5) | arm 2 shape 0.8, median 30 | none | 1 | 0 | every 6 | no |
| S10 small + sparse + few events | 40 | 120 | 0.7 | none | 1 | 0 | every 12 | no |
Weibull shape 1 unless stated. Median-to-scale: scale = median / ln2^(1/shape).

## Measures (per replicate, then summarised over replicates)
1. Survival error (as the IPDfromKM paper reports): reconstructed KM minus true KM per arm on a 0.5-month grid from 0 to 36;
   RMSE, mean absolute error (MAE) and largest absolute error (MaxAE). Summary: mean over replicates and arms; 95th percentile of MaxAE.
2. Hazard ratio: error in log HR (reconstruction minus truth): mean (bias), mean absolute, 95th percentile absolute. Also reported as a
   percentage of the HR (exp(error) - 1).
3. Median per arm: absolute error in months where both truth and reconstruction reach 0.5; count of replicates where only one reaches it.
4. Events per arm: mean signed and mean absolute error against the true count.
5. Failures: replicates where the reconstruction throws or returns no rows; they are counted, not dropped silently.

## Not decided after seeing results
No scenario, measure, seed or replicate count is changed after the first run. Anything unfavourable is reported as it came out.
IPDfromKM itself was not run in the cloud (no R). `export-cases.mjs` writes the first 100 replicates of each scenario and
`run-ipdfromkm.R` computes the same measures with IPDfromKM on pc2; the JS and R summaries are to be compared there.
