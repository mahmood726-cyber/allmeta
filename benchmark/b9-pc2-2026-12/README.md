# B9 on pc2: screening and risk of bias, 21 Dec 2026

Goal: bring the screen page level with ASReview's default SVM and the rob page level with RobotReviewer, trying 2024-26
methods (embeddings, learned classifiers) that the cloud rounds (PR #1196, #1198) could not install. **Result: nothing
shipped. No tested method beat the incumbent by more than seed noise; several were worse.** Numbers are all measured here
(pc2, CPU only, ASReview 2.2, scikit-learn 1.8, sentence-transformers 5.6).

## 1. Screening (19 labelled sets, WSS@95)
Harness: `sim.py` / `run_cfg.py` run ASReview's own `SVM`, `NaiveBayes`, `Balanced` classes on precomputed features with
ASReview's protocol (1 included + 1 excluded prior, one record per query, max-certainty ranking, priors counted in WSS).
Seeds 42, 7, 2024.

| Method | all-19 WSS@95 |
|---|--:|
| ASReview default SVM (tfidf 1-2gram, sublinear, max_df .95, ratio 9.8, C .11), our harness | **0.4674** |
| (reference) ASReview's NB u3, earlier measurement in BENCHMARK_ASREVIEW.md | 0.428 |
| MiniLM-L6 sentence embeddings + logistic regression (ratio 2, C 1) | 0.4308 |
| z-scored 50/50 blend of TF-IDF SVM and MiniLM LR | 0.4652 (diff -0.002, 9/19 wins, Wilcoxon p = 0.83) |
| **Shipped page NB, same 1+1 prior protocol** (`PRIORS=2 node benchmark/run_headless.mjs`) | **0.4551** (diff -0.012, 6/19 wins, p = 0.24) |

The 0.4674 reproduces the 0.466 quoted in PR #1196. Reading:
* The earlier "page 0.445 vs ASReview SVM 0.466" mixed protocols (page uses 20 random priors). Like for like, the page is
  0.012 behind ASReview's SVM; the paired test cannot separate them (p = 0.24), but the page does not equal or beat it either.
* Dense embeddings alone lose clearly (0.431), and blending them into the SVM adds nothing. This matches the repo's earlier
  MiniLM result. Only MiniLM-L6 was tried (the model small enough to ship as ~23 MB ONNX); larger encoders (bge, e5,
  MedCPT) were not run because the blend showed no complementary signal and each costs more than an hour of CPU here.
* Not shipped: no gain, and an in-browser embedding model would add tens of MB and minutes of embedding time for large sets.
* `benchmark/run_headless.mjs` is the fixed harness from PR #1196 plus an optional `PRIORS=<n>` env var (default unchanged).

## 2. Risk of bias (RoBBR full test, 793 records in the 6 canonical domains, binary low vs not-low Macro-F1)
Rules are the unchanged `shared/rob-core.js`. Learned models (`rob_fit.py`, `rob_fit_emb.py`, `rob_select.py`) are per-domain
logistic regressions fitted on the RoBBR train file only (566 records), with C and the decision threshold chosen by 5-fold
paper-grouped CV on train. Features: TF-IDF of retrieved evidence sentences; MiniLM mean embedding of those sentences; the
rule engine's cue-vote vector; combinations. Evidence sentences = first 10 sentences per paper matching Handbook vocabulary
for the domain (`rob_extract.js`).

| Domain (test n) | Rules | TF-IDF+rules | MiniLM | MiniLM+rules |
|---|--:|--:|--:|--:|
| sequence (125) | 76.1 | 71.5 | 59.6 | 75.0 |
| allocation (125) | 67.4 | 59.2 | 61.4 | 58.8 |
| blinding participants (126) | 69.3 | 62.3 | 50.0 | 60.5 |
| blinding outcome (161) | 55.1 | 47.9 | 49.7 | 48.3 |
| incomplete outcome data (137) | 47.9 | 48.0 | 55.1 | **57.0** |
| selective reporting (119) | 49.7 | 49.7 | 52.6 | **57.0** |
| mean of 6 | 60.9 | 56.4 | 54.7 | 59.4 |

* MiniLM+rules raises the two weak domains (+9.1, +7.3) but paired-bootstrap 95% CIs include zero ([-1.2, 19.5], [-2.0, 17.0])
  and it loses 7-9 points on three strong domains. Choosing, from train data only, which domains use the model (CV score above
  the rules' train score) gives a mean of 58.2, below the rules' 60.9. Hand-picking attrition and reporting after seeing test
  would be selection on the test set, so it is not done.
* Train-CV scores (50-92) are far above test scores, so CV on train overstates how well these models transfer.
* The head-to-head RobotReviewer subset (99 records, 4 domains) is unaffected: rules 62.6 vs RobotReviewer's published 56.7.
  The weak domains (attrition, reporting) are not in that subset. Fine-tuning a transformer was not run: with 100 train
  records per domain, a test difference of 7-9 points is not resolvable at n of 120-140, so it could not justify shipping.

## Reproduce
```
python benchmark/b9-pc2-2026-12/embed.py sentence-transformers/all-MiniLM-L6-v2     # ~1.5 h on 4 cores
python benchmark/b9-pc2-2026-12/run_cfg.py svm_u4 '{"parts":[{"feat":"tfidf_u4","clf":"svm"}]}' 42,7,2024
SEEDS=42,7,2024 PRIORS=2 OUT=b9-pc2-2026-12/res/page_nb_priors2.json node benchmark/run_headless.mjs
node benchmark/b9-pc2-2026-12/rob_extract.js && python benchmark/b9-pc2-2026-12/rob_fit.py   # then rob_emb.py, rob_fit_emb.py, rob_select.py
```
Paths inside the scripts point at `F:/allmeta-b9pc2` and `F:/allmeta/benchmark/data/rob` and need editing elsewhere.
Embeddings (52 MB) and RoBBR-derived records are git-ignored.
