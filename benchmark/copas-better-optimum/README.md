# Copas: metasens parity by default, better stage-4 optimum opt-in

`shared/copas-core.js` keeps its exact `metasens::copas` behaviour by default. New option `better_optimum_stage4: true`
(not exposed on the page) keeps the best of four starts for the three-parameter fit on the line.

- Oracle and counts: `benchmark/beyond-r/copas-vs-metasens/` (PR #1281): metasens stops short of the likelihood optimum at
  17 of 171 line points (8 of 21 cases) at stage 4.
- Test: `copas/tests/copas-stage4-better-optimum.test.mjs` (fail-first: fails on main because the option does not exist).
  Option on: all 17 short points reach the oracle (benchmark: 16), never worse at any of the 171 points.
- R comparison: `compare-r.cjs` on `copas-fix-21-cases-with-R.json` (R 4.5.1, metasens 1.5-3), results in `compare-r-results.json`.
  Default: adjusted estimate, SE, CI limits and adjusted-point p within 1.7e-11 of metasens on 20 of 21 cases (sim07 p: 2.2e-5);
  line slope estimates within 3.6e-11 (hta_unit 1.5e-10, sim03 2.3e-9). Per-point residual-selection p (`pval_rsb`) differs
  from metasens at hackshaw1998, molloy2014, sim03, sim07 and others: this is the existing stage-5 second start, not this PR.
  Option on: adjusted estimate unchanged everywhere, but SE/CI of the adjusted estimate moves by 0.8%/1.6% (raudenbush1985)
  and slope estimates by up to 12% (sim07), so it is a deliberate departure from R.
- Not applied: the 4 R-parity tests the earlier patch broke stay green because the option is off by default.
