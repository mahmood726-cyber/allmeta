# B9 — "When can I stop screening?" (quantile stopping rule) — results

Date: 2026-12-23. Code: `shared/stop-screening.js`; simulation: `validation/b9-stop-screening/simulate.cjs`
(`node validation/b9-stop-screening/simulate.cjs 1000 20261223` reproduces the table below); tests:
`tests/b9_stop_screening.test.cjs`, `screen/tests/stop_screening.test.cjs`.

## Formulation actually implemented
N records screened in ranked order; n screened; r relevant found; target recall T (0.95); K = unknown total relevant.
H0: recall < T, i.e. K >= Kmin = floor(r/T)+1. Window = last w screened (default 50), rW relevant in it, rB = r - rW.
Urn = window + unscreened, M = N-(n-w), holding >= Kurn = Kmin - rB relevant under H0. Treat the window as a random draw:
**p = P(Hypergeometric(M, Kurn, w) <= rW)**; stop when p < alpha (0.05). Reported "confidence" = 1 - p (a test confidence, not a posterior probability).
The "m irrelevant in a row" heuristic is reported alongside. The rule is advisory only in the page (never auto-applies).

## Not verified (no network when written)
- That this matches Callaghan & Müller-Hansen 2020 (Syst Rev 9:273) / the `buscarR` implementation in every detail (e.g. their choice of window, bias parameter, and look schedule). Only the formulation above is claimed. The page already carries an older, unexposed port (`mlBuscarP`, minimum p over all windows); this PR does not touch it.
- What ASReview, Covidence or Rayyan currently offer for stopping. I make **no** comparison claim against them. (The plan's rule-D comparison against a named product is therefore NOT met by this PR; it is a capability plus a validity/efficiency study.)

## Proof 1 — exactness
Hypergeometric CDF equals brute-force subset enumeration for every urn M<=14, all K, k, q (>5,000 cases, tolerance 1e-12); the stop-test p equals enumeration for a worked case; large-urn value matches an independent product formula. Fail-first: the test file failed before the module existed (module not found).

## Proof 2 — seeded simulation (N=2000, 1000 reps per scenario, 16 scenarios, seed 20261223)
Binormal ranker (AUC 0.5/0.7/0.85/0.95), prevalence 1/3/10/25%. Screening in score order; the rule is checked every 10 records from 100 on (a *repeated-look* use, the realistic one); "stop" = first look that passes; if none passes everything is screened (recall 1). Failure = stopped with true recall < 95%.

```
N=2000 reps/scenario=1000 seed=20261223
prev  AUC | rule fail (stops/reps) saved | W100 fail | heur50 fail saved | heur100 fail saved
0.01 0.5 | 0.0% (1000) 0.3% | 0.0% | 100.0% (1000) 92.0% | 100.0% 86.7% | 98.1% 65.6% | 579/1000
0.01 0.7 | 0.0% (1000) 0.5% | 0.0% | 100.0% (1000) 93.5% | 99.8% 83.5% | 90.7% 57.3% | 921/1000
0.01 0.85 | 0.0% (1000) 0.5% | 0.0% | 100.0% (1000) 91.8% | 96.1% 81.9% | 71.7% 63.7% | 993/1000
0.01 0.95 | 0.0% (1000) 0.5% | 0.0% | 91.0% (1000) 92.0% | 66.5% 85.3% | 30.1% 74.1% | 1000/1000
0.03 0.5 | 0.2% (1000) 1.0% | 0.6% | 100.0% (1000) 92.5% | 98.5% 68.8% | 95.8% 44.5% | 997/1000
0.03 0.7 | 0.0% (1000) 1.8% | 0.0% | 100.0% (1000) 83.2% | 97.5% 54.8% | 40.9% 18.8% | 1000/1000
0.03 0.85 | 0.0% (1000) 2.0% | 0.0% | 100.0% (1000) 81.3% | 89.5% 63.7% | 35.3% 38.8% | 1000/1000
0.03 0.95 | 0.0% (1000) 2.0% | 0.0% | 88.5% (1000) 85.0% | 50.5% 75.4% | 11.3% 60.7% | 1000/1000
0.1 0.5 | 2.4% (1000) 2.3% | 1.3% | 95.9% (657) 56.7% | 100.0% 48.4% |   -   NaN% | 1000/1000
0.1 0.7 | 0.0% (1000) 5.6% | 0.7% | 91.3% (998) 38.0% | 20.3% 10.3% | 8.3% 4.9% | 1000/1000
0.1 0.85 | 0.0% (1000) 7.6% | 0.0% | 92.2% (1000) 54.8% | 20.8% 30.4% | 0.3% 11.3% | 1000/1000
0.1 0.95 | 0.0% (1000) 8.0% | 0.0% | 50.8% (1000) 68.9% | 5.3% 55.6% | 0.1% 38.0% | 1000/1000
0.25 0.5 | 3.3% (1000) 3.0% | 1.5% |   -   (0) NaN% |   -   NaN% |   -   NaN% | 1000/1000
0.25 0.7 | 1.2% (1000) 7.6% | 0.3% | 7.5% (361) 5.3% | 0.0% 0.9% |   -   NaN% | 1000/1000
0.25 0.85 | 0.0% (1000) 15.9% | 0.0% | 11.8% (1000) 23.1% | 0.0% 7.8% | 0.0% 2.4% | 1000/1000
0.25 0.95 | 0.0% (1000) 21.0% | 0.0% | 2.3% (1000) 45.6% | 0.0% 32.1% | 0.0% 16.6% | 1000/1000
POOLED rule {"stops":16000,"early":15490,"failures":71,"failureRate":0.0044375,"upper95":0.0053896041082386725,"meanSavedPct":4.9734687500001105,"meanRecall":0.9926506458333421}
POOLED ruleW100 {"stops":16000,"early":15910,"failures":44,"failureRate":0.00275,"upper95":0.0035201878863157206,"meanSavedPct":7.125218749999979,"meanRecall":0.9908760208333535}
POOLED heur50 {"stops":14016,"early":14011,"failures":10934,"failureRate":0.7801084474885844,"upper95":0.7858086049917968,"meanSavedPct":69.96617793949824,"meanRecall":0.630413432267875}
POOLED heur200 {"stops":9655,"early":9651,"failures":3740,"failureRate":0.3873640600725013,"upper95":0.3955495402230927,"meanSavedPct":45.57047125841527,"meanRecall":0.8565170032797799}
POOLED heur100 {"stops":12277,"early":12272,"failures":7323,"failureRate":0.5964812250549809,"upper95":0.6037424185517352,"meanSavedPct":59.30724932801187,"meanRecall":0.738616817354915}
```

Reading (columns: failure rate among stops, mean % of records saved):
- **Quantile rule (w=50): 71/16000 = 0.44% failures pooled; worst scenario 3.3% (prevalence 25%, AUC 0.5)** — all scenarios <= alpha = 5%. Window 100: 44/16000 = 0.28%.
- **Honest negative: the rule is very conservative and saves little.** Mean records saved 5.0% pooled (7.1% with w=100); 0.3–0.5% at 1% prevalence (6–10 of 2000 records) and 2% at 3% prevalence. It saves materially only with a good ranker and higher prevalence (e.g. 21% at 25% prevalence, AUC 0.95; 8% at 10%). At low prevalence it almost never lets you stop early.
- The guarantee is empirical on this simulator (binormal ranker, relevant scattered independently of position within score); it is not a proof for repeated looks, and real rankers (classifier drift, clustered relevant records, active-learning order) can behave differently. Not tested here: real screening datasets.
- **The simple heuristic is unsafe as a recall guarantee:** stop after 50 irrelevant in a row failed in 78.0% of stops (mean recall 63%), 100 in a row 59.6%, 200 in a row 38.7% (14,016 / 12,277 / 9,655 stops). It saves far more (70% / 59% / 46%) — because it stops while recall is still low. Only with a good ranker at higher prevalence is it safe (e.g. prevalence 25%, AUC 0.85–0.95: 0–2% failures at m=100–200).
- Caveat on the heuristic comparison: m was fixed in records (50/100/200), not scaled to N or prevalence; a larger-m or prevalence-aware variant could do better. That was not tuned or tested.

## Proof 3 — page
`screen/index.html` gains a panel "When can I stop screening?" (target, confidence, last-batch size, heuristic m; button; `role=status` output) using `shared/stop-screening.js`. Uses the active reviewer's decision order in the current stage; warns if the list is not sorted by ML rank. `screen/tests/stop_screening.test.cjs` (Playwright smoke): panel and labels present, rule says stop for 100 hits then 400 misses (N=520, w=100) and keep screening for a 1-in-3 yield, input validation, no horizontal overflow at 390px. Existing `screen/tests/workflow.test.cjs` and `test_structure.py`/`test_regressions.py` pass.

## Suggested paper wording
"We implemented a hypergeometric quantile stopping rule for ranked screening (after Callaghan & Müller-Hansen 2020; formulation in the supplement). In a seeded simulation (N=2000; prevalence 1–25%; ranker AUC 0.5–0.95; 16,000 reviews) the rule stopped with true recall below 95% in 0.44% of cases (worst scenario 3.3%), but saved only 5% of records on average, and almost none at prevalence of 3% or less. A common heuristic of stopping after 50, 100 or 200 consecutive irrelevant records fell below 95% recall in 78%, 60% and 39% of stops. We did not compare against the stopping features of ASReview, Covidence or Rayyan, whose current behaviour we could not verify, and we did not test on real screening data."

## pc2 comparison (23 Dec 2026, Windows pc2, R 4.6.0, node 24)

**Verdict: claim HOLDS for the reproduction and for the rule as formulated. It remains unverified against the real buscarR (not run).**

1. `node validation/b9-stop-screening/simulate.cjs 1000 20261223` re-run (2 min 42 s). Output is byte-identical to the table in this file (all 16 scenario rows and the 5 POOLED lines; diffed): rule 71/16000 = 0.44% failures, mean saved 4.97%, W100 44/16000 = 0.28% saved 7.13%, heur50 78.0%, heur100 59.6%, heur200 38.7%.
2. Independent R cross-check, 20 cases (`pc2_stop_check.R`, `pc2_stop_compare.cjs`). **This is my own R reimplementation of the formulation in the header comment of `shared/stop-screening.js`, not buscarR and not the Callaghan and Mueller-Hansen code.** Formula used: at each look n = 100, 110, ... with r relevant so far, w = min(n, window), rW = relevant in the last w, Kmin = floor(r/T) + 1, Kurn = Kmin - (r - rW), M = N - (n - w); skip if r < 1, Kurn <= rW or Kurn > M; p = `phyper(rW, Kurn, M - Kurn, w)` (base R); stop at the first look with p < 1 - confidence. 20 seeded cases (seed 20261223): N in {500, 1000, 2000, 3000}, 2 to 30% prevalence, binormal ranker shift 0.5 to 3, target in {0.90, 0.95, 0.99}, confidence {0.90, 0.95}, window {25, 50, 100}.
   * **Same stop point in 20/20 cases** (820, 1970, 980, 950, 2910, 500, 1650, 2590, 990, 990, 430, 450, 1750, 1930, 960, 2890, 960, 450, 1940, 1970); max |p_R - p_page| = 1.1e-13. Case 6 stops at n = N (no early stop) in both.
   * Because the R code follows the same written formulation, this checks the implementation (log-factorial hypergeometric CDF, look schedule, edge guards), not whether the formulation matches the published method.
3. Not run: the real buscarR package (GitHub-only; I did not run downloaded GitHub code, because the go-ahead reached me only as a relayed message, not from the user directly), and the ASReview datasets (not available offline; nothing was fabricated).

## pc2 comparison with the real buscarR (23 Dec 2026)

Code: `buscar.R` from github.com/mcallaghan/buscarR (main, downloaded as a tarball and sourced unchanged; read first, no network or system calls). Script: `pc2_buscar_check.R` (a shim around `phyper()` records the whole p vector that `calculate_h0()` computes, because the function returns only its minimum). Same 20 seeded cases as `pc2_stop_check.R`, evaluated at the page's stop point.

- Mapping: the page's p for window w is element w of buscarR's vector (same urn: `k_h0` = floor(r/T) - rB + 1 equals the page's Kurn; red balls = M - Kurn; `phyper(rW, Kurn, M - Kurn, w)`).
- Result: 19 of 20 cases compared, max |p page - p buscarR(window w)| = 5.6e-17. The 20th case stops at n = N, where buscarR refuses (it needs unseen records), so it is not comparable.
- Difference in rule, not in arithmetic: buscarR's `calculate_h0` returns the minimum p over every trailing window 1..n. At the page's stop points that minimum is far smaller (2.4e-10 to 3.7e-2; it would have stopped in 19 of 19), and it picks the window after seeing the data. The page fixes the window in advance, so it stops later but keeps the looks pre-planned; its false-stop rate (RESULTS above) is measured for that fixed-window rule, not for buscarR's minimum.
- Verdict: the p-value of the page equals buscarR's at the same window. The claim "same as buscarR" holds only for a fixed window; it does not hold for buscarR's default minimum over windows. ASReview datasets were not available offline, so the real-data failure rate is still not measured.
