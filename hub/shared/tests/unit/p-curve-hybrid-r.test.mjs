// p-curve/puni-star.js, hybrid method (conventional studies with replications) against R: puniform 0.2.8 hybrid() and
// an independent solution of the same likelihood and estimating equations (p-curve/validate/hybrid-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const P = require(join(root, 'p-curve', 'puni-star.js'));
const ref = JSON.parse(readFileSync(join(root, 'p-curve', 'validate', 'hybrid-reference.json'), 'utf8'));
const sets = new Map(ref.sets.map((s) => [s.set, s]));
const key = (o) => `${o.set}/${o.side}`;
const by = (rows) => new Map(rows.map((o) => [key(o), o]));
const exact = by(ref.exact), eq = by(ref.q);
const num = (x) => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b, floor) => (a === b ? 0 : Math.abs(a - b) / Math.max(floor || 0, Math.abs(b)));
// the left analysis of a data set is the mirrored data with side = "left"
const data = (o) => { const s = sets.get(o.set), f = o.side === 'left' ? -1 : 1; return { yi: s.yi.map((y) => f * y), vi: s.vi, conv: s.conv, unit: Math.sqrt(Math.max(...s.vi)) }; };
const fits = new Map();
const fit = (o) => { if (!fits.has(key(o))) { const d = data(o); fits.set(key(o), P.fit(d.yi, d.vi, { side: o.side, conventional: d.conv })); } return fits.get(key(o)); };

test('reference: 28 data sets, each as given (side right) and mirrored (side left), puniform 0.2.8', () => {
  assert.equal(ref.sets.length, 28); for (const t of ['ml', 'profile', 'two', 'exact']) assert.equal(ref[t].length, 56, t);
  assert.equal(ref.q.length, 54);                                  // one set has a conventional study that is not significant
  assert.match(ref.provenance.versions.puniform, /^0\.2\.8/);
});

test('maximum likelihood: estimates, log-likelihood, tests and profile limits equal the exact maximisation in R (56 analyses)', () => {
  const worst = { ll: 0, est: 0, tau2: 0, L: 0, limit: 0 };
  for (const x of ref.exact) {
    const d = data(x), r = fit(x), id = key(x), u = d.unit;
    assert.equal(r.k, x.k, id); assert.equal(r.kconv, x.kconv, id);
    assert.ok(r.logLik >= x.ll - 1e-10, `${id}: page below R`);
    worst.ll = Math.max(worst.ll, Math.abs(r.logLik - x.ll)); worst.est = Math.max(worst.est, rel(r.est, x.est, u)); worst.tau2 = Math.max(worst.tau2, rel(r.tau2, x.tau2, u * u));
    assert.equal(r.tau2 === 0, x.tau2 === 0, id);
    worst.L = Math.max(worst.L, Math.abs(r.L0 - x['L.0']), Math.abs(r.Lhet - x['L.het']), rel(r.p0, x['pval.0']), rel(r.pHet, x['pval.het']));
    for (const [a, b, sc] of [['lower', 'lb', u], ['upper', 'ub', u], ['tau2Lower', 'tau2.lb', u * u], ['tau2Upper', 'tau2.ub', u * u]]) {
      const e = num(x[b]); assert.ok(Number.isFinite(e) && Number.isFinite(r[a]), `${id} ${a}`);      // replications always bound the interval
      worst.limit = Math.max(worst.limit, rel(r[a], e, sc));
    }
  }
  assert.ok(worst.ll < 1e-13, `ll ${worst.ll}`); assert.ok(worst.est < 5e-8, `est ${worst.est}`); assert.ok(worst.tau2 < 5e-8, `tau2 ${worst.tau2}`);
  assert.ok(worst.L < 1e-12, `L ${worst.L}`); assert.ok(worst.limit < 1e-12, `limit ${worst.limit}`);
});

test('Wald standard errors: equal R from the observed information; the second derivatives agree with differences of the gradient', () => {
  let interior = 0, boundary = 0, worstIn = 0, worstB = 0, noSe = 0, noSeTau = 0;
  for (const x of ref.exact) {
    const r = fit(x), id = key(x);
    assert.equal(Number.isFinite(r.se), x.se !== null, `${id} se`); assert.equal(Number.isFinite(r.seTau2), x['se.tau2'] !== null, `${id} se tau2`);
    if (x.se === null) noSe++; if (x['se.tau2'] === null) noSeTau++;
    const dv = Math.max(x.se === null ? 0 : rel(r.se, x.se), x['se.tau2'] === null ? 0 : rel(r.seTau2, x['se.tau2']));
    if (x.tau2 > 0) { interior++; worstIn = Math.max(worstIn, dv); } else { boundary++; worstB = Math.max(worstB, dv); }
    if (x.se !== null) { assert.ok(rel(r.zWald, x.zWald) < 2e-3 && Math.abs(r.pWald - x.pWald) < 2e-3, `${id} z`); assert.ok(Math.abs((r.waldUpper - r.waldLower) / 2 - 1.959963984540054 * r.se) < 1e-12 * (1 + r.se)); }
    // exact Hessian against differences of the exact gradient (forward in tau2, so that it also holds at tau2 = 0)
    const d = data(x), M = P._prepare(d.yi, d.vi, { side: x.side, conventional: d.conv }), f = x.side === 'left' ? -1 : 1, e = f * r.est, t = r.tau2, u = d.unit, hd = 1e-6 * u, ht = 1e-6 * u * u;
    const g = (a, b) => P._loglik(M, a, b, 1).g, H = P._loglik(M, e, t, 2).H;
    const h00 = (g(e + hd, t)[0] - g(e - hd, t)[0]) / (2 * hd), h01 = (g(e + hd, t)[1] - g(e - hd, t)[1]) / (2 * hd), h11 = (-3 * g(e, t)[1] + 4 * g(e, t + ht)[1] - g(e, t + 2 * ht)[1]) / (2 * ht);
    assert.ok(rel(H[0][0], h00) < 1e-6 && rel(H[0][1], h01, 1 / (u * u * u)) < 1e-6 && rel(H[1][1], h11, 1 / (u * u * u * u)) < 1e-4, `${id} Hessian`);
  }
  assert.equal(interior + boundary, 56); assert.deepEqual([interior, boundary, noSe, noSeTau], [20, 36, 2, 24]);
  assert.ok(worstIn < 1e-6, `interior ${worstIn}`);
  // at tau2 = 0 R's reference differentiates one-sidedly by numerical differences, good to about three digits
  assert.ok(worstB < 2e-3, `boundary ${worstB}`);
});

test('hybrid, hybrid^0, hybrid^R, fixed effect and replications only equal the equations solved in R (54 analyses)', () => {
  let worst = 0, zero = 0, replOnly = 0, exactP = 0;
  for (const q of ref.q) {
    const d = data(q), h = P.hybrid(d.yi, d.vi, d.conv, { side: q.side }), id = key(q), u = d.unit;
    worst = Math.max(worst, rel(h.hybrid.est, q.est, u), rel(h.hybrid.lower, q.lb, u), rel(h.hybrid.upper, q.ub, u), rel(h.hybrid.sumQ, q.sumq), rel(h.ave, q.ave),
      rel(h.fixed.est, q['fe.est']), rel(h.fixed.se, q['fe.se']), rel(h.fixed.z, q['fe.z']), rel(h.fixed.p, q['fe.p']),
      rel(h.replications.est, q['repl.est']), rel(h.replications.se, q['repl.se']), rel(h.replications.z, q['repl.z']), rel(h.replications.p, q['repl.p']), rel(h.conventionalP, q['conv.p']));
    [].concat(q.q0).forEach((v, i) => { worst = Math.max(worst, rel(h.q0[i], v)); });
    if (h.k <= 25) { exactP++; assert.ok(rel(h.hybrid.pExact, q['p.exact']) < 1e-10, `${id} exact p`); } else assert.ok(Number.isNaN(h.hybrid.pExact));
    assert.equal(h.hybrid0.setToZero, q.ave > 0.5, id); if (h.hybrid0.setToZero) { zero++; assert.equal(h.hybrid0.est, 0); } else assert.equal(h.hybrid0.est, h.hybrid.est);
    assert.equal(h.hybridR.usesHybrid, q['conv.p'] < 0.025, id);
    if (!h.hybridR.usesHybrid) { replOnly++; assert.equal(h.hybridR.est, h.replications.est); assert.equal(h.hybridR.lower, h.replications.lower); } else assert.equal(h.hybridR.est, h.hybrid.est);
    assert.ok(h.hybrid.lower < h.hybrid.est && h.hybrid.est < h.hybrid.upper, id);
  }
  assert.ok(worst < 1e-12, String(worst));
  assert.deepEqual([zero, replOnly, exactP], [10, 6, 50]);
});

test('the 2.5% points of the sum of k uniforms used for the limits are those of puniform, and the exact distribution reproduces them', () => {
  assert.equal(P._cvIrwin(1), 0.025); assert.equal(P._cvIrwin(2), 0.2236068); assert.equal(P._cvIrwin(100), 44.3444582);
  assert.ok(Math.abs(P._cvIrwin(101) - (50.5 - 1.959963984540054 * Math.sqrt(101 / 12))) < 1e-12);
  for (let k = 1; k <= 25; k++) assert.ok(Math.abs(P._irwinHallCdf(P._cvIrwin(k), k) - 0.025) < 2e-8, String(k));
  assert.ok(Math.abs(P._irwinHallCdf(1.5, 2) - 0.875) < 1e-15); assert.equal(P._irwinHallCdf(-1, 3), 0); assert.equal(P._irwinHallCdf(3, 3), 1);
});

test('hybrid() as shipped: agrees to its stopping tolerance on standardised scales; its faults are pinned', () => {
  const offScale = new Set(['pair.days', 'pair.thousandths', 'pair.huge.original']);
  const count = { mlCompared: 0, twoCompared: 0, tau2UbNA: 0, seNAwherePage: 0, twoError: 0, twoUnchecked: 0, pOffExact: 0, profNA: 0 };
  for (const m of ref.ml) {
    const x = exact.get(key(m)), r = fit(m), id = key(m), u = data(m).unit;
    assert.ok(!m.error, id);
    if (m['tau2.ub'] === null) { count.tau2UbNA++; assert.ok(Number.isFinite(r.tau2Upper)); }
    if (m.se === null && Number.isFinite(r.se)) count.seNAwherePage++;
    if (offScale.has(m.set)) continue;
    count.mlCompared++;
    // Nelder-Mead from (0, tau2 = 1) with default tolerances
    assert.ok(Math.abs(m.est - r.est) < 2e-3 * Math.max(u, Math.abs(r.est)), `${id} est ${m.est} ${r.est}`); assert.ok(Math.abs(m.tau2 - r.tau2) < 2e-4, `${id} tau2`);
    if (m.se !== null && Number.isFinite(r.se)) assert.ok(rel(m.se, r.se) < 2e-2, `${id} se ${m.se} ${r.se}`);
    if (m['tau2.ub'] !== null) assert.ok(Math.abs(m['tau2.ub'] - r.tau2Upper) < 1e-3, `${id} tau2.ub`);
  }
  for (const m of ref.profile) { if (m['ci.lb'] === null || m['ci.ub'] === null) count.profNA++; else if (!offScale.has(m.set)) { const r = fit(m); assert.ok(Math.abs(m['ci.lb'] - r.lower) < 2e-3 && Math.abs(m['ci.ub'] - r.upper) < 2e-3, key(m)); } }
  for (const m of ref.two) {
    const q = eq.get(key(m)), id = key(m);
    if (m.error) { count.twoError++; assert.equal(m.side, 'left'); assert.match(m.error, /replacement has 0 rows/); continue; }   // every side = "left" call stops
    if (!q) { count.twoUnchecked++; continue; }                         // ran although a conventional study is not significant
    const d = data(m), h = P.hybrid(d.yi, d.vi, d.conv, { side: m.side });
    assert.ok(Math.abs(m['L.0'] - h.hybrid.statistic) < 1e-12 && rel(m['pval.0'], h.hybrid.p) < 1e-12, `${id} test as printed`);
    assert.ok(rel(m['est.fe'], h.fixed.est) < 1e-12 && rel(m['est.repl'], h.replications.est) < 1e-12 && rel(m['pval.o'], h.conventionalP) < 1e-12, id);
    if (h.k > 2 && h.k <= 25 && rel(m['pval.0'], h.hybrid.pExact) > 0.05) count.pOffExact++;
    if (offScale.has(m.set)) continue;
    count.twoCompared++;
    assert.ok(Math.abs(m.est - h.hybrid.est) < 1e-3 && Math.abs(m['ci.lb'] - h.hybrid.lower) < 1e-3 && Math.abs(m['ci.ub'] - h.hybrid.upper) < 1e-3, `${id} hybrid`);
    assert.equal(m['est.hy0'] === 0, h.hybrid0.setToZero, id); assert.equal(m['est.hyr'] === m['est.repl'], !h.hybridR.usesHybrid, id);
  }
  // an original with z = 17.5: bisection on (-10, max(yi) + 1) stops at 0.875, the root is 1.508, and the upper limit is NA.
  // (This pin read 1.3896782 until the sum of q was formed without cancellation: in doubles the sum is exactly k/2 from
  // 1.27 to 1.86, and both the page and the reference script stopped at the same point of that stretch.)
  const huge = ref.two.find((m) => key(m) === 'pair.huge.original/right'), hq = eq.get('pair.huge.original/right');
  assert.equal(huge.est, 0.875); assert.ok(Math.abs(hq.est - 1.5083261) < 1e-6); assert.equal(huge['ci.ub'], null);
  // effects in thousandths: the bisection tolerance (1.2e-4) is as large as the effects
  const th = ref.two.find((m) => key(m) === 'pair.thousandths/right'), tq = eq.get('pair.thousandths/right');
  assert.ok(th['ci.lb'] < 0 && tq.lb > 0);                                 // the interval printed by R includes 0, the exact one does not
  // seven studies: the normal approximation printed as p is 2.5 times the exact p-value
  const s7 = ref.two.find((m) => key(m) === 'three.four/right'), q7 = eq.get('three.four/right');
  assert.ok(Math.abs(s7['pval.0'] - 0.0011982) < 1e-6 && Math.abs(q7['p.exact'] - 0.00047474) < 1e-7);
  assert.deepEqual(count, { mlCompared: 50, twoCompared: 24, tau2UbNA: 14, seNAwherePage: 2, twoError: 28, twoUnchecked: 1, pOffExact: 11, profNA: 6 });
});

test('mirror symmetry, refusals', () => {
  const s = sets.get('three.four');
  const a = P.hybrid(s.yi, s.vi, s.conv, {}), b = P.hybrid(s.yi.map((y) => -y), s.vi, s.conv, { side: 'left' });
  assert.ok(Math.abs(a.hybrid.est + b.hybrid.est) < 1e-13 && Math.abs(a.hybrid.lower + b.hybrid.upper) < 1e-13 && a.hybrid.p === b.hybrid.p && Math.abs(a.fixed.z + b.fixed.z) < 1e-12);
  const refuse = (fn, re) => assert.throws(fn, (e) => e.refusal === true && re.test(e.message), String(re));
  refuse(() => P.hybrid(s.yi, s.vi, s.conv.map(() => 0), {}), /at least one conventional study/);
  refuse(() => P.hybrid(s.yi, s.vi, s.conv.map(() => 1), {}), /at least one replication/);
  const n = sets.get('nonsignificant.conventional');
  refuse(() => P.hybrid(n.yi, n.vi, n.conv, {}), /Study 2 is marked conventional but is not statistically significant/);
  assert.ok(Number.isFinite(P.fit(n.yi, n.vi, { conventional: n.conv }).est));                  // maximum likelihood still applies
  refuse(() => P.fit(s.yi, s.vi, { conventional: [1, 0] }), /one entry per study/);
  refuse(() => P.fit(s.yi, s.vi, { conventional: s.conv.map(() => 2) }), /conventional \(1\) or replication \(0\)/);
  // without flags the engine is p-uniform*: every study truncated
  const all = P.fit(s.yi, s.vi, {}), same = P.fit(s.yi, s.vi, { conventional: s.conv.map(() => 1) });
  assert.equal(all.est, same.est); assert.equal(all.kconv, 7);
});
