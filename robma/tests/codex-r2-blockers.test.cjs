// Codex review of #800 (8f7246c3), two blockers. Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const P = require(path.join(__dirname, "..", "..", "shared", "robma-psma.js"));
const WF = (id) => P.WEIGHT_FUNCTIONS.find((w) => w.id === id);

// independent one-sided step-function log-likelihood from log-space normal tails (P._logPhi), no differences of CDFs
function llIndep(yi, sei, mu, tau2, delta, c) {
  let ll = 0;
  for (let i = 0; i < yi.length; i++) {
    const s = Math.sqrt(sei[i] * sei[i] + tau2), dy = yi[i] - mu, cut = sei[i] * c;
    const w = yi[i] / sei[i] > c ? delta[0] : delta[1];
    const lp0 = P._logPhi((mu - cut) / s), lp1 = P._logPhi((cut - mu) / s);   // P(Y > cut), P(Y < cut)
    const a = Math.log(delta[0]) + lp0, b = Math.log(delta[1]) + lp1, m = Math.max(a, b);
    ll += Math.log(w) - 0.5 * Math.log(2 * Math.PI) - Math.log(s) - 0.5 * dy * dy / (s * s) - (m + Math.log(Math.exp(a - m) + Math.exp(b - m)));
  }
  return ll;
}

test("ML selection-model logLik is the true likelihood at the reported estimate (no lost tail probability)", () => {
  const yi = [-.427, .801, .173, .677, .532], sei = [.039, .044, .298, .024, .035];
  const r = P.stepML(yi, sei, WF("wf1s.05"));
  assert.equal(r.refused, false);
  assert.equal(r.converged, true);
  const c = P._qnorm(0.95);
  assert.ok(Math.abs(r.logLik - llIndep(yi, sei, r.mu, r.tau2, r.delta, c)) < 1e-8, `${r.logLik} vs ${llIndep(yi, sei, r.mu, r.tau2, r.delta, c)}`);
  assert.ok(r.logLik < 50, "a +388 log-likelihood for 5 studies is impossible here");
  // the engine's likelihood with a huge weight agrees with the independent log-space value
  const big = [1, 1.1911e308];
  const e = P.logLikWF(yi, sei, WF("wf1s.05"), 0.6, 0.01, big), ind = llIndep(yi, sei, 0.6, 0.01, big, c);
  assert.ok(Math.abs(e - ind) < 1e-6 * Math.abs(ind), `${e} vs ${ind}`);
});

test("ML fit is the best of several starts: finds logLik -2.378890 (mu -0.1433, tau2 0.3626)", () => {
  const r = P.stepML([-.592, .917, 1.118], [.615, .205, .543], WF("wf1s.05"));
  assert.equal(r.refused, false);
  assert.ok(r.logLik >= -2.378890 - 1e-6, String(r.logLik));
  assert.ok(Math.abs(r.mu - -0.143325485) < 1e-4 && Math.abs(r.tau2 - 0.362631160) < 1e-4);
});

test("the ML fit does not depend on the units of the effects", () => {
  const yi = [-.592, .917, 1.118], sei = [.615, .205, .543];
  for (const c of [1e-6, 1e-3, 10, 1e4, 1e8]) {
    const r = P.stepML(yi.map((v) => v * c), sei.map((v) => v * c), WF("wf1s.05"));
    assert.equal(r.refused, false, String(c));
    assert.ok(Math.abs(r.mu / c - -0.143325485) < 1e-5, `${c}: mu ${r.mu / c}`);
    assert.ok(Math.abs(r.tau2 / c / c - 0.362631160) < 1e-5, `${c}: tau2 ${r.tau2 / c / c}`);
    assert.ok(Math.abs(r.delta[1] - 0.0706421) < 1e-5);
    assert.ok(Math.abs(r.logLik + 3 * Math.log(c) - -2.378890) < 1e-5);
  }
});
