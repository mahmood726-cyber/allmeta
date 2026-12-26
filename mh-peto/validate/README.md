# MH/Peto validation

Tier 1 reruns the page parser/render path using the current textarea and selected OR/RR/RD, then fits the same data in same-origin webR 0.5.5 / SHA-256-pinned metafor 4.8-0. Paper version 5.2-1 is displayed. MH uses add=c(.5,0), to=c("only0","none"), drop00=c(FALSE,FALSE), correct=FALSE; Peto OR uses add=0, to="none", drop00=TRUE. Estimate, confidence limits, z, p and recovered beta/SE are compared at relative 1e-9 (p absolute). No heterogeneity/test quantities absent from the page are invented.

Tier 2 repeats bench/compare.py's complete primary contract: 68,461 checks. Current page values are recomputed for pooled/per-study quantities, rounded tables, fragility FI/FQ/DL baseline, L'Abbe and single-row refusal/clear behavior. R references and independent greedy oracle records are replayed from the supplied final codex11 run; R itself and its ancillary oracle self-checks are not rerun in Tier 2. No saved app output substitutes for current computations.

Corpus JSON uses UTF-8 without BOM and LF bytes, pinned in MANIFEST.json and adapter.js. The repository rule **/validate/corpus/*.json text eol=lf preserves those git-stored bytes. Missing or altered bytes refuse validation. Relative difference is abs(App-R)/max(1,abs(R)); p absolute; rounded UI uses 0.0005000001, z 0.0050000001. Null matches null only.

Replay suppresses URL writes throughout, disables input controls, and restores pending inputs, prior rendered panels, exported result, L'Abbe global, writer function and controls in finally. History is never repaired afterward because no history entry may be written. HTTP preparation caches verified records for offline replay; file URLs support selection of all three corpus files. Tests audit same-origin requests, full replay, unchanged location/history, complete restoration, modified-byte refusal, built-in live OR/RR/RD and edited input.

| Item | Static / dynamic | Evidence |
|---|---|---|
| Corpus / R oracle | Static recorded source | MANIFEST SHA-256 |
| Tolerances / expected count | Static contract | historical compare.py |
| App values / differences / verdicts | Dynamic | current page code |
| Live R values / versions | Dynamic | actual local webR session |

Final-page tail regression guard: in addition to the unchanged 68,461 primary checks, every pooled R p-value below 1e-12 is checked with abs(App-R)/abs(R) <= 1e-9. If R underflows to zero, only an app zero matches. Supplemental checks are reported separately; the original primary denominator is unchanged. The final page uses direct normal upper-tail probabilities. Browser Tier 2, bench/compare.py and validate.R enforce this guard. outputs/tail_checks.json and outputs/validate_R_tails.csv record Python and recomputed-R evidence.

## Per-study risk difference intervals (24 Dec 2026)

The archived paper reference (`corpus/reference.json`, bytes and SHA-256 unchanged) holds, for each table, the risk difference with the plain binomial SE of the counts as entered. For a table with no events (or only events) in both groups that SE is 0, and for a table with one zero cell it is smaller than the SE meta and metafor report. The page now keeps the risk difference of the counts as entered and takes its SE and interval from the counts with 0.5 added to every cell of a table that has a zero, as `meta::metabin(sm = "RD")` and `metafor::escalc("RD", add = 1/2, to = "only0")` do. Tables without a zero cell, every OR and RR row, and every pooled line are unchanged.

`rd-study-interval-reference.js` holds the meta 8.3-0 record (SE equal to metafor 4.8-0 to 1e-14) for each of the 415 corpus tables with a zero cell, in 105 of the 336 configurations; `rd-study-interval-reference.R` makes it. When the page declares this convention (`__mhValidation.rdStudyInterval`), the replay takes est/lo/hi/se for those tables from that file. The adapter refuses if the file is missing, lacks a zero-cell table, names a table without a zero cell, or disagrees with the archived estimate.

What moved against the archived reference, all for the risk difference only:

| Check | Count | Change |
|---|---|---|
| `RD.study_se` | 262 | reference SE replaced (ratio new/old up to 3.02) |
| `RD.display_study_lo` / `hi` | 828 of 830 | rounded limit differs at 3 decimals |
| `RD.study_count` | 60 configurations | the 153 tables with archived SE 0 are now handed to other pages |
| `RD.study_beta`, `RD.study_se` for those 153 tables | 306 | new checks, reported as ZERO-CELL RD outside the primary denominator |

The primary denominator stays 68,461. Of these, 1,150 checks (262 + 828 + 60) now compare with the meta/metafor record instead of the archived run. No pooled estimate, interval, z, p, fragility or L'Abbe value moved.
