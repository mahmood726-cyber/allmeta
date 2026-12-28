# Screen draft #237 port

Current main differs from the draft base. This port keeps main's duplicate review, database import aliases, PubMed author parsing, SVM ranker and stopping panel.

S01, S02 and S15 now describe an uncalibrated RCT model score, disclose the negative classes and language limitations, and label the held-out sample as n=799. Classifier weights, inference and stored scores are unchanged.

S03 reports the folds actually completed and the number of held-out predictions, with a small-sample caveat. It does not change fitting, prediction or AUC calculation.

S04 refuses CSV without a recognised title column instead of importing the header as a record. S16's semicolon support already exists in main's shared citation importer and is retained.

S05 uses the same Unicode word boundaries for keyword scoring and safe highlighting. Scripts written without spaces retain substring matching. Keyword scores can change when false substring matches disappear; there is no stemming or plural expansion.

S06 retains main's newer explicit, reversible duplicate decisions, warnings, bulk review and exports. The superseded draft duplicate implementation and its API-specific tests were not copied over. S09 preserves non-Latin letters and compatibility characters in title matching.

S07 exports counts and agreement for the displayed stage and labels their scope. S08 prevents blind combined-project JSON and bundle exports, while reviewer-only exports remain available. S14 adds the loaded build identity to project, bundle, reviewer, CSV, RIS, AI and PRISMA exports, persistence and the unreadable-backup receipt. This identity describes the loaded build metadata, not a new build of these uncommitted edits.

S10's working Toast integration already exists on main and is retained. S17 leaves native control activation and handled events alone while keeping letter shortcuts on focused buttons. S18 focuses the successor heading, preserves it on rerender, and uses a focusable empty-view fallback instead of a live region containing the entire card.

For S11 and S12, the sorting decision takes precedence over the draft: main's R-validated kappa calculation is unchanged, including maybe as a separate category. The page and export disclose that policy, and the page warns for n<30. The draft's alternative denominator and asymptotic confidence interval are not ported.

S13 remains a known issue: the PRISMA payload sets studies equal to included reports. Screen does not link multiple reports of one study. Users must reconcile the study count before publication; no study-count fix is claimed.

The adapted persona Node tests use synthetic records. The accompanying R script checks recorded page outputs and the repository's kappa reference fixtures. Browser checks could not run because the sandbox denied Chromium process creation with spawn EPERM. No browser or assistive-technology verification is claimed.
