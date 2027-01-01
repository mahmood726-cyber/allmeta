# citation-dedup vs ASySD: results

Run 23 Dec 2026 under [PROTOCOL.md](PROTOCOL.md), which was committed before any model here was fitted or scored.
All figures are pair-level F1 against ASySD's own labels unless stated. "Held out" = the weights never saw the set being scored.

## Answer

**The goal, match or beat ASySD on every set, is not met by the page.**

- **Default engine (Rules), after a bug fix made here:** ahead of ASySD on SRSR and Depression, tie on NeuroImaging, **behind on
  Diabetes and Cardiac**. This is at year tolerance 0; the page form defaults to 1, which scored lower on all three sets below.
- **Opt-in learned matcher, held out, after the same fix:** ahead on SRSR and Depression, tie on Diabetes and
  NeuroImaging, **behind on Cardiac** (.9909 vs .9944).
- **A tuned matcher, held out:** ahead on Cardiac, SRSR and Depression, tie on Diabetes and NeuroImaging. It **failed the
  port rule fixed in advance**, so it is **not in the page**.

A tie means the 95% interval of the difference includes 0. It is not proof of equality: on Diabetes every version scores
below ASySD (.9929 vs .9967).

| Set | Rules engine (default) | Learned, held out (opt-in) | Tuned, held out (not in page) | ASySD 0.4.7 |
|---|---|---|---|---|
| Diabetes | .9764 lose | .9929 tie | .9929 tie | .9967 |
| NeuroImaging | .9865 tie | .9945 tie | .9931 tie | .9889 |
| Cardiac | .9850 lose | .9909 lose | .9973 win | .9944 |
| SRSR | .9927 win | .9932 win | .9958 win | .9868 |
| Depression | .9910 win | .9906 win | .9937 win | .9831 |

## What changed in the page

1. **PubMed DOI tags (bug fix, both engines).** PubMed exports write `10.1002/syn.20895 [doi]`. The page kept the tag, so the
   same DOI from two databases looked like two DOIs and the one-DOI-per-cluster rule refused the merge. In Depression 27,701 of
   29,330 DOI cells carry such a tag. The other four sets have none, so their results cannot change (`doi_audit.cjs`).
   Depression, before and after: Rules .9557 to .9910 (missed pairs 1,192 to 145); learned, held out, .9429 to .9906 (1,609 to 229).
2. **Memory (learned matcher only).** Same clusters, checked on Diabetes, NeuroImaging and Cardiac. The learned
   figures for SRSR and Depression, before and after the DOI fix, were scored with this change in place.

**The DOI fix was not pre-registered.** It was found because the page scored .9429 on Depression where the standalone script,
with the same features and training sets, scored .9909. The tag format is a PubMed convention, and no threshold or weight was
chosen from the result, but the defect was found on Depression, so that set's "after" figure is not blind to it.

**Correction to round 2.** Its Depression figure for the learned matcher (.9909 pair, .9884 record) came from the standalone
script. The page as merged in #1198 gave .9429 held out, and .9420 with its shipped weights.

## The tuned matcher and the port rule

For each test set, one of 36 configurations was chosen on the other four sets only.

| Test set | Chosen without seeing it | Current learned (script) | Tuned |
|---|---|--:|--:|
| Diabetes | 27 features, trees, conflict allowed at p >= .9, threshold .3 | .9929 | .9929 |
| NeuroImaging | 41 features, trees, same rule, .3 | .9945 | .9931 |
| Cardiac | 41 features, trees, same rule, .3 | .9908 | .9973 |
| SRSR | 27 features, trees, same rule, .3 | .9932 | .9958 |
| Depression | 27 features, logistic, no DOI rule, .3 | .9909 | .9937 |

The rule needed a higher score on at least 4 of 5 sets and no set more than .001 lower. Three sets rose, Diabetes was
identical and NeuroImaging fell by .0013. **Rule not met, not ported.** The NeuroImaging fall is within sampling error (95% CI
-.0066 to +.0033), and the choice differed between folds, so no single configuration has been validated as such. Shipping it
would be a decision to accept that trade, and would need the 36-cell choice repeated on all five sets.

## Full tables

| Set (records) | Method | TP | FP | FN | Precision | Recall | F1 (95% CI) | Record P / R / F1 |
|---|---|--:|--:|--:|--:|--:|---|---|
| Diabetes (1845) | page, Rules engine, year tolerance 0 | 2525 | 92 | 30 | .9648 | .9883 | .9764 (.9587 to .9922) | .9952 / .9960 / .9956 |
| Diabetes (1845) | page, Rules engine, form defaults (tolerance 1) | 2525 | 120 | 30 | .9546 | .9883 | .9712 (.9519 to .9872) | .9921 / .9960 / .9941 |
| Diabetes (1845) | page, learned, shipped weights (NOT held out) | 2535 | 16 | 20 | .9937 | .9922 | .9929 (.9829 to 1.0000) | .9992 / .9984 / .9988 |
| Diabetes (1845) | page, learned, held out | 2535 | 16 | 20 | .9937 | .9922 | .9929 (.9829 to 1.0000) | .9992 / .9984 / .9988 |
| Diabetes (1845) | tuned matcher, held out (not in the page) | 2535 | 16 | 20 | .9937 | .9922 | .9929 (.9829 to 1.0000) | .9992 / .9984 / .9988 |
| Diabetes (1845) | ASySD 0.4.7 | 2538 | 0 | 17 | 1.0000 | .9933 | .9967 (.9900 to 1.0000) | 1.0000 / .9984 / .9992 |
| NeuroImaging (3438) | page, Rules engine, year tolerance 0 | 1791 | 28 | 21 | .9846 | .9884 | .9865 (.9794 to .9923) | .9892 / .9900 / .9896 |
| NeuroImaging (3438) | page, Rules engine, form defaults (tolerance 1) | 1793 | 41 | 19 | .9776 | .9895 | .9835 (.9758 to .9905) | .9839 / .9908 / .9873 |
| NeuroImaging (3438) | page, learned, shipped weights (NOT held out) | 1801 | 9 | 11 | .9950 | .9939 | .9945 (.9902 to .9983) | .9977 / .9954 / .9965 |
| NeuroImaging (3438) | page, learned, held out | 1801 | 9 | 11 | .9950 | .9939 | .9945 (.9902 to .9983) | .9977 / .9954 / .9965 |
| NeuroImaging (3438) | tuned matcher, held out (not in the page) | 1809 | 22 | 3 | .9880 | .9983 | .9931 (.9876 to .9973) | .9939 / .9977 / .9958 |
| NeuroImaging (3438) | ASySD 0.4.7 | 1786 | 14 | 26 | .9922 | .9857 | .9889 (.9829 to .9942) | .9977 / .9861 / .9919 |
| Cardiac (8948) | page, Rules engine, year tolerance 0 | 3737 | 29 | 85 | .9923 | .9778 | .9850 (.9816 to .9881) | .9940 / .9782 / .9860 |
| Cardiac (8948) | page, Rules engine, form defaults (tolerance 1) | 3739 | 62 | 83 | .9837 | .9783 | .9810 (.9762 to .9852) | .9903 / .9788 / .9845 |
| Cardiac (8948) | page, learned, shipped weights (NOT held out) | 3770 | 5 | 52 | .9987 | .9864 | .9925 (.9901 to .9947) | .9989 / .9873 / .9930 |
| Cardiac (8948) | page, learned, held out | 3758 | 5 | 64 | .9987 | .9833 | .9909 (.9883 to .9932) | .9988 / .9839 / .9913 |
| Cardiac (8948) | tuned matcher, held out (not in the page) | 3810 | 9 | 12 | .9976 | .9969 | .9973 (.9953 to .9989) | .9989 / .9980 / .9984 |
| Cardiac (8948) | ASySD 0.4.7 | 3787 | 8 | 35 | .9979 | .9908 | .9944 (.9919 to .9965) | .9989 / .9924 / .9956 |
| SRSR (53001) | page, Rules engine, year tolerance 0 | 22531 | 164 | 169 | .9928 | .9926 | .9927 (.9914 to .9938) | .9945 / .9935 / .9940 |
| SRSR (53001) | page, learned, shipped weights (NOT held out) | 22578 | 59 | 122 | .9974 | .9946 | .9960 (.9950 to .9969) | .9980 / .9956 / .9968 |
| SRSR (53001) | page, learned, held out | 22439 | 46 | 261 | .9980 | .9885 | .9932 (.9920 to .9943) | .9985 / .9903 / .9944 |
| SRSR (53001) | tuned matcher, held out (not in the page) | 22616 | 109 | 84 | .9952 | .9963 | .9958 (.9946 to .9968) | .9972 / .9965 / .9968 |
| SRSR (53001) | ASySD 0.4.7 | 22214 | 107 | 486 | .9952 | .9786 | .9868 (.9852 to .9884) | .9976 / .9813 / .9894 |
| Depression (79880) | page, Rules engine, year tolerance 0 | 15057 | 127 | 145 | .9916 | .9905 | .9910 (.9892 to .9927) | .9929 / .9902 / .9916 |
| Depression (79880) | page, learned, shipped weights (NOT held out) | 15107 | 80 | 95 | .9947 | .9938 | .9942 (.9924 to .9958) | .9951 / .9953 / .9952 |
| Depression (79880) | page, learned, held out | 14973 | 56 | 229 | .9963 | .9849 | .9906 (.9884 to .9925) | .9969 / .9843 / .9906 |
| Depression (79880) | tuned matcher, held out (not in the page) | 15086 | 76 | 116 | .9950 | .9924 | .9937 (.9920 to .9952) | .9953 / .9923 / .9938 |
| Depression (79880) | ASySD 0.4.7 | 14802 | 108 | 400 | .9928 | .9737 | .9831 (.9796 to .9860) | .9939 / .9708 / .9822 |

| Set | Method | F1 minus ASySD, pair (95% CI) | Pair result | F1 minus ASySD, record (95% CI) | Record result |
|---|---|---|---|---|---|
| Diabetes | page, Rules engine, year tolerance 0 | -.0203 (-.0372 to -.0062) | lose | -.0036 (-.0065 to -.0008) | lose |
| Diabetes | page, Rules engine, form defaults (tolerance 1) | -.0255 (-.0437 to -.0103) | lose | -.0051 (-.0086 to -.0023) | lose |
| Diabetes | page, learned, shipped weights (NOT held out) | -.0037 (-.0119 to +.0004) | tie | -.0004 (-.0019 to +.0008) | tie |
| Diabetes | page, learned, held out | -.0037 (-.0119 to +.0004) | tie | -.0004 (-.0019 to +.0008) | tie |
| Diabetes | tuned matcher, held out (not in the page) | -.0037 (-.0119 to +.0004) | tie | -.0004 (-.0019 to +.0008) | tie |
| NeuroImaging | page, Rules engine, year tolerance 0 | -.0024 (-.0088 to +.0043) | tie | -.0023 (-.0073 to +.0027) | tie |
| NeuroImaging | page, Rules engine, form defaults (tolerance 1) | -.0054 (-.0132 to +.0022) | tie | -.0045 (-.0099 to +.0009) | tie |
| NeuroImaging | page, learned, shipped weights (NOT held out) | +.0056 (-.0003 to +.0121) | tie | +.0047 (+.0012 to +.0085) | win |
| NeuroImaging | page, learned, held out | +.0056 (-.0003 to +.0121) | tie | +.0047 (+.0012 to +.0085) | win |
| NeuroImaging | tuned matcher, held out (not in the page) | +.0042 (-.0012 to +.0097) | tie | +.0039 (+.0004 to +.0075) | win |
| Cardiac | page, Rules engine, year tolerance 0 | -.0094 (-.0129 to -.0058) | lose | -.0096 (-.0124 to -.0067) | lose |
| Cardiac | page, Rules engine, form defaults (tolerance 1) | -.0134 (-.0183 to -.0089) | lose | -.0111 (-.0143 to -.0080) | lose |
| Cardiac | page, learned, shipped weights (NOT held out) | -.0019 (-.0050 to +.0012) | tie | -.0026 (-.0049 to -.0003) | lose |
| Cardiac | page, learned, held out | -.0035 (-.0067 to -.0003) | lose | -.0043 (-.0068 to -.0018) | lose |
| Cardiac | tuned matcher, held out (not in the page) | +.0029 (+.0007 to +.0052) | win | +.0028 (+.0011 to +.0044) | win |
| SRSR | page, Rules engine, year tolerance 0 | +.0058 (+.0041 to +.0076) | win | +.0046 (+.0034 to +.0059) | win |
| SRSR | page, learned, shipped weights (NOT held out) | +.0092 (+.0075 to +.0109) | win | +.0074 (+.0063 to +.0085) | win |
| SRSR | page, learned, held out | +.0064 (+.0047 to +.0081) | win | +.0050 (+.0039 to +.0062) | win |
| SRSR | tuned matcher, held out (not in the page) | +.0089 (+.0075 to +.0104) | win | +.0074 (+.0063 to +.0086) | win |
| Depression | page, Rules engine, year tolerance 0 | +.0079 (+.0046 to +.0116) | win | +.0093 (+.0070 to +.0116) | win |
| Depression | page, learned, shipped weights (NOT held out) | +.0111 (+.0081 to +.0147) | win | +.0129 (+.0107 to +.0151) | win |
| Depression | page, learned, held out | +.0074 (+.0041 to +.0114) | win | +.0083 (+.0061 to +.0106) | win |
| Depression | tuned matcher, held out (not in the page) | +.0105 (+.0077 to +.0141) | win | +.0116 (+.0094 to +.0139) | win |

| Set | Tuned minus current learned, both held out: pair F1 (95% CI) | record F1 (95% CI) |
|---|---|---|
| Diabetes | +.0000 (+.0000 to +.0000) | +.0000 (+.0000 to +.0000) |
| NeuroImaging | -.0013 (-.0066 to +.0033) | -.0008 (-.0035 to +.0020) |
| Cardiac | +.0063 (+.0036 to +.0092) | +.0071 (+.0049 to +.0094) |
| SRSR | +.0025 (+.0013 to +.0038) | +.0024 (+.0016 to +.0032) |
| Depression | +.0031 (+.0020 to +.0044) | +.0033 (+.0024 to +.0042) |

At the form's default year tolerance of 1 the Rules engine makes more false merges than at 0 (Diabetes 120 vs 92, NeuroImaging 41
vs 28, Cardiac 62 vs 29) for at most 2 more true pairs per set. The default was not changed here.

Shipped weights were fitted on all five sets, so those rows are optimistic and are not used for any claim.

## ASySD as run vs its paper (record-level F1)

| Set | Paper | As run (0.4.7) |
|---|--:|--:|
| Diabetes | .999 | .9992 |
| NeuroImaging | .991 | .9919 |
| Cardiac | .996 | .9956 |
| SRSR | .989 | .9894 |
| Depression | .972 | .9822 |

Four agree to within .001. Depression is .010 higher than published; the cause was not investigated (package version and the
exact scoring rule both may differ). ASySD was **run in PR #1401, not again here**. Its stored groups were rescored here on the
same records and gave the same counts as that PR. Pairs that ASySD only flags for manual review are not counted as merged.

## Methods in brief

- **Data:** OSF 2b8uq, `duplicates_labelled/`; 5 of 5 sets, 147,112 records, none excluded; sha256 in `download_osf.py`. Diabetes
  is decoded as windows-1252, the rest as UTF-8.
- **Pair level:** every pair of records placed together. **Record level:** correct removals = sum over predicted clusters of
  (size - distinct truth groups inside). Round 2 judged removals against the kept copy, so its record figures differ a little.
- **Intervals and paired comparison:** 2,000 bootstrap draws over connected components of truth, method and ASySD groups, seed
  20261223. No correction for multiple comparisons.
- **Rules engine:** threshold .85. Earlier benchmarks used year tolerance 0; the page's form defaults to 1, shown separately.
  Rules groups for SRSR were reused from PR #1401 (same page file) after its groups matched this folder's own run on
  Diabetes, NeuroImaging and Cardiac exactly.
- **Versions:** Node v24.15.0; R 4.6.0 and ASySD 0.4.7 (commit 7b240f14) for the stored run; Windows 11.

## Commands

    python download_osf.py raw
    node build_set.cjs raw work <Set>                     # each set
    node fit_current.cjs work                             # weights without each test set
    node nested_loso.cjs work                             # tuned matcher, 35 min on a loaded 4-core PC
    node run_page.cjs raw work ../../citation-dedup/index.html <Set> rules rules
    node run_page.cjs raw work ../../citation-dedup/index.html <Set> rulesUI rulesUI
    node run_page.cjs raw work ../../citation-dedup/index.html <Set> learned learnedLoso work/weights_loso_<Set>.json
    node run_page.cjs raw work ../../citation-dedup/index.html <Set> learned learnedShipped
    node rescore.cjs raw <#1401 validate/asysd/full> work scores.json rules,rulesUI,learnedShipped,learnedLoso,nested
    node tables.cjs scores.json

Stored outputs: `out/nested_loso.json`, `out/scores_before_doi_fix.json`, `out/scores.json`.

## Reporting items

From the 2025 joint position statement of Cochrane, Campbell, JBI and CEE (PMC12594113) and PRISMA-trAIce (PMC12694947). The
latter is a proposal by its authors, not a consensus guideline. Both were read as page summaries, not line by line.

| Item | Source | Here |
|---|---|---|
| Tool, version, access | both | Ahmadmeta citation-dedup, this branch; open source, runs in the browser |
| Purpose and stage | both | proposing duplicate records before screening |
| Method and settings | PRISMA-trAIce M7 | Rules: title trigram Jaccard .85, DOI, year. Learned: logistic model, 27 features, link at p >= .5, one DOI per cluster |
| Training data | PRISMA-trAIce M4 | the five ASySD sets; held-out weights leave the test set out |
| Reference standard | PRISMA-trAIce M9 | ASySD's published labels; not re-checked here |
| Performance | PRISMA-trAIce M9, R2 | recall (sensitivity), precision, F1, counts and intervals above. Specificity is not given: true non-pairs number in the billions, so it is close to 1 for any method |
| Public validation with full reporting | position statement | this folder: protocol, scripts, counts, failures |
| Human oversight | both | the page lists every cluster with the record it keeps; a person should check merges before records are dropped. **No human check was part of this benchmark** |
| Data handling | PRISMA-trAIce M10 | records stay in the browser |
| Interests | position statement | written by the tool's developers, not independent |
| Limitations | both | below |

## Not run, not reproduced

- ASySD was not rerun on this branch (stored run used, see above).
- The Rules engine at the form defaults (year tolerance 1) was scored on the three smaller sets only, not on SRSR or Depression.
- The browser specs: see the pull request for what ran.

## Limitations

- Five sets, all biomedical, all labelled by ASySD's own authors. Earlier rounds had already scored these sets, so no set is
  fresh to the project, even though none was used to tune the score reported for it.
- The intervals treat each set as a sample of its own duplicate groups. They say nothing about other topics or databases.
- The learned matcher needs pages, volume, issue and abstract to do well. The page reads them from CSV only.
- The learned matcher ignores the page's threshold, year tolerance and surname settings, which is one reason it is still opt-in.
