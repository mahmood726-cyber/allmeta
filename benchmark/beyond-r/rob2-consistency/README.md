# RoB 2 consistency checker: what was tested

`shared/rob2-check.js` derives each RoB 2 domain judgement (effect of assignment) from the signalling answers, reports the questions the algorithm read (the path), and flags a reviewer's own judgement that contradicts it, or an overall judgement the domains cannot support.

## Exhaustive check (`hub/shared/tests/unit/rob2-check.test.mjs`)
All 82,125 combinations of answers (Y, PY, PN, N, NI) over the questions of D1 (125), D2 (78,125), D3 (625), D4 (3,125), D5 (125): the implemented algorithm equals an independently written set of first-match decision tables. The overall rule is checked over all 1,024 combinations of five verdicts (low, some, high, not judged): High if any domain is High, even when another is not judged; otherwise not judged until every domain has a judgement. `hub/shared/tests/rob2-consistency.spec.mjs` checks that the page's own algorithm equals the module on the same 82,125 combinations (so the two copies cannot drift).

## Planted inconsistencies (`simulate.cjs`, seed 20261223, 20,000 random complete assessments per scenario)
| | uniform answers | no-NI answers |
|---|---|---|
| consistent assessments flagged (error or warning) | 0 / 20,000 | 0 / 20,000 |
| one wrong domain judgement flagged | 20,000 / 20,000 | 20,000 / 20,000 |
| overall one level too low flagged | 19,998 / 19,998 | 19,993 / 19,993 |
| one mis-entered answer changes the domain verdict (so it can be caught) | 23.7% | 22.1% |

Read this honestly: detection of the first three is 100% / 0% false alarms by construction, because the checker applies the same algorithm that defines "consistent". It is a consistency check, not evidence that the algorithm is right. The last row is the useful number: a single mis-clicked answer is only noticed when it changes the verdict (about 1 in 4 to 5; by domain D1 about 35%, D5 28%, D2-D4 14-19%), so about three quarters of single-answer slips cannot be caught from the judgement alone.

## Not verified
- The official Cochrane decision figures (Figures 1-6 of the RoB 2 guidance) and the Cochrane Excel tool could not be fetched here (only images / blocked hosts). Both the page and the independent tables encode the page's reading of the guidance tables. The overall rule is the deterministic part only. A check against the official figures is still needed; where they differ, the page and this checker share the fault.
- No published real RoB 2 assessments were available, so the error-catching numbers are on simulated answers only, with answers drawn uniformly, not as real reviewers answer.
- robvis and RevMan: robvis plots judgements entered as data and does not see signalling answers; I did not test either tool, so "they do not check" is from their documented behaviour, not a test.
