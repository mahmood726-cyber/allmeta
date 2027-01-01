# RMST difference between two small arms: interval versus survRM2

**Verdict: beats survRM2 on coverage** (rule in `PREREG.md`), by a small margin, not in every setting, and at a cost in width and power.
RMST, SE, difference and the usual interval are at parity.

Page: km-reconstructor, panel "Difference in restricted mean survival time", which works on the two stored arms. The page had no RMST before.
Chen et al. (BMC Med Res Methodol 2025, doi:10.1186/s12874-025-02563-9) show that transforming RMST / horizon corrects the inflated type I
error of RMST tests in small samples; their package compRM gives tests of equality. The page uses their complementary log-log scale for
each arm and combines the arms into an interval for the difference in time units with the MOVER rule (our combination, not theirs).

Versions: R 4.6.0, survRM2 1.0.5 (December 2026 library), Node. compRM was not installed or compared; nor was survRM2perm, which gives a permutation test.

## Parity on 120 data sets (`reference.R`, test `rmst_diff.test.cjs`)
Arms of 8 to 100 patients, with ties and varied horizons: RMST, SE, difference and usual interval equal `survRM2::rmst2` to 1e-9.
The small-sample interval equals a separate R calculation to 1e-9.

## Coverage (`simulate.cjs`, 10,000 repetitions x 72 scenarios; MCSE of one coverage 0.0022)

| | survRM2 | small-sample (page) | arcsine scale (secondary) |
|---|---|---|---|
| mean distance from 0.95 | 0.0075 | **0.0050** | 0.0106 |
| scenarios with coverage of at least 0.94 | 55 of 72 | **68 of 72** | 45 of 72 |
| lowest coverage | 0.928 | 0.926 | 0.905 |
| type I error at 0.05, 24 null scenarios | 0.0551 | **0.0493** | 0.0596 |
| power, hazard ratio 0.6 | **0.297** | 0.276 | 0.303 |
| power, delayed effect | **0.102** | 0.087 | 0.104 |

The difference in mean distance is 0.0025 with an MCSE of at most 0.0004. Taken one by one, the page is closer in 18 scenarios, survRM2 in 6,
and 48 are within noise. Mean coverage, survRM2 / page (median width ratio):

| patients per arm | 20% events by the horizon | 50% | 80% |
|---|---|---|---|
| 15 | 0.961 / 0.936 (1.32) | 0.932 / 0.955 (1.06) | 0.939 / 0.955 (0.98) |
| 25 | 0.948 / 0.950 (1.23) | 0.939 / 0.955 (1.04) | 0.940 / 0.950 (0.99) |
| 50 | 0.945 / 0.958 (1.12) | 0.946 / 0.954 (1.02) | 0.945 / 0.951 (0.99) |
| 100 | 0.947 / 0.954 (1.06) | 0.947 / 0.950 (1.01) | 0.946 / 0.949 (1.00) |

- The gain is with 15 to 25 patients per arm and 50% or more events. With 15 per arm and 20% events the page is **worse**: wider, and lower coverage.
- When an arm has no event (11,930 repetitions, nearly all at 20% events) survRM2 prints an interval that treats that arm as known exactly;
  it held the truth in 72% of them. The page gives no interval. These repetitions are not in the table above, for either method.
- 6,933 repetitions in which an arm's last observed time fell before the horizon are left out for every method; survRM2 stops there too.
- With 100 patients per arm the two intervals are practically the same.

## Limits
- Intervals treat the arms as real patient data. On this page they are rebuilt from a published curve, and that error is not included.
- Equal arms, exponential or piecewise-exponential survival, one fixed horizon. The horizon should be chosen beforehand.
- The method was chosen from the paper before the simulation. The arcsine scale, which the paper recommends for horizons near the end of
  follow-up, did worse than survRM2 here and is not offered.

## Wording for the paper
"The page reports the RMST difference with the same numbers as survRM2, and an interval on the complementary log-log scale for small arms. In
72 simulated scenarios with 15 to 100 patients per arm its mean distance from 95% coverage was 0.5 points against 0.8 for survRM2. The gain
was limited to arms of about 15 to 25 patients with at least half having an event; with 15 patients and 20% events it did worse. Power was one to two points lower."
