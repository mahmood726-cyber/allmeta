# Small-study-effects dashboard: does "the methods agree" beat a single test?

Claim tested (plan test A/B, B3.1): a one-glance summary with a disagreement flag controls the false-alarm rate better than "any method flags", and saves choosing a test in advance. Reproduce: serve the repo root (`python3 -m http.server 8102`), then `node simulate.mjs http://localhost:8102 2000` (needs Playwright; seeds fixed from 20261222, 2000 replications per cell; about 1 minute). The engines are the ones shipped on `pubbias-tests/index.html` (`window.__almPubBiasEngine`, `AlmSelModel`); `sim-core.js` runs inside that page. Files: `results.json`, `results.md` (percent of replications flagged).

Design: k = 10, 20, 50; tau = 0 or 0.2; theta = 0.3; SE = sqrt(4/n), n uniform 30 to 300. Three mechanisms: none; selection (a study is published for certain if z > 1.96, with probability 0.3 otherwise); small-study effect (true effect = theta + 2 * SE, no selection).

## What came out (percent flagged at 0.05)
Rule votes are Egger, Begg-Mazumdar, Thompson-Sharp and the selection-model LRT.

- **No bias.** Any one of the four flagging: 10.8% to 13.8% (about 2.5 times the nominal 5%). At least 2 of the 4: 2.9% to 5.1%. Each single test: 2.6% to 7.5%. **Trim-and-fill imputing at least one study: 46% to 68%**, so it is shown as an adjustment and never counted as a flag.
- **Selection.** The selection-model LRT is by far the strongest (k = 50, tau 0: 77% vs 22% to 25% for Egger/Begg). At least 2 of 4 is 7% to 28%, between the regression tests and the LRT.
- **Small-study effect.** Egger, Begg and Thompson-Sharp are strong (k = 50, tau 0: 88% to 93%), the selection LRT weak (59%); at least 2 of 4 is 93%, equal to the best single test there.
- **Honest cost.** No combination beat the best single test for the mechanism that generated the bias. What the rule buys is not having to know the mechanism in advance while keeping the error rate at or below nominal. The dashboard's claim is that, not extra power.
- **Caveats.** The selection scenario is the one the selection model assumes, so it favours that test. Binary data were not simulated (the dashboard uses Peters in place of Egger there and says the rule was not simulated). 2000 replications gives a Monte Carlo SE of about 0.5 points near 5%.

## z-curve (arXiv 2509.07171)
Not implemented: that paper's "z-plot" is a model-fit diagnostic that overlays the model-implied distribution of z-statistics on the observed one for Bayesian models (random effects, PET, three-parameter selection, RoBMA) and is implemented in the RoBMA R package. It needs those Bayesian fits (JAGS on pc2) and is a picture, not an effect-size test; it does not fit this dashboard. Only the abstract was read.
