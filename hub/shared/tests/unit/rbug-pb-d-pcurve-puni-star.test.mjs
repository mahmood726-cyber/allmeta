// Lane D pins: p-curve page, p-uniform* (puni-star.js: fit), hybrid (hybrid) and snapshot (snapshot.js), against
// fault classes seen in publication-bias R packages. These pin behaviour the page AVOIDS on the tested inputs.
//
// R package faults mirrored (puniform 0.2.8, from the audit register):
//   P1  puni_star() profiles the effect only on (-2, 2) and tau on (0, 2), limits within 3 of the estimate: data with
//       mean 5 gave a heterogeneity statistic of 5,684 (p = 0) and no tau2 interval; puniform(method = "ML") cannot
//       exceed about 3.25. Here: effects of 5, 50, 500, an SMD of 2.5, effects of 0.001, and the same data in six units.
//   P2  row order, duplicated studies, ties.
//   P6  side = "left": hybrid() errors, hy() Wald sign opposite to the estimate. Here: every result mirrors.
//   P8  boundary tau2 = 0 and its interval; one start (the page profiles over a grid and reports local maxima).
//   P9  a study exactly at its critical value (conditional probability 0 in the C++ code), z of 10, 40 and 200
//       (log of a product underflows), k = 1, 2, 2,000, no significant study, all on the wrong side.
//   P10 alpha changes the significance threshold, level changes the intervals; the hybrid table says it is 95%.
//   P14 `tr.q` written to the global workspace: the engines leave no global behind and repeat exactly.
// Reference: rbug-pb-d-pcurve-ref.cjs (own normal tail, own log-likelihood, brute-force maximisation, bisection);
// stored fits in rbug-pb-d-pcurve-reference.json, made by rbug-pb-d-pcurve-reference-build.cjs. No R run: puniform's
// compiled code is not available in webR, and its answers in these regimes are the faults themselves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
const before = new Set(Object.getOwnPropertyNames(globalThis));
const P = require(join(root, 'p-curve', 'puni-star.js'));
const S = require(join(root, 'p-curve', 'snapshot.js'));
const R = require('./rbug-pb-d-pcurve-ref.cjs');
const ref = JSON.parse(readFileSync(join(here, 'rbug-pb-d-pcurve-reference.json'), 'utf8'));
const num = (x) => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b, floor) => (a === b ? 0 : Math.abs(a - b) / Math.max(floor || 0, Math.abs(b)));
const KEYS = ['est', 'lower', 'upper', 'tau2', 'tau2Lower', 'tau2Upper', 'L0', 'Lhet', 'p0', 'pHet'];
const POW = { est: 1, lower: 1, upper: 1, tau2: 2, tau2Lower: 2, tau2Upper: 2, L0: 0, Lhet: 0, p0: 0, pHet: 0 };
const base = ref.star.find((r) => r.set === 'base' && Object.keys(r.opts).length === 0);

test('P1 raw units: effects of 5, 50, 500, an SMD of 2.5 and effects of 0.001 give the exact estimates, limits, tests and tau2 interval', () => {
  let n = 0; const worst = { est: 0, tau2: 0, limits: 0, stat: 0, p: 0 };
  for (const r of ref.star) {
    const f = P.fit(r.yi, r.vi, r.opts), U = Math.sqrt(Math.max(...r.vi)), id = r.set + JSON.stringify(r.opts); n++;
    assert.ok(f.logLik >= r.ll - 1e-9, `${id}: log-likelihood below the reference by ${r.ll - f.logLik}`);
    worst.est = Math.max(worst.est, rel(f.est, r.est, U)); worst.tau2 = Math.max(worst.tau2, rel(f.tau2, r.tau2, U * U));
    assert.equal(f.tau2 === 0, r.tau2 === 0, id);
    for (const q of ['lower', 'upper', 'tau2Lower', 'tau2Upper']) {
      const want = num(r[q]);
      if (!Number.isFinite(want)) assert.equal(f[q], want, `${id} ${q}`); else { assert.ok(Number.isFinite(f[q]), `${id}: ${q} missing`); worst.limits = Math.max(worst.limits, rel(f[q], want, U ** POW[q])); }
    }
    worst.stat = Math.max(worst.stat, Math.abs(f.L0 - r.L0) / (1 + r.L0), Math.abs(f.Lhet - r.Lhet) / (1 + r.Lhet));
    worst.p = Math.max(worst.p, rel(f.p0, r.p0, 1e-300), rel(f.pHet, r.pHet, 1e-300));
  }
  assert.equal(n, 15);
  // the reference locates a maximum by golden section (about 1e-8 of the scale); limits and tests are roots and sharper
  assert.ok(worst.est < 1e-6 && worst.tau2 < 1e-5 && worst.limits < 1e-9 && worst.stat < 1e-9 && worst.p < 1e-7, JSON.stringify(worst));
  // the register's case: mean 5. The heterogeneity statistic is small and the tau2 interval exists.
  const m5 = P.fit(...['yi', 'vi'].map((q) => ref.star.find((r) => r.set === 'mean5')[q]), {});
  assert.ok(m5.est > 4 && m5.Lhet < 1 && m5.pHet > 0.1 && m5.tau2Lower === 0 && Number.isFinite(m5.tau2Upper) && m5.tau2Upper > m5.tau2);
  // above puniform's ML ceiling of about 3.25, and with every study significant
  const m5s = ref.star.find((r) => r.set === 'mean5_all_significant'), f5 = P.fit(m5s.yi, m5s.vi, {});
  assert.ok(f5.ksig === f5.k && f5.est > 4.5 && f5.upper > f5.est && f5.lower < f5.est);
});

test('P1 the same data in units of 1e-6 to 1e6: estimate / c, tau2 / c^2, limits, both tests and the counts do not move', () => {
  const b = P.fit(base.yi, base.vi, {}); let worst = 0;
  for (const c of [1e-6, 1e-4, 1e-2, 10, 1e3, 1e6]) {
    const f = P.fit(base.yi.map((y) => c * y), base.vi.map((v) => c * c * v), {});
    for (const q of KEYS) worst = Math.max(worst, rel(f[q] / c ** POW[q], b[q], 1e-300));
    assert.equal(f.ksig, b.ksig); assert.equal(f.notes.length, b.notes.length); assert.equal(f.optima, b.optima);
  }
  assert.ok(worst < 1e-8, String(worst));
  // mean 5, 50 and 500 are one data set in three units
  const [a, d, e] = ['mean5', 'mean50', 'mean500'].map((n) => { const r = ref.star.find((x) => x.set === n); return P.fit(r.yi, r.vi, {}); });
  assert.ok(rel(d.est / 10, a.est) < 1e-9 && rel(e.est / 100, a.est) < 1e-9 && rel(e.tau2Upper / 1e4, a.tau2Upper) < 1e-9 && Math.abs(e.Lhet - a.Lhet) < 1e-9);
});

test('P2 row order, duplicated studies and ties', () => {
  const b = P.fit(base.yi, base.vi, {}), perm = [7, 2, 9, 0, 5, 3, 8, 1, 6, 4];
  const s = P.fit(perm.map((i) => base.yi[i]), perm.map((i) => base.vi[i]), {});
  for (const q of KEYS.concat('logLik')) assert.ok(rel(s[q], b[q], 1e-12) < 1e-12, q);
  assert.deepEqual(perm.map((i) => b.significant[i]), s.significant);
  // every study entered twice: same estimates, twice the log-likelihood ratio statistics
  const d = P.fit(base.yi.concat(base.yi), base.vi.concat(base.vi), {});
  assert.ok(rel(d.est, b.est) < 1e-9 && rel(d.tau2, b.tau2) < 1e-8 && rel(d.L0, 2 * b.L0) < 1e-9 && rel(d.Lhet, 2 * b.Lhet) < 1e-9 && d.k === 20 && d.ksig === 2 * b.ksig);
  assert.ok(d.upper - d.lower < b.upper - b.lower);
  const t = ref.star.find((r) => r.set === 'ties'), ft = P.fit(t.yi, t.vi, {});
  assert.ok(rel(ft.est, t.est, 0.2) < 1e-6 && ft.ksig === 5);
});

test('P6 mirror: effect -> -effect with side left mirrors estimate, limits and Wald interval; p-values, tau2 and both statistics are the same', () => {
  for (const alpha of [0.05, 0.10]) {
    const a = P.fit(base.yi, base.vi, { side: 'right', alpha }), b = P.fit(base.yi.map((y) => -y), base.vi, { side: 'left', alpha });
    assert.equal(a.est, -b.est); assert.equal(a.lower, -b.upper); assert.equal(a.upper, -b.lower);
    for (const q of ['tau2', 'tau2Lower', 'tau2Upper', 'L0', 'Lhet', 'p0', 'pHet', 'ksig', 'pWald']) assert.equal(a[q], b[q], q);
    assert.equal(a.zWald, -b.zWald); assert.equal(a.waldLower, -b.waldUpper);
    assert.equal(Math.sign(b.zWald), Math.sign(b.est));              // puniform: hy() Wald statistic has the opposite sign for side = "left"
  }
  // side left on data that were not mirrored is a different analysis, and it too equals the exact fit
  const l = ref.star.find((r) => r.set === 'base' && r.opts.side === 'left'), fl = P.fit(l.yi, l.vi, { side: 'left' });
  assert.ok(rel(fl.est, l.est, 0.3) < 1e-6 && fl.ksig === 0);
  // hybrid, hybrid^0, hybrid^R, the fixed-effect lines and the maximum-likelihood hybrid (puniform: side = "left" stops with an error)
  const yi = [0.61, 0.80, 0.52, 0.95, 0.12, 0.05, 0.20], vi = [0.05, 0.09, 0.04, 0.10, 0.02, 0.03, 0.015], conv = [1, 1, 1, 1, 0, 0, 0];
  const a = P.hybrid(yi, vi, conv, {}), b = P.hybrid(yi.map((y) => -y), vi, conv, { side: 'left' });
  for (const n of ['hybrid', 'hybrid0', 'hybridR', 'fixed', 'replications']) { assert.equal(a[n].est, -b[n].est, n); assert.equal(a[n].lower, -b[n].upper, n); assert.equal(a[n].upper, -b[n].lower, n); assert.equal(a[n].p, b[n].p, n); }
  assert.equal(a.fixed.z, -b.fixed.z);
  const ma = P.fit(yi, vi, { conventional: conv }), mb = P.fit(yi.map((y) => -y), vi, { conventional: conv, side: 'left' });
  assert.equal(ma.est, -mb.est); assert.equal(ma.zWald, -mb.zWald); assert.equal(ma.pWald, mb.pWald); assert.equal(Math.sign(mb.zWald), Math.sign(mb.est));
  // the hybrid estimate solves sum(q) = k / 2 (own equation, own tail)
  const zc = R.qnormUpper(0.025), se = vi.map(Math.sqrt);
  assert.ok(rel(a.hybrid.est, R.rootStable(yi, se, zc, 3.5, conv), 0.3) < 1e-12 && rel(a.hybrid.lower, R.rootStable(yi, se, zc, P._cvIrwin(7), conv), 0.3) < 1e-12);
  // snapshot: a negative original with a negative replication gives the probabilities of the mirrored pair
  const s1 = S.snapshot({ measure: 'COR', original: { r: 0.35, n: 40 }, replication: { r: 0.08, n: 250 } }), s2 = S.snapshot({ measure: 'COR', original: { r: -0.35, n: 40 }, replication: { r: -0.08, n: 250 } });
  s1.p.forEach((p, i) => assert.ok(Math.abs(p - s2.p[i]) < 1e-15)); assert.equal(s2.mirrored, true); assert.ok(s2.notes.some((n) => /mirrored/.test(n)));
});

test('P8 boundary: tau2 = 0 is reported as 0 with a lower limit of 0, a finite upper limit, p = 0.5 and a note', () => {
  const r = ref.star.find((x) => x.set === 'smd2_5'), f = P.fit(r.yi, r.vi, {});
  assert.equal(f.tau2, 0); assert.equal(f.tau2Lower, 0); assert.equal(f.Lhet, 0); assert.equal(f.pHet, 0.5);
  assert.ok(rel(f.tau2Upper, r.tau2Upper, 0.81) < 1e-9 && f.notes.some((n) => /boundary 0/.test(n)));
  assert.ok(Number.isFinite(f.se) && Number.isFinite(f.seTauFixed));
  assert.equal(typeof f.optima, 'number');                                     // the number of local maxima found is part of the result
});

test('P9 a study exactly at its critical value is counted as not significant and gets a finite likelihood', () => {
  const zc = P._qnorm(0.025, false), vi = [0.04, 0.03, 0.05, 0.02, 0.06, 0.09], yi = [zc * Math.sqrt(0.04), 0.45, 0.61, 0.05, 0.33, 0.80];
  const f = P.fit(yi, vi, {}), x = R.starFit(yi, vi, { ci: false });
  assert.equal(f.significant[0], false); assert.ok(Number.isFinite(f.logLik) && Math.abs(f.logLik - x.ll) < 1e-9 && rel(f.est, x.est, 0.3) < 1e-6);
  const up = yi.slice(); up[0] *= 1 + 1e-12;
  assert.equal(P.fit(up, vi, {}).significant[0], true);
});

test('P9 z of 10, 40 and 200: finite estimates, limits and statistics equal to the exact fit (no underflow)', () => {
  for (const n of ['z10', 'z40', 'z200']) {
    const r = ref.star.find((x) => x.set === n), f = P.fit(r.yi, r.vi, {});
    for (const q of KEYS) assert.ok(Number.isFinite(f[q]), `${n} ${q}`);
    assert.ok(rel(f.est, r.est, 0.3) < 1e-6 && rel(f.lower, r.lower, 0.3) < 1e-9 && rel(f.upper, r.upper, 0.3) < 1e-9 && rel(f.Lhet, r.Lhet) < 1e-9, n);
  }
});

test('P9 k = 1, zero or negative variance, a missing effect: refused in words; k = 2, no significant study, all on the wrong side: answered with notes', () => {
  const refuse = (fn, re) => assert.throws(fn, (e) => e.refusal === true && re.test(e.message));
  refuse(() => P.fit([0.5], [0.04], {}), /At least 2 studies/);
  refuse(() => P.fit([0.5, 0.2], [0, 0.04], {}), /Study 1 needs a finite effect and a positive standard error/);
  refuse(() => P.fit([0.5, 0.2], [-1, 0.04], {}), /Study 1/);
  refuse(() => P.fit([NaN, 0.3, 0.2], [0.04, 0.03, 0.05], {}), /Study 1/);
  const two = P.fit([0.5, 0.1], [0.04, 0.03], {});
  assert.ok(Number.isFinite(two.est) && Number.isFinite(two.lower) && Number.isFinite(two.upper) && two.notes.some((n) => /With 2 studies/.test(n)));
  const none = P.fit([0.1, 0.05, -0.1, 0.2, 0.0], [0.04, 0.03, 0.05, 0.04, 0.06], {});
  assert.ok(none.ksig === 0 && Number.isFinite(none.est) && none.notes.some((n) => /No study is statistically significant/.test(n)));
  const wrong = P.fit([-0.9, -0.8, -1.2, -0.7, -1.5], [0.04, 0.03, 0.05, 0.04, 0.06], {});
  assert.ok(wrong.ksig === 0 && wrong.est < -0.5 && wrong.upper < 0);
});

test('P9 2,000 studies: fitted, and the reference log-likelihood is lower at every neighbour of the estimate', () => {
  let s = 42; const u = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }, rn = () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
  const yi = [], vi = []; for (let i = 0; i < 2000; i++) { const se = 0.1 + 0.3 * u(); yi.push(0.3 + 0.2 * rn() + se * rn()); vi.push(se * se); }
  const f = P.fit(yi, vi, {}), ycv = vi.map((v) => R.qnormUpper(0.025) * Math.sqrt(v)), ll = (d, t) => R.llStar(yi, vi, ycv, d, t);
  assert.ok(Math.abs(ll(f.est, f.tau2) - f.logLik) < 1e-8);
  for (const [d, t] of [[1e-4, 1], [-1e-4, 1], [0, 1.001], [0, 0.999]]) assert.ok(ll(f.est + d, f.tau2 * t) < f.logLik);
  assert.ok(f.lower < f.est && f.est < f.upper && f.tau2Lower < f.tau2 && f.tau2 < f.tau2Upper && f.pHet < 1e-100);
});

test('P10 alpha moves the significance threshold (and with it the fit); level moves the intervals only; the hybrid table is 95% by its label', () => {
  const a = P.fit(base.yi, base.vi, {}), b = P.fit(base.yi, base.vi, { alpha: 0.10 }), c = P.fit(base.yi, base.vi, { level: 0.90 });
  const rb = ref.star.find((r) => r.set === 'base' && r.opts.alpha === 0.10), rc = ref.star.find((r) => r.set === 'base' && r.opts.level === 0.90);
  assert.ok(b.ksig === a.ksig + 1 && rel(b.est, rb.est, 0.3) < 1e-6 && rel(b.lower, rb.lower, 0.3) < 1e-9 && rel(b.upper, rb.upper, 0.3) < 1e-9);
  assert.ok(c.est === a.est && c.ksig === a.ksig && c.L0 === a.L0 && rel(c.lower, rc.lower, 0.3) < 1e-9 && rel(c.upper, rc.upper, 0.3) < 1e-9 && c.lower > a.lower && c.upper < a.upper);
  const yi = [0.61, 0.80, 0.52, 0.95, 0.12, 0.05, 0.20], vi = [0.05, 0.09, 0.04, 0.10, 0.02, 0.03, 0.015], conv = [1, 1, 1, 1, 0, 0, 0];
  const h = P.hybrid(yi, vi, conv, {}), h10 = P.hybrid(yi, vi, conv, { alpha: 0.10 });
  assert.notEqual(h10.hybrid.est, h.hybrid.est);                               // alpha is the studies' threshold
  assert.equal(h10.fixed.lower, h.fixed.lower);                                // the interval level is fixed at 95% ...
  const html = readFileSync(join(root, 'p-curve', 'index.html'), 'utf8'), ui = readFileSync(join(root, 'p-curve', 'hybrid-ui.js'), 'utf8');
  assert.match(html, /Confidence level \(maximum-likelihood table\)/);         // ... and the control says which table it governs
  assert.match(ui, /hybrid\(\) prints 95% intervals only/);
  // snapshot: alpha changes the corrected probabilities, not the naive ones
  const o = { measure: 'COR', original: { r: 0.35, n: 40 }, replication: { r: 0.08, n: 250 } }, s5 = S.snapshot(o), s10 = S.snapshot(Object.assign({ alpha: 0.10 }, o));
  assert.ok(Math.abs(s5.p[0] - 0.342946551506278) < 1e-12 && Math.abs(s10.p[0] - 0.307072) < 1e-6 && s5.naive[0] === s10.naive[0]);
});

test('P14 no global is written and a second run repeats the first exactly, whatever was run in between', () => {
  const a = JSON.stringify(P.fit(base.yi, base.vi, {}));
  P.fit(base.yi.map((y) => 100 * y), base.vi.map((v) => 1e4 * v), { side: 'left', alpha: 0.2, level: 0.5 });
  P.hybrid([0.6, 0.15], [0.04, 0.02], [1, 0], {});
  S.snapshot({ measure: 'MDT', original: { t: 2.3, n1: 30, n2: 30 }, replication: { t: 0.8, n1: 120, n2: 120 } });
  assert.equal(JSON.stringify(P.fit(base.yi, base.vi, {})), a);
  const added = Object.getOwnPropertyNames(globalThis).filter((n) => !before.has(n));
  assert.deepEqual(added.filter((n) => n !== 'AlmPuniStar' && n !== 'AlmSnapshot'), []);
});
