# Exact vs greedy fragility index (beyond-R candidate B1.1)

R's `fragility::frag.ma` (and this page's validated greedy search) adds one change at a time and stops at the first flip. Its count is an upper bound on the true minimum number of single-patient event-status changes. `fragility/exact-fi.js` searches every allocation of m changes over the study-arm cells, in the same direction the greedy search uses, for m = 1 .. greedyFI-1. If nothing flips, greedy was already minimal; otherwise the first m that flips is the exact minimum. If the evaluation budget runs out it reports "not proven" and never a minimum.

Run: `node benchmark/beyond-r/fragility-exact/run.cjs 150 300000` (about 4 min). Data: 15 artificial fixtures from `fragility/tests/fixtures/B3.json` plus 150 simulated meta-analyses (k = 3-8, OR 0.45-0.8, seeded generator). No clinical data. Not yet run against real published meta-analyses.

Result (results.json):
- 165 datasets, 112 significant at start (FI defined).
- Search finished (proven) for 77; 35 hit the 300,000-evaluation budget and are reported as unproven, not counted.
- Of the 77 proven, greedy overstated fragility in 23 (29.9%); mean FI 6.65 greedy vs 5.64 exact; median overstatement 3 events, maximum 12.

Limits: unproven cases are the larger-FI ones, so the 29.9% is not an unbiased estimate for all datasets; simulated data; R's frag.ma was not run here (the page's greedy search is the one already checked against it on 82,844 of 82,893 cases).
