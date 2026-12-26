# B9 round 2: learned pairwise matcher for citation-dedup (21 Dec 2026)

> **Superseded by round 3 (23 Dec 2026): [`validation/dedup/RESULTS.md`](../../validation/dedup/RESULTS.md).** Two corrections.
> (1) The Depression figures below (.9884 record, .9909 pair) came from the standalone script. The page's own learned matcher
> scored .9429 (pair, held out) there, because it read PubMed's "10.x/y [doi]" as a different DOI; fixed in round 3, now .9906.
> The same bug held the Rules engine at .9557; it is now .9910. (2) ASySD has since been run (0.4.7, PR #1401), so use the
> as-run figures there instead of the paper figures quoted below.

Round 1 (`../b9-attempt-2026-12/README.md`) tried hand rules (author overlap, DOI-conflict override) and lost on held-out
data. Round 2 replaces hand rules with a **learned pairwise matcher** that also reads the fields the page ignored
(pages, volume, issue, journal, abstract start), as ASySD does.

## Method
`learned_dedup.cjs` (pure JS, no dependencies):
* Candidate pairs by blocking: DOI, year+first page+volume, year+first page+first surname, abstract prefix, exact title,
  title-trigram prefix filter (Jaccard >= 0.6, rare trigrams only).
* 27 pair features: title trigram Jaccard, DOI equal/conflict/missing, year gap, first-surname equal, author-token Jaccard,
  journal similarity, first/last page equal, volume, issue, abstract-start Jaccard, missingness flags, 4 interactions.
* Logistic regression (full-batch Adam), probability >= 0.5 links a pair; links applied strongest first, one DOI per cluster
  (same rule as the shipped page). Threshold 0.5 fixed in advance, never tuned. A boosted-tree model (150 trees, depth 4)
  was also tried and was no better (SRSR .9897, Depression .9872 vs logistic .9943 / .9885, trained on the 3 small sets).
* Truth = shared `duplicateid` in ASySD's labelled sets (OSF 2b8uq).

## Results, leave-one-set-out (weights trained on the other four sets, test set unseen)
Record-level sensitivity/precision/F1 (a removed record is correct if it shares the kept record's truth group; the way ASySD's
paper counts duplicates removed). ASySD figures are copied from its paper (BMC Biology 2023, PMC10483700, Tables 5-13), not re-run.

| Set | Learned F1 (sens / prec) | Shipped rules F1 | ASySD paper F1 (sens / prec) |
|---|---|--:|---|
| Diabetes | .9964 (.996 / .997) | .9845 | **.999** (.998 / 1.0) |
| NeuroImaging | **.9950** (.994 / .996) | .9873 | .991 (.985 / .998) |
| Cardiac | .9909 (.984 / .998) | .9854 | **.996** (.992 / .999) |
| SRSR | **.9940** (.990 / .998) | .9934 | .989 (.981 / .998) |
| Depression | **.9884** (.982 / .994) † | .9806 | .972 (.951 / .994) |

Pairwise F1 (the round-1 metric), learned vs shipped: Diabetes .9929 vs .9764, Neuro .9945 vs .9865, Cardiac .9908 vs
.9850, SRSR .9932 vs .9927, Depression .9909 † vs .9557. Training on only the three small sets and testing on the two large
ones (a stricter split) gave SRSR .9943 and Depression .9885 † pairwise F1.

† Standalone script (`learned_dedup.cjs`), not the page. The page's own learned matcher scored .9429 (pairwise, held out) on
Depression at the time and .9906 after the DOI fix in round 3.

## Honest reading
* Better than the shipped rules on all five sets, on the three small sets (+.006 to +.012 record-level F1) and on Depression (.9806 -> .9884; missed pairs 1,192 -> ~215) †;
  on SRSR the gain is within noise (.9934 -> .9940 record-level).
* Versus ASySD's published figures: ahead on NeuroImaging, SRSR, Depression; **behind on Diabetes and Cardiac**. So it equals
  ASySD on the whole, not beats it everywhere.
* Caveats: ASySD was not re-run here; its paper may score with a different truth protocol, so differences of ~0.005 are not
  safe to call. Only five sets, all biomedical, all from one group. The weights are fitted on those same five sets before
  shipping, so the shipped model's own numbers on them are optimistic; the leave-one-set-out numbers above are the honest ones.
* The page's CSV importer reads pages/volume/issue/abstract columns when present. RIS/PubMed import is not wired yet, so
  the engine gains little on inputs that carry only title/author/year/DOI.

## What shipped (draft PR, opt-in)
`citation-dedup/index.html`: new "Matching engine" select, default **Rules** (unchanged behaviour, existing tests pass);
"Learned pairwise matcher" is experimental. `tests/b9_dedup_learned.test.cjs` (5 tests; the first fails on the old page).
Reproduce: `node benchmark/b9-round2/learned_dedup.cjs <csv dir> <train sets> <test set> lr 0.5`;
`ENGINE=learned node benchmark/b9-round2/page_record_level.cjs <csv dir> <Set>` runs the page code.

## Screening and risk of bias: not advanced
The 2024-26 methods found (dense sentence embeddings or fine-tuned encoders as features; LLM zero-shot RoB judgement; RoBBR-style
benchmarks) need an inference runtime. This container has no pip/npm access and no ONNX/torch, so none could be tested.
The repo's earlier MiniLM test (BENCHMARK_ASREVIEW.md) found embeddings + logistic did not beat the TF-IDF NB. Nothing
was changed for screen or rob; ASReview's SVM and RobotReviewer are not beaten. Next step needs pc2 with the packages installed.
