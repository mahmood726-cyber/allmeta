# citation-dedup vs ASySD: protocol, written before any round-3 run

Written 23 Dec 2026, before any model in this folder was fitted or scored.

**What was already known.** Rounds 1 and 2 (`benchmark/b9-attempt-2026-12`, `benchmark/b9-round2`) and PR #1401 had scored the
shipped rules, the opt-in learned matcher (leave-one-set-out) and ASySD 0.4.7 on these same five sets, and those scores were
read first. So no set is untouched by the project. The discipline below stops this round from tuning on a set it reports; it
cannot undo earlier exposure.

**Data.** ASySD's five labelled sets (OSF 2b8uq, `duplicates_labelled/`): Diabetes, NeuroImaging, Cardiac, SRSR, Depression.
Truth = shared `duplicateid`. `duplicateid`, `label` and `recordid` are never given to a matcher.

**Split.** Leave one set out, all five folds, fixed list. For test set S:
1. choose one configuration from the fixed grid using only the other four sets, by an inner leave-one-set-out over those
   four, maximising the mean of the four pair F1 values (ties: first in grid order);
2. refit that configuration on all four and score S once.

**Grid (fixed).** features {27 = the features already in the page; 41 = those plus 14 below} x model {logistic, boosted trees}
x DOI-conflict rule {one DOI per cluster; conflict allowed when p >= 0.9; no rule} x link threshold {0.3, 0.5, 0.7}. 36 cells.
Extra features were chosen from general knowledge of export differences, not from looking at errors: title containment,
numbers in the titles differ, erratum/comment/reply wording in one title only, elided page ranges expanded, last page
conflict, first page conflict, ISSN/ISBN equal, ISSN/ISBN conflict, first-author initial-stripped match, author count ratio,
journal acronym match, abstract conflict, count of agreeing bibliographic fields, count of conflicting ones.
No error listing is inspected before the outer results are written to disk.

**Seed.** 20261223 (bootstrap only; both model fits are deterministic).

**Metrics.** Primary: pair-level precision, recall, F1 (as PR #1401). Secondary: record level, defined on the partition alone so
that it does not depend on which copy is kept: correct removals = sum over predicted clusters of (size - distinct truth
groups inside it); removed = sum of (size - 1); duplicates = sum over truth groups of (size - 1).

**Comparator.** ASySD 0.4.7 groups stored by PR #1401 (same records, full fields). Its counts are recomputed here.

**Paired comparison.** Bootstrap (2,000 draws) of the F1 difference, resampling connected components of the union of truth,
page and ASySD groups. Win/lose = 95% interval excludes 0; otherwise tie. Point estimates are always shown.

**Port rule.** The chosen approach goes into the page only if, held out, its pair F1 is higher than the present learned matcher's
on at least 4 of 5 sets, no set is more than .001 lower, and the mean is higher.
