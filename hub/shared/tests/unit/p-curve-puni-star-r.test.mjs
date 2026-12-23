// p-curve/puni-star.js (p-uniform*, maximum likelihood) against R: puniform 0.2.8 puni_star(method = "ML") and an
// independent maximisation of the same log-likelihood (p-curve/validate/puni-star-reference.R and .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const P = require(join(root, 'p-curve', 'puni-star.js'));
const ref = JSON.parse(readFileSync(join(root, 'p-curve', 'validate', 'puni-star-reference.json'), 'utf8'));
const sets = new Map(ref.sets.map((s) => [s.set, s]));
const key = (o) => `${o.set}/${o.side}/${o.alpha}`;
const exact = new Map(ref.exact.map((o) => [key(o), o]));
const num = (x) => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b, floor) => (a === b ? 0 : Math.abs(a - b) / Math.max(floor || 0, Math.abs(b)));
const unit = (s) => Math.sqrt(Math.max(...s.vi));
const fits = new Map();
const fit = (x, level = 0.95) => { const k = key(x) + '/' + level; if (!fits.has(k)) { const s = sets.get(x.set); fits.set(k, P.fit(s.yi, s.vi, { side: x.side, alpha: x.alpha, level })); } return fits.get(k); };

test('reference: 39 data sets, each with side right and left and alpha 0.05 and 0.10, puniform 0.2.8', () => {
  assert.equal(ref.sets.length, 39); assert.equal(ref.r.length, 156); assert.equal(ref.exact.length, 156); assert.equal(ref.points.length, 48);
  assert.match(ref.provenance.versions.puniform, /^0\.2\.8/);
  assert.equal(ref.r.filter((r) => r.error).length, 0);
  assert.equal(ref.exact.filter((x) => x.nomax).length, 2);
});

test('the log-likelihood equals R at fixed points (13 digits), including 300 studies and effects in the thousands', () => {
  let worst = 0;
  for (const q of ref.points) { const s = sets.get(q.set), M = P._prepare(s.yi, s.vi, {}); worst = Math.max(worst, rel(P._loglik(M, q.d, q.tau2, 0).f, q.ll)); }
  assert.ok(worst < 1e-13, String(worst));
});

test('the analytic gradient and Hessian agree with finite differences', () => {
  for (const name of ['bcg', 'sim6', 'two', 'all.significant']) {
    const s = sets.get(name), M = P._prepare(s.yi, s.vi, {}), d = 0.15, t = 0.04, h = 1e-5;
    const a = P._loglik(M, d, t, 2), f = (x, y) => P._loglik(M, x, y, 0).f, g = (x, y) => P._loglik(M, x, y, 1).g;
    const close = (u, v) => assert.ok(Math.abs(u - v) <= 1e-6 * (1 + Math.abs(v)), `${name}: ${u} vs ${v}`);
    close(a.g[0], (f(d + h, t) - f(d - h, t)) / (2 * h)); close(a.g[1], (f(d, t + h) - f(d, t - h)) / (2 * h));
    close(a.H[0][0], (g(d + h, t)[0] - g(d - h, t)[0]) / (2 * h)); close(a.H[0][1], (g(d, t + h)[0] - g(d, t - h)[0]) / (2 * h)); close(a.H[1][1], (g(d, t + h)[1] - g(d, t - h)[1]) / (2 * h));
  }
  // far tail: the hazard switches to a continued fraction at 25 standard deviations
  assert.ok(Math.abs(P._hazardUpper(25.000001) - P._hazardUpper(24.999999) - 2e-6) < 1e-8);   // slope 1, no jump
  assert.ok(Math.abs(P._logUpper(24.999999) - P._logUpper(25.000001)) < 1e-4);
});

test('estimates, log-likelihood and both likelihood-ratio tests equal the exact maximisation in R (154 fits)', () => {
  let n = 0; const worst = { ll: 0, est: 0, tau2: 0, L: 0, p: 0, score: 0 };
  for (const x of ref.exact) {
    if (x.nomax) continue;
    const s = sets.get(x.set), u = unit(s), r = fit(x), id = key(x); n++;
    assert.equal(r.k, x.k, id); assert.equal(r.ksig, x.ksig, id);
    assert.ok(r.logLik >= x.ll - 1e-10, `${id}: page below R by ${x.ll - r.logLik}`);
    worst.ll = Math.max(worst.ll, Math.abs(r.logLik - x.ll));
    // one fit lies on a nearly flat ridge (every study significant): its location is only determined to 5 digits
    const flat = id === 'no.maximum/right/0.1';
    assert.ok(rel(r.est, x.est, u) < (flat ? 1e-5 : 1e-7), `${id} est ${r.est} ${x.est}`); assert.ok(rel(r.tau2, x.tau2, u * u) < (flat ? 1e-5 : 1e-7), `${id} tau2 ${r.tau2} ${x.tau2}`);
    if (!flat) { worst.est = Math.max(worst.est, rel(r.est, x.est, u)); worst.tau2 = Math.max(worst.tau2, rel(r.tau2, x.tau2, u * u)); }
    assert.equal(r.tau2 === 0, x.tau2 === 0, id);
    worst.L = Math.max(worst.L, Math.abs(r.L0 - x['L.0']), Math.abs(r.Lhet - x['L.het']), Math.abs(r.logLik0 - x.ll0), Math.abs(r.logLikNoHet - x.llNoHet));
    worst.p = Math.max(worst.p, rel(r.p0, x['pval.0']), rel(r.pHet, x['pval.het']));
    worst.score = Math.max(worst.score, r.tau2 > 0 ? Math.abs(r.score[1]) * u * u : 0, r.tau2 > 0 || Math.abs(r.score[0]) * u < 1e-6 ? Math.abs(r.score[0]) * u : 0);
  }
  assert.equal(n, 154);
  assert.ok(worst.ll < 1e-12, `ll ${worst.ll}`); assert.ok(worst.est < 5e-8, `est ${worst.est}`); assert.ok(worst.tau2 < 5e-8, `tau2 ${worst.tau2}`);
  assert.ok(worst.L < 2e-12, `L ${worst.L}`); assert.ok(worst.p < 1e-11, `p ${worst.p}`);
  assert.ok(worst.score < 5e-6, `score ${worst.score}`);                 // the reported point is stationary
});

test('profile-likelihood limits at 95% and 80% equal R to 10 digits; unbounded intervals are the same ones', () => {
  let n = 0, unbounded = 0, worst = 0;
  for (const x of ref.exact) {
    if (x.nomax) continue;
    const s = sets.get(x.set), u = unit(s), id = key(x);
    for (const [level, tag] of [[0.95, '95'], [0.8, '80']]) {
      const r = fit(x, level);
      for (const [a, b, sc] of [['lower', 'lb', u], ['upper', 'ub', u], ['tau2Lower', 'tau2.lb', u * u], ['tau2Upper', 'tau2.ub', u * u]]) {
        const e = num(x[b + tag]); n++;
        if (!Number.isFinite(e)) { assert.equal(r[a], e, `${id} ${a} ${level}`); unbounded++; continue; }
        assert.ok(Number.isFinite(r[a]), `${id} ${a} ${level}: page unbounded, R ${e}`);
        worst = Math.max(worst, rel(r[a], e, sc));
        assert.ok(rel(r[a], e, sc) < 1e-10, `${id} ${a} ${level}: ${r[a]} vs ${e}`);
      }
      assert.ok(r.lower <= r.est && r.est <= r.upper && r.tau2Lower <= r.tau2 && r.tau2 <= r.tau2Upper, id);
    }
  }
  assert.equal(n, 1232); assert.equal(unbounded, 36);
  assert.ok(worst < 1e-10, String(worst));
});

test('no finite maximum: the page refuses where R\'s exact search finds the likelihood still rising; puni_star returns numbers', () => {
  const bad = ref.exact.filter((x) => x.nomax);
  assert.deepEqual(bad.map(key), ['normand1999/right/0.1', 'no.maximum/right/0.05']);
  for (const x of bad) {
    const s = sets.get(x.set);
    assert.throws(() => P.fit(s.yi, s.vi, { side: x.side, alpha: x.alpha }), (e) => e.refusal === true && /no finite maximum-likelihood estimate/.test(e.message));
    assert.ok(x.ll < x.sup && x.sup - x.ll < 1e-3);                       // R's search climbs towards the supremum without reaching it
  }
  const r = ref.r.find((q) => key(q) === 'no.maximum/right/0.05');
  assert.ok(r.est < -8000 && r.tau2 > 2800 && r.convergence === 0 && !r.warnings);   // "converged", no warning
  const m = sets.get('no.maximum'), M = P._prepare(m.yi, m.vi, {});
  // the profile rises towards sup = k log(k / gap) - k as the effect goes to minus infinity
  let last = -Infinity;
  for (const d of [-10, -100, -1000, -10000]) {
    let best = -Infinity; for (let q = -2; q < 6; q += 0.002) best = Math.max(best, P._loglik(M, d, Math.pow(10, q), 0).f);
    assert.ok(best > last && best < M.ridge.sup, `${d} ${best}`); last = best;
  }
  assert.ok(M.ridge.sup - last < 2e-4);
});

test('puni_star as shipped: agrees to its own tolerance on standardised scales, and where it does not the page is at the higher likelihood', () => {
  const count = { compared: 0, limitsCompared: 0, belowMax: 0, naLimit: 0, naWhereFinite: 0, finiteWhereUnbounded: 0, testOff: 0, warned: 0 };
  const offScale = new Set(['tiny.scale', 'large.scale', 'normand1999']);   // effects in thousandths, thousands, and days of stay
  for (const r of ref.r) {
    const x = exact.get(key(r)), s = sets.get(r.set), u = unit(s), id = key(r);
    if (r.warnings) count.warned++;
    if (x.nomax) continue;
    const p = fit(x);
    assert.ok(p.logLik >= r.ll - 1e-10, `${id}: page below puni_star`);
    if (p.logLik - r.ll > 1e-6) count.belowMax++;
    for (const [a, b] of [['ci.lb', 'lower'], ['ci.ub', 'upper'], ['tau2.lb', 'tau2Lower'], ['tau2.ub', 'tau2Upper']]) {
      if (r[a] === null) { count.naLimit++; if (Number.isFinite(p[b])) count.naWhereFinite++; }
      else if (!Number.isFinite(p[b])) count.finiteWhereUnbounded++;
    }
    if (Math.abs(r['L.0'] - p.L0) > 1e-3 || Math.abs(r['L.het'] - p.Lhet) > 1e-3) count.testOff++;
    if (offScale.has(r.set)) continue;
    // standardised scales: puni_star's optimiser and searches stop at about 1e-4
    count.compared++;
    assert.ok(Math.abs(r.est - p.est) < (id === 'no.maximum/right/0.1' ? 0.05 : 1e-4), `${id} est ${r.est} ${p.est}`);
    assert.ok(Math.abs(r.tau2 - p.tau2) < (id === 'no.maximum/right/0.1' ? 0.02 : 1e-4), `${id} tau2 ${r.tau2} ${p.tau2}`);
    assert.ok(Math.abs(r['L.0'] - p.L0) < 5e-5 && Math.abs(r['L.het'] - p.Lhet) < 5e-5, `${id} tests`);
    for (const [a, b] of [['ci.lb', 'lower'], ['ci.ub', 'upper']]) if (r[a] !== null && Number.isFinite(p[b])) { count.limitsCompared++; assert.ok(Math.abs(r[a] - p[b]) < 5e-4, `${id} ${a} ${r[a]} ${p[b]}`); }
  }
  // tiny.scale: L-BFGS-B does not move from its start, so all four analyses report the same estimate, up to 1.09 below the maximum
  const tiny = ref.r.filter((r) => r.set === 'tiny.scale');
  assert.equal(new Set(tiny.map((r) => r.est)).size, 1); assert.equal(tiny.filter((r) => /Convergence code is non-zero/.test(r.warnings || '')).length, 4);
  const worstTiny = Math.max(...tiny.map((r) => exact.get(key(r)).ll - r.ll)); assert.ok(worstTiny > 1.08 && worstTiny < 1.1, String(worstTiny));
  // normand1999 (mean difference in days): the likelihood-ratio test of no effect is 177 where the exact statistic is 1.71,
  // because the search for tau stops at 2
  const nd = ref.r.find((r) => key(r) === 'normand1999/right/0.05'), ndx = exact.get('normand1999/right/0.05');
  assert.ok(nd['L.0'] > 177 && nd['L.0'] < 177.1 && Math.abs(ndx['L.0'] - 1.7133) < 1e-4 && Math.abs(fit(ndx).L0 - ndx['L.0']) < 1e-10);
  // every study significant: puni_star prints a finite upper limit for tau2 where the confidence set has none
  const tw = ref.r.find((r) => key(r) === 'two/right/0.05'); assert.ok(Math.abs(tw['tau2.ub'] - 0.8284) < 1e-3 && tw['ci.lb'] === null);
  assert.equal(fit(exact.get('two/right/0.05')).tau2Upper, Infinity);
  // 143 analyses on standardised scales compared; puni_star's reported point is more than 1e-6 below the maximum in 4 (tiny.scale); it
  // returns NA for 46 limits, 29 of them where the exact limit is finite, prints 5 finite limits where the confidence set
  // is unbounded, and 11 analyses have a likelihood-ratio statistic that is off by more than 0.001 (off-scale sets).
  assert.deepEqual(count, { compared: 143, limitsCompared: 274, belowMax: 4, naLimit: 46, naWhereFinite: 29, finiteWhereUnbounded: 5, testOff: 11, warned: 5 });
});

test('side, scale and input checks', () => {
  const s = sets.get('sim6'), a = P.fit(s.yi, s.vi, { side: 'right' }), b = P.fit(s.yi.map((y) => -y), s.vi, { side: 'left' });
  assert.ok(Math.abs(a.est + b.est) < 1e-12 && Math.abs(a.lower + b.upper) < 1e-12 && Math.abs(a.upper + b.lower) < 1e-12 && Math.abs(a.tau2 - b.tau2) < 1e-14 && Math.abs(a.L0 - b.L0) < 1e-12);
  for (const c of [0.001, 1000]) {                                        // the estimate follows the unit of the effects
    const r = P.fit(s.yi.map((y) => c * y), s.vi.map((v) => c * c * v), {});
    assert.ok(rel(r.est / c, a.est) < 1e-9 && rel(r.lower / c, a.lower) < 1e-9 && rel(r.upper / c, a.upper) < 1e-9 && rel(r.tau2 / (c * c), a.tau2) < 1e-8 && rel(r.tau2Upper / (c * c), a.tau2Upper) < 1e-8 && Math.abs(r.L0 - a.L0) < 1e-9 && Math.abs(r.Lhet - a.Lhet) < 1e-9, String(c));
  }
  const wide = P.fit(s.yi, s.vi, { level: 0.99 }); assert.ok(wide.lower < a.lower && wide.upper > a.upper && wide.est === a.est);
  for (const [args, re] of [[[[0.1], [0.01], {}], /At least 2 studies/], [[[0.1, 0.2], [0.01], {}], /same length/], [[[0.1, 0.2], [0.01, 0], {}], /Study 2/], [[[0.1, NaN], [0.01, 0.02], {}], /Study 2/],
    [[[0.1, 0.2], [0.01, 0.02], { side: 'both' }], /side/], [[[0.1, 0.2], [0.01, 0.02], { alpha: 5 }], /significance level/], [[[0.1, 0.2], [0.01, 0.02], { level: 95 }], /confidence level/]]) {
    assert.throws(() => P.fit(...args), (e) => e.refusal === true && re.test(e.message), String(re));
  }
  assert.match(P.rScript({ side: 'left', alpha: 0.1 }), /puni_star\(yi = yi, vi = vi, side = "left", alpha = 0\.1, method = "ML"\)/);
  const csv = P.toCSV(a).trim().split(/\r?\n/);
  assert.equal(csv[0], 'quantity,estimate,lower,upper,statistic,p'); assert.equal(csv[1].split(',')[1], String(a.est)); assert.equal(csv[2].split(',')[3], String(a.tau2Upper));
  assert.equal(P.toCSV(fit(exact.get('two/right/0.05'))).split(/\r?\n/)[1].split(',')[2], '-Inf');
});

// No study significant, so the log-likelihood has a ridge (limit sup = k log(k / gap) - k as the effect and tau2 go to
// infinity together). With 12 studies at alpha 0.2 the old code reported effect 9,782,997, tau2 774,593: its log-likelihood
// (18.432735823) lay above the ridge limit (18.432735784) by 3.9e-8, which is rounding of terms of size 1e7, not a maximum.
test('a log-likelihood above the ridge limit by rounding only is the ridge: no finite maximum, refused', () => {
  const yi = [0.5022, 0.6598, 0.5472, 0.6718, 0.48, 0.4517, 0.5372, 0.1833, 0.4633, 0.4159, 0.6486, 0.5854];
  const vi = [0.2217, 0.2943, 0.2344, 0.2893, 0.2465, 0.1655, 0.2197, 0.0407, 0.2275, 0.153, 0.2665, 0.2959];
  assert.throws(() => P.fit(yi, vi, { side: 'right', alpha: 0.2 }), (e) => e.refusal === true && /no finite maximum-likelihood estimate/.test(e.message));
});

// A genuine finite maximum close to the ridge (12 studies, none significant at 0.2): its log-likelihood is 7.7e-7 above
// the ridge limit with terms of size 3e4, far more than rounding, so it is kept.
test('a maximum far above rounding noise is still reported, even when it is far out and close to the ridge', () => {
  const yi = [0.6487, 0.4987, 0.1704, 0.1591, 0.2603, 0.1991, 0.2416, 0.1101, 0.0821, 0.0917, 0.5346, 0.1321];
  const vi = [0.3016, 0.1999, 0.0817, 0.0436, 0.1029, 0.034, 0.0851, 0.1596, 0.1048, 0.0733, 0.1999, 0.0242];
  const r = P.fit(yi, vi, { side: 'right', alpha: 0.2 });
  assert.ok(r.est > 800 && r.est < 900, String(r.est)); assert.ok(r.tau2 > 100, String(r.tau2));
});

// R's puni_star (puniform 0.2.8) prints numbers on such data (effect 9740.04, tau2 1338.5, p 0.0019, NA limits) although
// no finite maximum exists; the refusal says so, so a user comparing with R is not left wondering.
test('the refusal tells the user that puni_star prints numbers here although no finite maximum exists', () => {
  const yi = [0.5022, 0.6598, 0.5472, 0.6718, 0.48, 0.4517, 0.5372, 0.1833, 0.4633, 0.4159, 0.6486, 0.5854];
  const vi = [0.2217, 0.2943, 0.2344, 0.2893, 0.2465, 0.1655, 0.2197, 0.0407, 0.2275, 0.153, 0.2665, 0.2959];
  assert.throws(() => P.fit(yi, vi, { side: 'right', alpha: 0.2 }), (e) => e.refusal === true && /puni_star/.test(e.message) && /prints a number/.test(e.message) && /9740/.test(e.message));
});
