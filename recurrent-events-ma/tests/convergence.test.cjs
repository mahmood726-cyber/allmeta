// Ordinary inputs on which a search failed to converge, so the page reported "Not estimated".
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../../shared/recurrent-events-ma.js");

// 30 small trials [eT, tT, eC, tC]: the quadrature mode search crept along one end of its bracket at tau = 5.5 and the
// whole one-stage analysis was refused. R 4.6.0, lme4 glmer(cbind(eT, eC) ~ 1 + (1 | s), offset = log(tT / tC),
// binomial, nAGQ = 25): -0.6875203, SE 0.2627259, tau2 0.
test("one-stage model is fitted for 30 small trials (glmer -0.68752, SE 0.26273, tau2 0)", () => {
  const rows = [[4,42.74,4,13.8],[1,19.35,3,35.64],[2,21.87,0,3.34],[2,49.74,2,32.83],[0,5.6,1,40.07],[0,33.38,0,39.44],[0,14.18,1,7.19],[0,18.26,0,26.84],[0,19.61,0,24.23],[0,15.49,1,15.3],[1,21.5,2,31.22],[0,16.41,1,15.02],[2,41.61,1,16.74],[0,9.77,3,28.96],[2,16.08,0,42.89],[1,29.23,0,17.34],[2,22.35,0,5.56],[1,25.11,0,7.79],[1,13.3,6,29.61],[3,50.84,1,26.35],[1,30.88,1,14.13],[0,4.51,0,15.1],[1,31.97,3,21.11],[0,58.06,1,15.7],[0,17.66,7,49.99],[0,3.19,1,20.09],[3,36.8,4,34.43],[0,4.96,2,28.15],[0,18.41,1,18.13],[0,17.98,1,14.62]]
    .map(([eT, tT, eC, tC], i) => ({ label: "S" + i, eT, tT, eC, tC }));
  const f = E.fitCMEL(rows);
  assert.ok(f.ok, f.error);
  assert.ok(Math.abs(f.mu + 0.6875203) < 1e-4, String(f.mu));
  assert.ok(Math.abs(f.se - 0.2627259) < 1e-4, String(f.se));
  assert.ok(f.tau2 < 1e-6, String(f.tau2));
});

// [yi, vi]: Fisher scoring cycles (metafor's default algorithm stops with "did not converge" too). The reference is the
// maximum of the restricted likelihood, which an independent R grid + optimize() locates.
const REML = [
  { yv: [[-0.2278105682,0.00530597309],[-0.2653707727,0.007141802132],[-0.3114531682,0.004848058646],[-0.2485247345,0.009264836332],[-0.2816770563,0.002114904176],[-0.2224050849,0.005287806903],[-0.2661448433,0.002164438855],[-0.299720315,0.005489630698],[-0.6264792157,0.02721335269],[-0.1724241631,0.02807971014],[-0.3641072498,0.009801995757],[-0.3656573782,0.004633484936],[-0.1350692635,0.007018380211],[-0.4747108994,0.03192432752],[-0.2474870897,0.01008797654],[-0.3993580825,0.0193874546],[-0.32746466,0.005023172004],[-0.3594692076,0.0009653352281],[-0.2478092949,0.009746543779],[-0.3904597467,0.01403225806],[-0.2448099175,0.01497354497],[-0.3611021037,0.01467569338],[-0.608034868,0.09003831418],[-0.3378410718,0.008566292465],[-0.3051296378,0.002613494607],[-0.0370083404,0.01365604093],[-0.1708824711,0.00721754988],[-0.3263506067,0.006196613789],[-0.2538417804,0.01066345108],[-0.2396512095,0.0139009901]], tau2: 0.0004985618, mu: -0.2940213963, se: 0.0149491555 },
  { yv: [[0.643674727,2],[0.7112508748,2.666666667],[0.1727578258,1],[1.51547319,2.666666667],[-0.2332506851,2],[0.7476950157,2.285714286],[0.5215731625,1.5],[-0.9923297422,0.4444444444],[0.1163389921,2.222222222]], tau2: 0.0024764976, mu: -0.0432478905, se: 0.3911738433 },
];
REML.forEach(({ yv, tau2, mu, se }, i) => test("REML cycle " + (i + 1) + ": the restricted-likelihood maximum is reported", () => {
  const p = E.pool(yv.map((r) => r[0]), yv.map((r) => r[1]));
  assert.ok(p.ok, p.error);
  assert.ok(Math.abs(p.tau2 - tau2) < 1e-6, String(p.tau2));
  assert.ok(Math.abs(p.mu - mu) < 1e-5 && Math.abs(p.se - se) < 1e-5, p.mu + " " + p.se);
}));

test("large event counts do not freeze the one-stage fit (30 trials of 100,000 events per arm)", () => {
  const rows = Array.from({ length: 30 }, (_, j) => ({ label: "S" + j, eT: Math.round(1e5 * (.7 + .1 * Math.sin(j * 3))), tT: 1e5,
    eC: Math.round(1e5 * (1 + .1 * Math.sin(j * 5))), tC: 1e5 }));
  const t = Date.now(), f = E.fitCMEL(rows);
  assert.ok(f.ok, f.error);
  assert.ok(Date.now() - t < 8000, Date.now() - t + " ms");
  // with this many events the one-stage fit equals ML on the study log rate ratios; tau2 0.014 is of that order
  assert.ok(Math.abs(f.mu + 0.361) < 2e-3 && f.tau2 > 0.012 && f.tau2 < 0.016, f.mu + " " + f.tau2);
});
