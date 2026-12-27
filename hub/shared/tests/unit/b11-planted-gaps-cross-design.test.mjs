// B11 planted-change run of 26 Dec 2026: gaps shown by the rerun on shared/cross-design.js.
// References are written here from the stated formulas (own DerSimonian-Laird, own GLS combination, own leave-one-out rule).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/cross-design.js');
const Z975 = 1.959963984540054;
const near = (a, b, tol = 1e-10) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
function dl(y, v) { const k = y.length; if (k < 2) return 0; const w = v.map(x => 1 / x), sw = w.reduce((a, b) => a + b), mu = w.reduce((a, b, i) => a + b * y[i], 0) / sw; const Q = w.reduce((a, b, i) => a + b * (y[i] - mu) ** 2, 0); const sw2 = w.reduce((a, b) => a + b * b, 0); return Math.max(0, (Q - (k - 1)) / (sw - sw2 / sw)); }
function pool(y, v, t2) { const w = v.map(x => 1 / (x + t2)), sw = w.reduce((a, b) => a + b); return { mu: w.reduce((a, b, i) => a + b * y[i], 0) / sw, se: Math.sqrt(1 / sw) }; }
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
function rows(seed, kr, ko, het = 0.05) { const r = rng(seed), out = []; for (let i = 0; i < kr; i++) out.push({ yi: -0.3 + (r() - 0.5) * 2 * het ** 0.5 * 2, vi: 0.01 + r() * 0.05, design: 'rct' }); for (let i = 0; i < ko; i++) out.push({ yi: -0.1 + (r() - 0.5) * 0.5, vi: 0.005 + r() * 0.03, design: 'obs' }); return out; }
const split = (rs, d) => rs.filter(r => r.design === d);

test('design bias with an informative prior = the GLS combination of the RCT pool and the bias-corrected observational pool', () => {
  let n = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const rs = rows(seed, 2 + (seed % 6), 1 + (seed % 7)), R = split(rs, 'rct'), O = split(rs, 'obs');
    for (const prior of [{ mean: 0.1, sd: 0.2 }, { mean: -0.05, sd: 0, sigma2: 0.01 }, { mean: 0, sd: 1, sigma2: 0 }]) {
      const t2 = dl(R.map(r => r.yi), R.map(r => r.vi)), pR = pool(R.map(r => r.yi), R.map(r => r.vi), 0 + t2);
      const yO = O.map(r => r.yi), vO = O.map(r => r.vi + t2), bv = prior.sigma2 != null ? prior.sigma2 : dl(yO, vO), pO = pool(yO, vO, bv);
      const varO = pO.se ** 2 + prior.sd ** 2, wR = 1 / pR.se ** 2, wO = 1 / varO, muO = pO.mu - prior.mean, mu = (wR * pR.mu + wO * muO) / (wR + wO), se = Math.sqrt(1 / (wR + wO));
      const f = E.fit_designBiasPrior(rs, prior);
      assert.ok(near(f.mu, mu) && near(f.sePost, se) && near(f.ci_lo, mu - Z975 * se) && near(f.ci_hi, mu + Z975 * se), `seed ${seed}`);
      assert.ok(near(f.obs_share, wO / (wR + wO)) && near(f.biasVar, bv) && near(f.tau2, t2) && near(f.mu_rct, pR.mu) && near(f.se_rct, pR.se) && near(f.mu_obs_corrected, muO) && near(f.se_obs_corrected, Math.sqrt(varO)));
      assert.equal(f.k_rct, R.length); assert.equal(f.k_obs, O.length); n++;
    }
    // no observational studies: RCT pool with its limits, share 0, and a warning
    const z = E.fit_designBiasPrior(R, { mean: 0.1, sd: 0.2 }), t2 = dl(R.map(r => r.yi), R.map(r => r.vi)), pR = pool(R.map(r => r.yi), R.map(r => r.vi), t2);
    assert.ok(near(z.mu, pR.mu) && near(z.sePost, pR.se) && near(z.ci_lo, pR.mu - Z975 * pR.se) && near(z.ci_hi, pR.mu + Z975 * pR.se)); assert.equal(z.obs_share, 0); assert.equal(z.biasVar, null); assert.match(z.warning, /No observational studies/);
  }
  assert.ok(n >= 200);
  const rs = rows(5, 4, 4);
  for (const bad of [null, {}, { mean: 0 }, { mean: 0, sd: -1 }, { mean: NaN, sd: 1 }, { mean: 0, sd: Infinity }]) { const f = E.fit_designBiasPrior(rs, bad); assert.equal(f.mu, null); assert.match(f.warning, /needs a mean and an SD >= 0/); }
  for (const bad of [-1, NaN, Infinity]) assert.match(E.fit_designBiasPrior(rs, { mean: 0, sd: 1, sigma2: bad }).warning, /bias variance must be a number >= 0/);
  assert.match(E.fit_designBiasPrior(split(rs, 'obs'), { mean: 0, sd: 1 }).warning, /No RCTs/);
  assert.equal(E.fit_designBiasPrior(rs, { mean: 0, sd: 0 }).mu !== null, true); // sd = 0 is allowed
  assert.equal(E.fit_designBiasPrior(rs, { mean: 0, sd: 1, sigma2: 0 }).prior.sigma2, 0);
});

test('fitAll: alpha defaults to 0.5, a value outside [0, 1] or not a number falls back to 0.5, 0 and 1 are kept; biasPrior is optional', () => {
  const rs = rows(9, 4, 4);
  const a = E.fitAll(rs), b = E.fitAll(rs, { alpha: 0.5 });
  assert.equal(a.powerPrior.alpha, 0.5); assert.deepEqual(a.powerPrior, b.powerPrior); assert.equal(a.designBiasPrior, undefined);
  for (const bad of [-0.1, 1.0001, 2, NaN, 'x']) assert.deepEqual(E.fit_powerPrior(rs, bad), E.fit_powerPrior(rs, 0.5), String(bad));
  assert.equal(E.fit_powerPrior(rs, 0).alpha, 0); assert.equal(E.fit_powerPrior(rs, 1).alpha, 1);
  assert.ok(near(E.fit_powerPrior(rs, 1).mu, E.fit_naive(rs).mu)); assert.ok(near(E.fit_powerPrior(rs, 0).mu, E.fit_designBias(rs).mu));
  assert.equal(E.fitAll(rs, { biasPrior: { mean: 0, sd: 1 } }).designBiasPrior.method, 'DESIGN_BIAS_PRIOR');
  assert.equal(E.fitAll(rs, { alpha: 0 }).powerPrior.alpha, 0);
});

test('power prior: the "fewer than two RCTs" warning appears exactly for 0 < alpha < 1, k_rct < 2, k_obs > 0', () => {
  const has = (kr, ko, a) => /Fewer than two RCTs/.test(E.fit_powerPrior(rows(3, kr, ko), a).warning || '');
  for (const kr of [0, 1]) { assert.ok(has(kr, 3, 0.5), `k_rct ${kr}`); assert.ok(has(kr, 1, 0.01)); assert.ok(has(kr, 3, 0.99)); assert.ok(!has(kr, 3, 1)); assert.ok(!has(kr, 3, 0)); }
  assert.ok(!has(2, 3, 0.5)); assert.ok(!has(5, 3, 0.5)); assert.ok(!has(1, 0, 0.5)); assert.ok(!has(0, 0, 0.5));
});

test('weighted tau2 at 0 < alpha < 1 = generalised-Q moment estimate (an independent formula), including tau2 = 0 and one RCT', () => {
  function gq(y, v, a) { const w = v.map((x, i) => a[i] / x), sw = w.reduce((p, q) => p + q); if (!(sw > 0)) return 0; const mu = w.reduce((p, q, i) => p + q * y[i], 0) / sw, Q = w.reduce((p, q, i) => p + q * (y[i] - mu) ** 2, 0), swv = w.reduce((p, q, i) => p + q * v[i], 0), s2v = w.reduce((p, q, i) => p + q * q * v[i], 0), s2 = w.reduce((p, q) => p + q * q, 0); const den = sw - s2 / sw; if (den <= 1e-12 * sw) return 0; return Math.max(0, (Q - (swv - s2v / sw)) / den); }
  let pos = 0, zero = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const rs = rows(seed, seed % 5, 1 + (seed % 6), seed % 3 ? 0.05 : 0.0001), al = [0.1, 0.5, 0.9][seed % 3];
    const f = E.fit_powerPrior(rs, al), t2 = gq(rs.map(r => r.yi), rs.map(r => r.vi), rs.map(r => r.design === 'obs' ? al : 1));
    assert.ok(near(f.tau2, t2, 1e-9), `seed ${seed}: ${f.tau2} vs ${t2}`); t2 > 0 ? pos++ : zero++;
    const p = pool(rs.map(r => r.yi), rs.map(r => r.vi), t2), w = rs.map(r => (r.design === 'obs' ? al : 1) / (r.vi + t2)), sw = w.reduce((a, b) => a + b);
    assert.ok(near(f.mu, w.reduce((a, b, i) => a + b * rs[i].yi, 0) / sw, 1e-9) && near(f.sePost, Math.sqrt(1 / sw), 1e-9));
  }
  assert.ok(pos > 30 && zero > 10, `${pos} ${zero}`);
});

test('DL tau2 for large and small variance scales (no absolute cutoff) and the guards', () => {
  for (const sc of [1e-8, 1e-3, 1, 1e4, 1e10, 1e14]) {
    const y = [0, 1, 2, 3.5, -1].map(x => x * Math.sqrt(sc)), v = [0.3, 0.2, 0.5, 0.1, 0.4].map(x => x * sc);
    assert.ok(near(E._tau2_DL(y, v) / sc, dl(y.map(x => x / Math.sqrt(sc)), v.map(x => x / sc)), 1e-8), `scale ${sc}`);
  }
  assert.equal(E._tau2_DL([1], [1]), 0); assert.equal(E._tau2_DL([], []), 0);
  assert.equal(E._ivPool([], [], 0).mu, null); assert.match(E._ivPool([], [], 0).warning, /no poolable/);
  const p = E._ivPool([1, 2], [1, 1], 0); assert.ok(near(p.mu, 1.5) && near(p.se, Math.sqrt(0.5)));
  // identical effects with equal variances: tau2 0, not NaN
  assert.equal(E._tau2_DL([0.2, 0.2, 0.2], [0.1, 0.1, 0.1]), 0);
});

test('stability flag: levels, MIN_OBS = 5, leave-one-out ranges and the two instability reasons follow the stated rules', () => {
  assert.equal(E.MIN_OBS, 5);
  const lv = { none: 0, 'not-estimable': 0, unstable: 0, ok: 0 }; let moved = 0, zeroSwitch = 0;
  for (let seed = 1; seed <= 250; seed++) {
    const rs = rows(seed, 3 + (seed % 4), seed % 9, 0.03), R = split(rs, 'rct'), O = split(rs, 'obs'), k = O.length;
    const f = E.fit_designBias(rs).stability, t2 = dl(R.map(r => r.yi), R.map(r => r.vi)), pR = pool(R.map(r => r.yi), R.map(r => r.vi), t2);
    if (k === 0) { assert.deepEqual([f.level, f.unstable, f.k_obs, f.loo, f.reasons.length, f.min_obs], ['none', false, 0, null, 0, 5]); lv.none++; continue; }
    const yO = O.map(r => r.yi), vO = O.map(r => r.vi + t2), bv = dl(yO, vO), pO = pool(yO, vO, bv), delta = pO.mu - pR.mu, dSE = Math.sqrt(pO.se ** 2 + pR.se ** 2);
    let level = 'ok', nReasons = 0;
    if (k < 2) { level = 'not-estimable'; nReasons++; } else if (k < 5) { level = 'unstable'; nReasons++; }
    if (k >= 2) {
      const bvs = [], ds = [];
      for (let j = 0; j < k; j++) { const y2 = yO.filter((_, i) => i !== j), v2 = vO.filter((_, i) => i !== j), b2 = dl(y2, v2); bvs.push(b2); ds.push(pool(y2, v2, b2).mu - pR.mu); }
      assert.ok(near(f.loo.biasVar[0], Math.min(...bvs)) && near(f.loo.biasVar[1], Math.max(...bvs)) && near(f.loo.deltaObs[0], Math.min(...ds)) && near(f.loo.deltaObs[1], Math.max(...ds)), `seed ${seed}`);
      if (ds.some(d => Math.abs(d - delta) > dSE)) { if (level === 'ok') level = 'unstable'; nReasons++; moved++; }
      const z = bvs.concat([bv]); if (Math.min(...z) === 0 && Math.max(...z) > 0) { if (level === 'ok') level = 'unstable'; nReasons++; zeroSwitch++; }
    } else assert.equal(f.loo, null);
    assert.equal(f.level, level, `seed ${seed} k_obs ${k}`); assert.equal(f.unstable, level !== 'ok'); assert.equal(f.reasons.length, nReasons, `seed ${seed}: ${f.reasons}`); lv[level]++;
    if (k >= 2 && k < 5) assert.match(f.reasons[0], new RegExp(`only ${k} observational studies.*${k - 1} degree${k === 2 ? '' : 's'} of freedom`));
    assert.equal(f.k_obs, k);
  }
  assert.ok(lv.ok > 15 && lv.unstable > 40 && lv['not-estimable'] > 10 && moved > 5 && zeroSwitch > 3, JSON.stringify({ lv, moved, zeroSwitch }));
});

// ---- added after the second look at the survivors (26 Dec 2026) ----
test('no observational studies: no bias estimate (null), bias variance 0, no stability flag', () => {
  const R = split(rows(4, 5, 0), 'rct'), f = E.fit_designBias(R);
  assert.equal(f.deltaObs, null); assert.equal(f.deltaSE, null); assert.strictEqual(f.biasVar, 0); assert.equal(f.k_obs, 0); assert.equal(f.stability.level, 'none');
});

test('tau2 does not lose precision for effects far from zero (centred sums of squares, 1e7 offset)', () => {
  const base = rows(8, 6, 0, 0.1), shift = 1e7;
  const t0 = E._tau2_DL(base.map(r => r.yi), base.map(r => r.vi)), t1 = E._tau2_DL(base.map(r => r.yi + shift), base.map(r => r.vi));
  assert.ok(t0 > 0.001 && Math.abs(t1 - t0) < 1e-6 * t0, `${t0} vs ${t1}`);
  const mix = rows(8, 3, 4, 0.1), s0 = E.fit_powerPrior(mix, 0.3), s1 = E.fit_powerPrior(mix.map(r => ({ ...r, yi: r.yi + shift })), 0.3);
  assert.ok(s0.tau2 > 0 && Math.abs(s1.tau2 - s0.tau2) < 1e-6 * s0.tau2, `${s0.tau2} vs ${s1.tau2}`);
});

test('empty input and all-observational at alpha 0: no estimate, tau2 reported as 0, a warning', () => {
  for (const f of [E.fit_powerPrior([], 0.5), E.fit_powerPrior(rows(2, 0, 3), 0), E.fitAll([], {}).powerPrior]) {
    assert.equal(f.mu, null); assert.equal(f.sePost, null); assert.strictEqual(f.tau2, 0); assert.match(f.warning, /no poolable studies/);
  }
  assert.equal(E.fit_naive([]).mu, null); assert.strictEqual(E.fit_naive([]).tau2, 0);
  assert.equal(E.fit_designBias([]).mu, null);
});
