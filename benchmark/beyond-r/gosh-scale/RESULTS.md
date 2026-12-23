# GOSH at scale: gosh page vs `metafor::gosh`

Benchmark only; no page code changed, no CI spec. Run: `PORT=8114 NODE_PATH=/opt/node-tools/node_modules node benchmark/beyond-r/gosh-scale/run.cjs` from the repo root with `python3 -m http.server 8114` serving the repo. `ONLY=parity` reruns just the parity step. Raw numbers: `results.json`. Data: seeded synthetic (`data.cjs`), two planted outlier studies.

## Caveats (read first)
- Shared 4-core container, headless Chromium only (Firefox/WebKit not run). Page timings are median of 5 after 1 warm-up and are order-of-magnitude.
- R side is **real WebR 0.5.5 + metafor 4.8-0 in the browser (WASM)**, which is slower than native R. Native `Rscript` is not installed here, so no native-R timing exists. Do not read the ratio below as "page vs native R".
- The page caps its sampled preview at 100,000 draws. `metafor::gosh` defaults to 1,000,000 sampled subsets when 2^k-1 exceeds 1e6 (k >= 20); that default was **not** run (extrapolation only: roughly 10x the 1e5 time, i.e. ~2.5-3 min in WebR).
- Page sampling (uniform size 2..k, with replacement) and metafor sampling (binomial size) are different designs, so the timing compares equal subset *counts*, not identical samples. Result parity (below) uses identical subsets.

## Time to result (seconds; page = click to result; R = `system.time(gosh(..., subsets=n))` in WebR)
Values from `results.json` (see file for medians/min/max). Representative (FE | DL):

| k | n subsets | page | WebR gosh |
|---|---|---|---|
| 15 | 32,767 (all) | 0.46 s | 3.7 s / 3.5 s |
| 20 | 1,000 | 0.01 s | 0.38 s / 0.16 s |
| 20 | 10,000 | 0.14 s | 1.6 s / 1.3 s |
| 20 | 100,000 | 1.3 s | 17 s / 18 s |
| 30 | 1,000 | 0.02 s | 0.14 s / 0.15 s |
| 30 | 10,000 | 0.11 s | 1.9 s / 1.5 s |
| 30 | 100,000 | 1.5 s / 1.3 s | 16 s / 19 s |

At 1e5 subsets the page is about 12-15x faster than WebR gosh. Part of that is WASM overhead, so native R would narrow the gap by an unmeasured amount.

## Exact enumeration beyond metafor's reach
The page's streamed exact mode (Web Worker) enumerates every subset: k=20 (1,048,575 subsets) 2.6-3.1 s, k=22 (4,194,303) 2.7-3.3 s wall in the UI. Node engine, all subsets incl. quantile pass: FE k=20 0.12 s, k=22 0.38 s, k=24 1.4 s, k=26 4.7 s; DL k=20 0.30 s, k=22 1.4 s, k=24 7.6 s. Cost grows ~4x per +2 studies; the page allows manual exact up to k=30, which is **extrapolated** to many minutes (not measured). metafor only enumerates fully for 2^k-1 <= 1e6 (k <= 19), otherwise it samples.

## Parity on identical subsets (page vs metafor refit)
The page's own subset member lists were passed to R, each refit with `rma(method=FE|DL, threshold=1e-10)`, compared to the page's mu, I2 (%), tau2. k=15 used every 17th of the 32,767 enumerated subsets (1,928); k=20 and 30 used 2,000 sampled subsets. Max abs differences: mu <= 5.6e-16, I2 <= 1.4e-13, tau2 <= 1.8e-15. All pass 1e-8 (FE and DL, k=15/20/30). Not covered: other estimators, other data, the full 1e6 subsets.

Also, k=15 full enumeration: `metafor::gosh` vs page exact engine, max abs diff of mean/min/max estimate and mean I2 = 5.7e-14 (FE and DL).

## Brushing
No brushing linked to the forest plot exists. The page has "Highlight study" (colours subsets containing a chosen study), "Highlight plot heterogeneity", and per-study inclusion summaries (with/without counts in exact mode). No feature was added: a linked brush would change `#plus-results`, which has frozen pixel references, and was not clearly worth that risk.
