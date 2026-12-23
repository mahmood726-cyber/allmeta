# Risk-of-bias suggestions: page vs RobotReviewer and LLM baselines (round 3, 23 Dec 2026)

**Result in one line:** on the primary held-out set the page ties RobotReviewer run on the same records (Macro-F1 56.9 vs 55.4,
difference 1.5, 95% interval -2.1 to 5.2). It does not beat it. The page's rules are unchanged: one candidate text model (attrition)
met the pre-registered rule but is **not shipped**, and three others failed it. Published LLM scores are higher than the page.

Every "page" number in this file is for the shipped cue rules (`shared/rob-core.js`, rob-core-v1, identical to main).
All ratings are decision support and need human review: mean kappa on held-out records is 0.20.

## Win / tie / lose (paired 95% bootstrap interval of the Macro-F1 difference; tie = not separated, not "equal")
| Set | Records / papers | Page | RobotReviewer as run | Difference | Mean | Per domain |
|---|--:|--:|--:|---|---|---|
| **nc_held** (primary, held out) | 1045 / 240 | 56.9 | 55.4 | 1.5 [-2.1, 5.2] | **tie** | win: reporting; tie: 5 |
| ctest (secondary, seen by the cue rules in earlier rounds) | 793 / 127 | 60.9 | 56.2 | 4.7 [0.2, 9.2] | win | win: performance, reporting; tie: 4 |
| rr99 (4 domains) | 99 / 69 | 62.6 | 64.0 | -1.4 [-14.5, 11.8] | tie | **lose: allocation**; tie: 3 |
| rb2 (ROBoto2, RoB 2 labels, 5 domains) | 935 / 187 | 48.2 | 52.1 | -3.9 [-8.1, 0.1] | tie | win: D4; **lose: D1, D3**; tie: D2, D5 |
| nc_all (both halves of Non-Cochrane; includes nc_held) | 2161 / 496 | 56.8 | 56.6 | 0.2 [-2.5, 3.0] | tie | win: reporting; **lose: sequence, allocation, attrition**; tie: 2 |

The page is behind RobotReviewer on sequence generation, allocation concealment and attrition in the largest set, and on RoB 2
domains 1 and 3. "Always low" has higher raw accuracy than the page on ROBoto2 (66.3 vs 50.8) because most ratings there are low;
its kappa is 0.

## Primary set by domain (Macro-F1, 95% interval)
| Domain | n (low) | Page | RobotReviewer as run | Page minus RobotReviewer | |
|---|--:|---|---|---|---|
| sequence | 193 (119) | 59.6 [52.5, 66.5] | 66.0 [59.2, 72.8] | -6.5 [-14.0, 0.5] | tie |
| allocation | 92 (40) | 57.2 [46.1, 67.5] | 60.8 [49.9, 70.7] | -3.6 [-14.1, 6.4] | tie |
| performance | 63 (28) | 69.7 [56.0, 80.9] | 68.4 [54.7, 80.1] | 1.3 [-10.8, 13.8] | tie |
| detection | 231 (126) | 56.8 [50.3, 63.4] | 50.2 [43.9, 56.7] | 6.6 [-0.2, 14.1] | tie |
| attrition | 234 (162) | 44.8 [38.1, 50.9] | 46.3 [39.9, 52.3] | -1.5 [-9.7, 6.4] | tie |
| reporting | 232 (161) | 53.2 [46.3, 59.4] | 40.5 [34.2, 46.8] | 12.6 [5.9, 19.7] | win |

Accuracy, kappa, sensitivity, specificity and 3-level scores with intervals, for every method, domain and set:
[results_tables.md](results_tables.md) (numbers: `results.json`). Per-domain intervals are not adjusted for multiplicity.

## NOT SHIPPED: candidate text models
Candidates and the rule were fixed in [PREREGISTRATION.md](PREREGISTRATION.md) and committed before the held-out half was scored.
Development data: 1,643 records (RoBBR Cochrane train plus half of Non-Cochrane, split by paper).

| Domain | Development gain (cross-validated) | Held-out gain over the page, 98.75% interval | ctest gain | Met the rule | Shipped |
|---|---|---|--:|---|---|
| sequence | 8.5 [2.6, 14.0] | 0.0 [-10.1, 9.0] | 1.4 | no | no |
| allocation | 13.3 [5.1, 21.3] | -5.2 [-21.6, 10.3] | -6.5 | no | no |
| detection | 7.1 [0.8, 13.6] | -1.9 [-11.3, 7.1] | -3.0 | no | no |
| attrition | 12.1 [5.6, 18.6] | 11.2 [1.2, 21.2] | 10.9 | yes | **no** |
| performance, reporting | not above zero | not eligible | - | - | no |

**Why the attrition model is not shipped, although it met the rule** (decided after the held-out result was known):
* **Licence.** Its weights were fitted on RoBBR (CC-BY-NC 4.0); this repository is MIT.
* **It calls "low" more often.** On nc_held sensitivity would rise from 30.2 to 63.0 while specificity falls from 77.8 to 51.4, so
  49% of the not-low studies would be called low. A missed problem is usually the worse error in risk-of-bias work.
* **Agreement is not clearly better.** The kappa gain is not separated from zero (nc_held 0.07 [-0.06, 0.20]; ctest 0.18 [-0.03, 0.39]).
* Several of its largest weights are ordinary words ("with", "on", "a"), so it could not show a convincing reason.

**Non-shipped result, for the record** (the page's rules with the attrition model swapped in; this is not what the page does):

| Set | Page (shipped) | With attrition model | Model minus page | Model version minus RobotReviewer |
|---|--:|--:|---|---|
| nc_held, mean of 6 domains | 56.9 | 58.8 | 1.9 [0.6, 3.3] | 3.4 [-0.5, 7.2], tie |
| ctest, mean of 6 domains | 60.9 | 62.7 | 1.8 [-0.1, 3.7] | 6.6 [2.0, 11.0], win |
| rb2 D2 / D3 | 43.0 / 36.4 | 56.2 / 49.7 | 13.2 [5.0, 21.1] / 13.2 [5.0, 21.1] | - |

`attrition_check.py` holds checks added after seeing the result (they could only block shipping). On rb2 D3 kappa does not move
(0.00 [-0.10, 0.09]). Six of six constructed one-sentence cases were classified as intended, and all 40 test records with no
attrition sentence scored not low. The fitted weights are not in this version of the repository; earlier commits of the branch contain them.

## RobotReviewer: what was and was not run
* **Run:** the released bias model (`BiasRobot`; weight files match the Git LFS hashes of repo commit 9a27819) on all 810 papers.
  `rr_run.py` reproduces both upstream unit-test fixtures (document score 1.50563252; identical hashed feature vector).
* **NOT REPRODUCED:** the packaged application. It needs Python 3.6, TensorFlow 1.12, Keras 2.1.5, Grobid and RabbitMQ; neither
  Docker nor conda is on this PC. Installation was not attempted, so there is no install error to report.
* **Deviations:** numpy 2.5.5, scipy 1.18.1 and scikit-learn 1.10.0 instead of the 2018 versions; sentences from spaCy 3.8
  `en_core_web_sm` instead of spaCy 2.0; text as stored in the datasets instead of Grobid output; coefficients looked up by
  index instead of through a dense vector.
* **Published score not matched:** RoBBR Table 8 gives 56.7 on rr99; this run gives 64.0 (rule-based splitter: 64.0, the same). By
  domain, published / here: allocation 75.0 / 87.5, detection 39.1 / 45.7, performance 43.8 / 60.0, sequence 68.9 / 62.7. The cause
  is not known; different input text is possible. On average our run is the stronger opponent.
* RobotReviewer was trained on Cochrane reviews. Overlap with ctest cannot be checked here and would favour RobotReviewer.
* For rb2 its RoB 1 domains were mapped (sequence and allocation to D1, performance to D2, attrition to D3, detection to D4,
  reporting to D5). That mapping is ours, not its intended use.

## Optional local LLM
Not part of the page. Qwen2.5-3B-Instruct (Q4_K_M) in llama.cpp b13667 on this PC, 2 threads. **Partial: 54 of the 120 planned records**
(9 per domain, 49 papers); a 75-minute cap stopped it at a median 93 s per record.

| Same 54 records | Macro-F1 | Kappa |
|---|---|---|
| Page | 62.4 [45.8, 72.2] | 0.26 [0.01, 0.48] |
| RobotReviewer as run | 53.6 [36.7, 64.0] | 0.13 [-0.12, 0.36] |
| Local LLM | 36.6 [26.2, 44.4] | -0.05 [-0.17, 0.09] |

The page scores higher (25.8 [9.7, 37.0]), but **this says little about LLMs in general**. The model was very small and saw only
retrieved sentences, and 25 of its 54 answers broke the one-word format (22 "clearly unclear", 3 "clearly"). By the fixed rule those count as
"unclear"; it answered "low" 5 times. Two departures from the pre-registered plan, both made before any LLM score was seen: the
time cap, and asking the domains in rotation so that a capped run stayed balanced. In `results_tables.md` this set is still named llm120.

## Published LLM figures (not same-machine; context only)
| Source | Task | Published result |
|---|---|---|
| RoBBR, [arXiv 2411.18831](https://arxiv.org/abs/2411.18831), Table 8 as recorded in `benchmark/data/rob` | rr99, Macro-F1 | GPT-4o 65.6, Claude Sonnet-3.5 67.5 (page on the same records: 62.6) |
| ROBoto2, [arXiv 2511.03048](https://arxiv.org/abs/2511.03048) | RoB 2 signalling questions, micro-F1 | best model 0.71 overall, 0.77 to 0.88 by domain; human four-class kappa 0.40 |
| [arXiv 2512.01452](https://arxiv.org/abs/2512.01452) (GEPA prompts) | RoB 1, 100 trials | accuracy 0.30 to 0.80 by domain, kappa -0.04 to 0.60 (GPT-5 pair); 0.26 to 0.77 and -0.03 to 0.57 (open-weight pair) |
| Huang 2025, [JMIR e70450](https://doi.org/10.2196/70450), abstract via PubMed | RoB 2, 40 trials | accuracy vs Cochrane 57.5% / 70% overall, 65.2% mean of the other domains |

## Data
| Source | Version | Records used | Not used |
|---|---|---|---|
| RoBBR (Hugging Face `RoBBR-Benchmark/RoBBR`, CC-BY-NC 4.0) | revision 690b535 | ctrain 527, nc_dev 1116, nc_held 1045, ctest 793, rr99 99 | bias names outside the 6 domains: 189, 168, 160, 113, 0; 58 ctrain records whose paper is in a test set |
| ROBoto2 (GitHub `larchlab/ROBoto2`, CC-BY-NC 4.0) | commit dfb6131 | 187 manually rated papers x 5 domains | 58 of 245 manual ratings have no paper text; 203 LLM-assisted ratings excluded |

ctest by domain: sequence 125, allocation 125, performance 126, detection 161, attrition 137, reporting 119. Not obtained:
RobotReviewer's Cochrane training set (not searched for) and the data of arXiv 2512.01452 (download stopped, not repeated). No
dataset is redistributed beyond the subset already in `benchmark/data/rob`.

## Reporting items
Based on PRISMA-trAIce ([JMIR AI 2025;4:e80247](https://doi.org/10.2196/80247)) and the 2025 Cochrane / Campbell / JBI / CEE position
statement ([doi 10.11124/JBIES-25-00480](https://doi.org/10.11124/JBIES-25-00480)).

| Item | Here |
|---|---|
| Tool, version, access (M2) | `rob/index.html` with `shared/rob-core.js` rob-core-v1; open source, runs in the browser |
| Purpose and stage (M3) | suggests domain ratings at risk-of-bias assessment; does not decide |
| Input and training data (M4) | pasted report text; cue lists from the Cochrane Handbook; no fitted weights are shipped |
| Output (M5) | low / some concerns / high per domain, with the sentence used |
| Prompt (M6) | page: none. Optional LLM baseline: full prompt in `llm_run.py`, temperature 0, seed 1 |
| Algorithm and thresholds (M7) | strongest cue wins, ties go to high |
| Human oversight (M8) | each rating stays "suggested" until a person confirms or overrides it; the page now says so in its header and footer |
| Reference standard (M9) | review authors' published RoB 1 ratings (RoBBR); expert RoB 2 ratings (ROBoto2). Raters are known to disagree with each other |
| Metrics (M9, R2) | accuracy, kappa, sensitivity, specificity, Macro-F1, with paper-level bootstrap intervals |
| Data governance (M10) | page text stays in the browser; the LLM baseline ran on this PC only |
| Limitations (D1) | below |

A review using the page should report the tool name, version and date, what it was used for, and how the ratings were checked.

## Limitations
* No large LLM was run here, so there is no same-record comparison with one; published scores suggest the page would be behind.
* Benchmark inputs are full papers. The page is often given only an abstract or methods section, which was not tested.
* ROBINS-I suggestions have no benchmark here.
* The page's RoB 2 judges are simplified. Open PR #953 changes the D1 rule; on these 187 papers it would move D1 Macro-F1 from
  47.7 to 50.9 (measured separately; not part of this change).
* Both halves of the Non-Cochrane file share a source, so nc_held tests new papers, not a new source. ROBoto2 is the only external source.

## Reproduce
```
export ROB_WORK=<work folder>   # data/ = RoBBR json files, roboto2/ = ROBoto2 repo, rr/ = the two bias weight files + upstream fixtures
python build_sets.py
python -I rr_run.py --out $ROB_WORK/rr_preds.json $ROB_WORK/data/{rr99,nc_held,ctest,rb2,nc_dev}.json
python -I rr_run.py --splitter rules --out $ROB_WORK/rr_preds_rules.json $ROB_WORK/data/rr99.json
node run_page.mjs ctrain nc_dev nc_held ctest rr99 rb2
python -I learn.py dev && python -I learn.py apply nc_held ctest
python -I llm_run.py            # optional; needs the local llama.cpp server
python -I evaluate.py && node dump_rb2_attrition.mjs && python -I attrition_check.py
node ../../benchmark/run_rob_benchmark.mjs
```
Seeds: split sha256("b9r3|" + doi); bootstrap 20261223, 2000 resamples of papers; LLM sample 20261223. Python 3.12, Node 24.15, spaCy 3.8.21.
