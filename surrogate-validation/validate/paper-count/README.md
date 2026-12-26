# surrogate-validation: rebuilt agreement count against R

Why: a paper quotes "4,412 of 4,423". Its harness was not found, so that number is NOT reproduced here (see PREREG.md).
This is a new, pre-registered rebuild; the count it supports is **3517 of 3517** checks for `shared/surrogate-v1.js` on
113 seeded configurations, and **3502 of 3517** for the engine before the degenerate-input fix (a2d8eef^), so the harness can fail.
Limits: engine API only (not the page's text area); reference is metafor 5.0.1 + base R (the `Surrogate` package was not installed,
so Surrogate::TrialLevelMA was not used). `sh run.sh` regenerates everything; `node --test ../../tests/paper-count.test.cjs` asserts the counts.
