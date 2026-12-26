// Third review of the combined drafts: smaller faults in the HTA engine that were already on main.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';
const require = createRequire(import.meta.url);
const AlmTail = globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const F = require('../../../../HTA/src/engine/frontierMeta.js'), FSN = require('../../../../pubbias-tests/fsn.js');
const es = new F.EditorialStandards();

test('fail-safe N: equals metafor::fsn also when it falls just above or below a whole number (the approximate quantile gave one study more or less)', () => {
  const z05 = 1.6448536269514722, z025 = 1.959963984540054;   // qnorm(0.95), qnorm(0.975)
  for (const N of [500, 2000, 20000]) for (const d of [-1e-6, 1e-6]) {
    // three equal studies with variance 1: Rosenthal N = (3 y / z05)^2 - 3; Rosenberg N = 3 ((3 y / z025)^2 - 3) / 3
    const ro = Array(3).fill(z05 * Math.sqrt(N + d + 3) / 3), rb = Array(3).fill(z025 * Math.sqrt(N + d + 3) / 3), v = [1, 1, 1], want = d < 0 ? N : N + 1;
    assert.equal(FSN.fsn(ro, v, { type: 'Rosenthal' }).fsnum, want); assert.equal(es.failSafeN(ro, v).rosenthal.N, want, `Rosenthal ${N} ${d}`);
    assert.equal(FSN.fsn(rb, v, { type: 'Rosenberg' }).fsnum, want); assert.equal(es.failSafeN(rb, v).rosenberg.N, want, `Rosenberg ${N} ${d}`);
  }
});
test('Orwin: an explicit target of 0 needs infinitely many null studies, as metafor; no target is half the average', () => {
  const y = [0.5, 0.4, 0.6, 0.3, 0.5], v = [0.04, 0.05, 0.03, 0.06, 0.04];
  assert.equal(FSN.fsn(y, v, { type: 'Orwin', weighted: false, target: 0 }).fsnum, Infinity);
  assert.equal(es.failSafeN(y, v, 0).orwin.N, Infinity); assert.equal(es.failSafeN(y.map((x) => -x), v, 0).orwin.N, Infinity);
  assert.equal(es.failSafeN(y, v).orwin.N, 5);
});
test('Egger: one common standard error is refused in words (rounding decided the answer before); two studies as well', () => {
  for (const se of [[0.1, 0.1, 0.1, 0.1], [0.3, 0.3, 0.3, 0.3 * (1 + 1e-13)]]) { const e = es.smallStudyTests([0.1, 0.5, -0.2, 0.3], se.map((s) => s * s)).egger;
    assert.ok(Number.isNaN(e.pValue) && Number.isNaN(e.intercept)); assert.equal(e.significant, false); assert.match(e.error, /same standard error/); }
  assert.match(es.smallStudyTests([0.1, 0.5], [0.01, 0.04]).egger.error, /at least three/);
  assert.ok(es.smallStudyTests([0.1, 0.5, 0.3], [0.01, 0.04, 0.02]).egger.pValue > 0);
});
test('AUC of the fallback HSROC line: right on very steep and very flat lines', () => {
  const D = new F.DTAMetaAnalysis(), expit = (x) => 1 / (1 + Math.exp(-x));
  // independent: area = P(logit FPR below the crossing) by integrating over the other axis with a fine grid
  const area = (a, b) => { const N = 4e5, T = 45, h = 2 * T / N; let s = 0; const swap = b > 1, p = swap ? -a / b : a, m = swap ? 1 / b : b;
    for (let i = 0; i < N; i++) { const t = -T + (i + 0.5) * h, e = expit(t); s += expit(p + m * t) * e * (1 - e); } return swap ? 1 - s * h : s * h; };
  for (const [L, T] of [[1, 0], [3, 0.5], [2, -0.9], [0.0001, 0.9999], [-0.00005, 0.99995], [0.0005, 0.999], [1, -0.999], [2, 0.99]])
    assert.ok(Math.abs(D._calculateHSROCAUC(L, T) - area(L / (1 - T), (1 + T) / (1 - T))) < 1e-8, `Lambda ${L}, Theta ${T}: ${D._calculateHSROCAUC(L, T)}`);
  // limit: a vertical line at logit FPR = -a/b has area 1 - FPR; Lambda 0.0001 (1 - Theta) and Theta -> 1: 1/2
  assert.ok(Math.abs(D._calculateHSROCAUC(0, 0.99999) - 0.5) < 1e-9);
});
test('survival fits: a distribution without a finite AIC is not ranked and is named', () => {
  const { SurvivalAnalysisEngine } = loadHTA([...CORE, 'engine/survival.js'], ['SurvivalAnalysisEngine'], { AlmTail });
  const S = new SurvivalAnalysisEngine(), real = S.calculateGoodnessOfFit.bind(S); let call = 0;
  S.calculateGoodnessOfFit = (...a) => { const g = real(...a); return call++ === 0 ? { ...g, aic: NaN } : g; };
  const points = [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30].map((time) => ({ time, survival: Math.exp(-((time / 20) ** 1.8)) }));
  const r = S.fitAllDistributions(S.importKaplanMeier(points));
  const bad = Object.keys(r.fits).filter((n) => !r.fits[n].error && !Number.isFinite(r.fits[n].aic));
  assert.equal(bad.length, 1); assert.ok(r.ranked.length >= 2 && r.ranked.every((m) => Number.isFinite(m.aic) && Number.isFinite(m.deltaAIC)));
  for (let i = 1; i < r.ranked.length; i++) assert.ok(r.ranked[i].aic >= r.ranked[i - 1].aic);
  assert.ok(r.recommendation.includes(`Not ranked, because the fit gave no usable AIC: ${bad[0]}.`)); assert.doesNotMatch(r.recommendation, /NaN/);
});
test('Egger: standard errors that differ by a millionth or less give the result of the shared page function (p was 0.652 for 0.610, or NaN)', () => {
  const E = require('../../../../shared/egger.js'), y = [0.1, 0.5, -0.2, 0.3, 0.4];
  for (const d of [1e-2, 1e-4, 1e-6, 1e-7, 3e-8]) {
    const v = [0, 0.25, 0.35, 0.75, 0.7].map((q) => (0.15 * (1 + d * q)) ** 2), a = es.smallStudyTests(y, v).egger;
    const b = E.eggerTest(y.map((x, i) => ({ y: x, se: Math.sqrt(v[i]) })));
    assert.ok(Math.abs(a.pValue - b.p) < 1e-9 && Math.abs(a.intercept / b.intercept - 1) < 1e-9 && Math.abs(a.se / b.se - 1) < 1e-9, `${d}: ${a.pValue}, ${b.p}`);
  }
});
