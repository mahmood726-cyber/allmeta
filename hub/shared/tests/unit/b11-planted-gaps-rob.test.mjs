// B11 planted-change run of 26 Dec 2026 (validation/series-b10-b12): checks that close the gaps the 777-site rerun showed on
// shared/living-rob-pool.js. References are written here from the stated formulas, not taken from the page's own helpers
// (own Paule-Mandel solver, own t quantile from the incomplete beta function, own Lan-DeMets O'Brien-Fleming first look).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/living-rob-pool.js');
const SM = require('../../../../shared/sequential-ma.js');

// ---- independent references ----
const Z975 = 1.959963984540054;
function lbeta(a, b) { return lgam(a) + lgam(b) - lgam(a + b); }
function lgam(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const v of c) s += v / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
function betacf(a, b, x) { let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d; for (let m = 1; m <= 500; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; } return h; }
function ibeta(x, a, b) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(a * Math.log(x) + b * Math.log(1 - x) - lbeta(a, b)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
const tcdf = (t, df) => { const x = df / (df + t * t), p = 0.5 * ibeta(x, df / 2, 0.5); return t > 0 ? 1 - p : p; };
function qt975(df) { let lo = 0, hi = 1e3; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (tcdf(m, df) < 0.975) lo = m; else hi = m; } return (lo + hi) / 2; }
function tau2PM(y, v) { // Paule-Mandel: Q(tau2) = k - 1
  const k = y.length, Q = t => { const w = v.map(x => 1 / (x + t)), sw = w.reduce((a, b) => a + b), mu = w.reduce((a, b, i) => a + b * y[i], 0) / sw; return w.reduce((a, b, i) => a + b * (y[i] - mu) ** 2, 0); };
  if (Q(0) <= k - 1) return 0; let lo = 0, hi = 1; while (Q(hi) > k - 1) hi *= 2; for (let i = 0; i < 300; i++) { const m = (lo + hi) / 2; if (Q(m) > k - 1) lo = m; else hi = m; } return (lo + hi) / 2;
}
function pgam(a, x) { let sum = 1 / a, term = sum; for (let n = 1; n < 500; n++) { term *= x / (a + n); sum += term; if (Math.abs(term) < 1e-17 * Math.abs(sum)) break; } return sum * Math.exp(-x + a * Math.log(x) - lgam(a)); }
const pnorm = z => z === 0 ? 0.5 : (z > 0 ? 0.5 + 0.5 * pgam(0.5, z * z / 2) : 0.5 - 0.5 * pgam(0.5, z * z / 2));
const qnorm = p => { let lo = -40, hi = 40; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (pnorm(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
const BIAS = M.DEFAULT_BIAS_MAP;
function refPool(rows, asOf, scale = 1, map = BIAS) {
  const t = new Date(asOf).getTime();
  const el = rows.filter(r => new Date(r.published_date).getTime() <= t);
  const prep = [];
  for (const r of el) {
    let latest = null; for (const h of r.rob_history) if (new Date(h.date).getTime() <= t && (!latest || new Date(h.date).getTime() > new Date(latest.date).getTime())) latest = h;
    const b = latest ? (map[latest.rob.toLowerCase().trim().replace(/[\s_]+/g, '-').replace(/-risk(-of-bias)?$/, '')] ?? 0) * scale : 0;
    if (b >= 1) continue; prep.push({ y: r.yi, v: r.vi, b });
  }
  if (prep.length < 2) return null;
  const tau2 = tau2PM(prep.map(p => p.y), prep.map(p => p.v));
  let sw = 0, swy = 0, s2 = 0; for (const p of prep) { const w = (1 - p.b) / (p.v + tau2); sw += w; swy += w * p.y; s2 += w * w * (p.v + tau2); }
  const mu = swy / sw, se = Math.sqrt(s2) / sw;
  return { mu, se, tau2, k: prep.length, lo: mu - Z975 * se, hi: mu + Z975 * se };
}
// seeded rows
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
const ROBS = ['low', 'Some concerns', 'high', 'very-high', 'moderate', 'Serious', 'unclear', 'critical'];
function makeRows(seed, k, effect = -0.3) {
  const r = rng(seed), rows = [];
  for (let i = 0; i < k; i++) {
    const pub = new Date(Date.UTC(2018, 0, 1) + Math.floor(r() * 900) * 864e5).toISOString().slice(0, 10);
    const h = []; const nh = 1 + Math.floor(r() * 3);
    for (let j = 0; j < nh; j++) h.push({ date: new Date(Date.UTC(2018, 0, 1) + Math.floor(r() * 1400) * 864e5).toISOString().slice(0, 10), rob: ROBS[Math.floor(r() * ROBS.length)] });
    rows.push({ yi: effect + (r() - 0.5) * 0.8, vi: 0.01 + r() * 0.08, published_date: pub, rob_history: h });
  }
  return rows;
}
const LATE = '2022-12-31';

test('pool at a snapshot equals the independent PM re-pool; prediction interval = mu +/- qt(.975, k-1) * sqrt(tau2 + se^2)', () => {
  let n = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rows = makeRows(seed, 4 + (seed % 9));
    for (const d of ['2019-06-30', '2020-12-31', LATE]) {
      const got = M.poolOverTime(rows, [d])[0], ref = refPool(rows, d);
      if (!ref) { assert.ok(!Number.isFinite(got.mu)); continue; }
      assert.ok(Math.abs(got.mu - ref.mu) < 1e-9 && Math.abs(got.se - ref.se) < 1e-9 && Math.abs(got.tau2 - ref.tau2) < 1e-7, `seed ${seed} ${d}`);
      if (ref.k >= 3) {
        const q = qt975(ref.k - 1), half = q * Math.sqrt(ref.tau2 + ref.se * ref.se);
        assert.ok(Math.abs(got.pi_lo - (ref.mu - half)) < 1e-6 && Math.abs(got.pi_hi - (ref.mu + half)) < 1e-6, `PI seed ${seed} ${d}: ${got.pi_lo} ${got.pi_hi} vs ${ref.mu - half} ${ref.mu + half}`);
      }
      n++;
    }
  }
  assert.ok(n > 100, String(n));
});

test('rating on the snapshot date counts; a tie keeps the first rating; unknown rating = bias 0; exclusion reports k = 0', () => {
  const asOf = '2021-01-01';
  const h = [{ date: '2021-01-01', rob: 'high' }, { date: '2021-01-01', rob: 'low' }, { date: '2021-01-02', rob: 'low' }];
  assert.equal(M._latestRobAsOf(h, asOf).rob, 'high');
  assert.equal(M._latestRobAsOf([{ date: '2021-01-02', rob: 'low' }], asOf), null);
  assert.equal(M.biasFromRob('not a rating'), 0);
  assert.equal(M.biasFromRob('Some concerns'), 0.25);
  assert.equal(M.biasFromRob('High risk of bias'), 0.5);
  // two studies, both at a bias of 1 (custom map): no study remains
  const rows = [0, 1].map(i => ({ yi: -0.2 - i * 0.1, vi: 0.05, published_date: '2020-01-01', rob_history: [{ date: '2020-02-01', rob: 'high' }] }));
  const s = M.poolOverTime(rows, [asOf], { biasMap: { high: 1 } })[0];
  assert.equal(s.k, 0); assert.ok(Number.isNaN(s.mu)); assert.match(s.warning, /no studies remain/);
  // one study excluded of three: k = 2 pooled
  const rows3 = [0, 1, 2].map(i => ({ yi: -0.2 - i * 0.1, vi: 0.05, published_date: '2020-01-01', rob_history: [{ date: '2020-02-01', rob: i === 0 ? 'high' : 'low' }] }));
  const s3 = M.poolOverTime(rows3, [asOf], { biasMap: { high: 1, low: 0 } })[0];
  assert.equal(s3.k, 2); assert.equal(s3.k_eligible, 3);
  // fewer than 2 studies published
  const s1 = M.poolOverTime(rows, ['2019-01-01'])[0]; assert.equal(s1.k_eligible, 0); assert.match(s1.warning, /fewer than 2/);
});

test('drift: first snapshot 0, then differences, null next to a snapshot without an estimate', () => {
  const rows = makeRows(7, 8);
  const ser = M.poolOverTime(rows, ['2017-12-31', '2019-06-30', '2020-12-31', LATE]);
  assert.equal(ser[0].drift_vs_prev, 0);
  for (let i = 1; i < ser.length; i++) {
    if (Number.isFinite(ser[i].mu) && Number.isFinite(ser[i - 1].mu)) assert.ok(Math.abs(ser[i].drift_vs_prev - (ser[i].mu - ser[i - 1].mu)) < 1e-12);
    else assert.equal(ser[i].drift_vs_prev, null);
  }
  assert.ok(ser.some(s => !Number.isFinite(s.mu)), 'the series needs an early snapshot without an estimate');
});

test('defaultSnapshots: 90-day grid from the first to the last date, last date always included, own interval honoured', () => {
  const rows = [{ yi: 0, vi: 1, published_date: '2020-01-01', rob_history: [{ date: '2020-04-01', rob: 'low' }] }];
  const d = M.defaultSnapshots(rows);
  assert.deepEqual(d, ['2020-01-01', '2020-03-31', '2020-04-01']);
  assert.deepEqual(M.defaultSnapshots(rows, 30), ['2020-01-01', '2020-01-31', '2020-03-01', '2020-03-31', '2020-04-01']);
  // grid lands exactly on the last date: it is listed once
  const r2 = [{ yi: 0, vi: 1, published_date: '2020-01-01', rob_history: [{ date: '2020-01-11', rob: 'low' }] }];
  assert.deepEqual(M.defaultSnapshots(r2, 5), ['2020-01-01', '2020-01-06', '2020-01-11']);
  assert.throws(() => M.defaultSnapshots([{ yi: 0, vi: 1, rob_history: [] }]), /not a date/);
});

test('biasSensitivity: default scales, table = independent re-pool, tipping scale found by an independent scan', () => {
  let tipped = 0, none = 0, jumped = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const rows = makeRows(seed, 6 + (seed % 7), seed % 2 ? -0.25 : -0.12);
    const sens = M.biasSensitivity(rows, LATE);
    assert.deepEqual(sens.table.map(t => t.scale), [0, 0.5, 1, 1.5, 2]);
    assert.equal(sens.null_value, 0); assert.equal(sens.tipping.searched_to, 4);
    for (const t of sens.table) {
      const ref = refPool(rows, LATE, t.scale); if (!ref) continue;
      assert.ok(Math.abs(t.mu - ref.mu) < 1e-9 && Math.abs(t.se - ref.se) < 1e-9 && t.k === ref.k, `seed ${seed} scale ${t.scale}`);
      assert.equal(t.excludes_null, ref.lo > 0 || ref.hi < 0);
    }
    const ex = sc => { const r = refPool(rows, LATE, sc); return r ? (r.lo > 0 || r.hi < 0) : null; };
    const base = ex(1); assert.equal(sens.tipping.from, base);
    if (base === null) continue;
    let first = null, lo = 1;
    for (let i = 1; 1 + i * 0.01 <= 4 + 1e-9; i++) { const sc = 1 + i * 0.01; if (ex(sc) !== base) { first = sc; break; } lo = sc; }
    if (first === null) { assert.equal(sens.tipping.scale, null); none++; continue; }
    tipped++;
    const t = sens.tipping.scale;
    assert.ok(t > lo - 1e-9 && t <= first + 1e-9, `seed ${seed}: tipping ${t} not in (${lo}, ${first}]`);
    assert.notEqual(ex(t), base); assert.equal(ex(t - 1e-6), base === ex(t - 1e-6) ? base : base);
    const kt = refPool(rows, LATE, t), kl = refPool(rows, LATE, lo); if ((kt ? kt.k : 0) !== (kl ? kl.k : 0)) { assert.equal(sens.tipping.jump, true); jumped++; } else assert.equal(sens.tipping.jump, false);
  }
  assert.ok(tipped >= 8 && none >= 8, `tipped ${tipped}, none ${none}, jumped ${jumped}`);
});

test('biasSensitivity: own scales, own null, own maxScale; maxScale limits the search; grid step and bisection are exact', () => {
  // two groups: with high bias a study drops out at scale 2 (0.5 * 2 = 1) -> jump
  const rows = makeRows(11, 9, -0.2);
  const own = M.biasSensitivity(rows, LATE, { scales: [0, 3], null: -0.2, maxScale: 2.5 });
  assert.deepEqual(own.table.map(t => t.scale), [0, 3]); assert.equal(own.null_value, -0.2); assert.equal(own.tipping.searched_to, 2.5);
  // exact tipping: 1 study moves the CI limit linearly enough to compare with a 1e-9 bisection of the independent function
  let found = 0;
  for (let seed = 1; seed <= 200 && found < 5; seed++) {
    const rs = makeRows(seed, 8, -0.2); const base = (() => { const r = refPool(rs, LATE, 1); return r ? (r.lo > 0 || r.hi < 0) : null; })();
    if (base === null) continue;
    const ex = sc => { const r = refPool(rs, LATE, sc); return r ? (r.lo > 0 || r.hi < 0) : null; };
    const s = M.biasSensitivity(rs, LATE); if (s.tipping.scale === null) continue;
    // bisection result must sit within 1e-8 of a change point of the independent function
    assert.notEqual(ex(s.tipping.scale), base); assert.equal(ex(s.tipping.scale - 2e-9) === base, true, `seed ${seed}`); found++;
    // a smaller maxScale that stops before the tipping point finds nothing
    const cut = M.biasSensitivity(rs, LATE, { maxScale: s.tipping.scale - 0.02 }); assert.equal(cut.tipping.scale, null);
    const keep = M.biasSensitivity(rs, LATE, { maxScale: s.tipping.scale + 0.005 }); assert.ok(Math.abs(keep.tipping.scale - s.tipping.scale) < 1e-12);
  }
  assert.ok(found >= 3);
  assert.throws(() => M.biasSensitivity(rows, LATE, { biasScale: -1, scales: [-1] }), /biasScale/);
  assert.equal(M.biasSensitivity(rows, LATE, { maxScale: 0 }).tipping.searched_to, 4);
});

test('sequentialOverlay: information, z, required information, first-look O\'Brien-Fleming boundary, skipped looks, wording', () => {
  const ser = [{ date: 'a', mu: -0.30, se: 0.20 }, { date: 'b', mu: -0.28, se: 0.14 }, { date: 'c', mu: -0.2, se: 0.15 }, { date: 'd', mu: NaN, se: NaN }, { date: 'e', mu: -0.25, se: 0 }, { date: 'f', mu: -0.27, se: 0.10 }];
  const o = M.sequentialOverlay(ser, { delta: 0.2 });
  assert.deepEqual(o.looks.map(l => l.date), ['a', 'b', 'f']);
  assert.deepEqual(o.skipped.map(s => [s.date, s.reason]), [['c', 'information did not increase'], ['d', 'no pooled estimate'], ['e', 'no pooled estimate']]);
  const zb = 0.8416212335729143, req = (Z975 + zb) ** 2 / 0.04;
  assert.ok(Math.abs(o.required_info - req) < 1e-9 * req); assert.equal(o.source, 'delta');
  o.looks.forEach((l, i) => { const s = [0.20, 0.14, 0.10][i], mu = [-0.30, -0.28, -0.27][i]; assert.ok(Math.abs(l.I - 1 / (s * s)) < 1e-9); assert.ok(Math.abs(l.z - mu / s) < 1e-12); assert.ok(Math.abs(l.t - l.I / req) < 1e-12); });
  // first look, O'Brien-Fleming-type spending of alpha/2 per side: boundary = z_{1 - alpha/4} / sqrt(t)
  // (first look: two-sided P(|Z| > b) = 2 * (2 - 2 * Phi(z_{1-alpha/4} / sqrt t)))
  const t1 = o.looks[0].t, spend = 2 * (2 - 2 * pnorm(qnorm(1 - 0.05 / 4) / Math.sqrt(t1)));
  assert.ok(Math.abs(o.looks[0].boundary - qnorm(1 - spend / 2)) < 2e-4, `${o.looks[0].boundary} vs ${qnorm(1 - spend / 2)}`);
  assert.equal(o.looks[0].crossed, Math.abs(o.looks[0].z) >= o.looks[0].boundary);
  assert.match(o.warning, /not reached/); assert.equal(o.looks[2].alpha_exhausted, false);
  // alpha changes the fixed-sample line
  const o10 = M.sequentialOverlay(ser, { delta: 0.2, alpha: 0.10 });
  o10.looks.forEach(l => assert.equal(l.fixed_sample_significant, Math.abs(l.z) >= 1.6448536269514722));
  o.looks.forEach(l => assert.equal(l.fixed_sample_significant, Math.abs(l.z) >= Z975));
  assert.ok(Math.abs(M.sequentialOverlay(ser, { delta: 0.2, alpha: 0.10, beta: 0.1 }).required_info - (1.6448536269514722 + 1.2815515655446004) ** 2 / 0.04) < 1e-6);
  // given required information; requiredInfo wins over delta
  const g = M.sequentialOverlay(ser, { requiredInfo: 400, delta: 0.2 }); assert.equal(g.source, 'given'); assert.equal(g.required_info, 400);
  // information beyond the requirement: alpha is spent, no further efficacy test
  const over = M.sequentialOverlay(ser, { requiredInfo: 50 }); assert.equal(over.looks[2].alpha_exhausted, true); assert.equal(over.looks[2].crossed, null);
  // last snapshot as full information: t = 1, boundary 1.96, warning says so
  const last = M.sequentialOverlay(ser); assert.equal(last.source, 'last-snapshot'); assert.equal(last.looks[2].t, 1);
  assert.ok(last.looks[2].boundary >= Z975 && last.looks[2].boundary < Z975 + 0.02, String(last.looks[2].boundary)); assert.match(last.warning, /No required information/);
  // exactly at the requirement: not "provisional"
  const full = M.sequentialOverlay(ser, { requiredInfo: 1 / (0.1 * 0.1) }); assert.equal(full.looks[2].t, 1); assert.equal(full.warning, null);
  assert.equal(M.sequentialOverlay([{ date: 'x', mu: NaN, se: NaN }]).looks.length, 0);
});

test('updateForecast: refuses a snapshot without an estimate (SE zero too); notes RoB down-weighting only when some bias > 0', () => {
  const snap = { date: 'd', mu: -0.3, se: 0.1, tau2: 0.01, k: 5, detail: [{ bias: 0 }, { bias: 0 }] };
  const trial = { v: 0.05 };
  assert.throws(() => M.updateForecast({ ...snap, se: 0 }, trial, { threshold: 0 }, {}), /no pooled estimate/);
  assert.throws(() => M.updateForecast({ ...snap, mu: NaN }, trial, { threshold: 0 }, {}), /no pooled estimate/);
  assert.throws(() => M.updateForecast(null, trial, { threshold: 0 }, {}), /no pooled estimate/);
  let a, b; try { a = M.updateForecast(snap, trial, {}, {}); b = M.updateForecast({ ...snap, detail: [{ bias: 0.25 }] }, trial, {}, {}); } catch (e) { assert.fail('forecast call failed: ' + e.message); }
  assert.ok(!/down-weights studies by RoB/.test(a.approximation)); assert.match(b.approximation, /down-weights studies by RoB/);
  assert.ok(!/down-weights studies by RoB/.test(M.updateForecast({ ...snap, detail: undefined }, trial, {}, {}).approximation));
  assert.ok(!/down-weights/.test(M.updateForecast({ ...snap, se: 0.4, detail: [] }, trial, {}, {}).approximation));
  assert.equal(a.forecast_for, 'd');
});

// ---- added after the second look at the survivors (26 Dec 2026) ----
test('tipping factor between 1 and 1.01 is found by bisection (not reported as the first grid step)', () => {
  const rows = makeRows(3, 9, -0.1), s = M.biasSensitivity(rows, LATE);
  assert.ok(s.tipping.scale > 1 && s.tipping.scale < 1.0099, String(s.tipping.scale));
  assert.ok(Math.abs(s.tipping.scale - 1.005673795342445) < 1e-8);
  const ex = sc => { const r = refPool(rows, LATE, sc); return r.lo > 0 || r.hi < 0; };
  assert.notEqual(ex(s.tipping.scale), ex(1)); assert.equal(ex(s.tipping.scale - 2e-9), ex(1));
});

test('the null value on a limit of the interval does not exclude it (both limits); the same for the tipping search', () => {
  const rows = makeRows(21, 9, -0.3), at1 = M.biasSensitivity(rows, LATE).table[2];
  const lo = M.biasSensitivity(rows, LATE, { null: at1.ci_lo, scales: [1] }).table[0], hi = M.biasSensitivity(rows, LATE, { null: at1.ci_hi, scales: [1] }).table[0];
  assert.equal(lo.excludes_null, false); assert.equal(hi.excludes_null, false);
  const inside = M.biasSensitivity(rows, LATE, { null: at1.mu, scales: [1] }).table[0]; assert.equal(inside.excludes_null, false);
  assert.equal(M.biasSensitivity(rows, LATE, { null: at1.ci_lo - 1e-9, scales: [1] }).table[0].excludes_null, true);
  assert.equal(M.biasSensitivity(rows, LATE, { null: at1.ci_hi + 1e-9, scales: [1] }).table[0].excludes_null, true);
  assert.equal(M.biasSensitivity(rows, LATE, { null: at1.ci_lo }).tipping.from, false);
});

test('maxScale below 1 is honoured; a required information or target effect of 0 is not taken as given', () => {
  const rows = makeRows(21, 9, -0.3);
  assert.equal(M.biasSensitivity(rows, LATE, { maxScale: 0.5 }).tipping.searched_to, 0.5);
  assert.equal(M.biasSensitivity(rows, LATE, { maxScale: 0.5 }).tipping.scale, null);
  const ser = [{ date: 'a', mu: -0.3, se: 2 }, { date: 'b', mu: -0.3, se: 1.5 }];
  assert.equal(M.sequentialOverlay(ser, { requiredInfo: 0.5 }).source, 'given');
  assert.equal(M.sequentialOverlay(ser, { requiredInfo: 0.5 }).required_info, 0.5);
  assert.equal(M.sequentialOverlay(ser, { requiredInfo: 0 }).source, 'last-snapshot');
  assert.equal(M.sequentialOverlay(ser, { requiredInfo: -3 }).source, 'last-snapshot');
  assert.equal(M.sequentialOverlay(ser, { delta: 0 }).source, 'last-snapshot');
  assert.equal(M.sequentialOverlay(ser, { delta: -1 }).source, 'last-snapshot');
  assert.equal(M.sequentialOverlay(ser, { delta: 2 }).source, 'delta');
});

test('first look with information below 1 (SE above 1) is kept; equal or relatively-1e-12 larger information is skipped, clearly larger is kept', () => {
  const first = M.sequentialOverlay([{ date: 'a', mu: -1, se: 2 }], { requiredInfo: 1 });
  assert.equal(first.looks.length, 1); assert.equal(first.looks[0].I, 0.25);
  const se = 0.2, mk = f => M.sequentialOverlay([{ date: 'a', mu: -0.3, se }, { date: 'b', mu: -0.3, se: se * f }], { requiredInfo: 100 });
  assert.equal(mk(1).looks.length, 1); assert.equal(mk(1).skipped[0].reason, 'information did not increase');
  assert.equal(mk(1 - 2.5e-13).looks.length, 1, 'information larger by 5e-13 (relative) is no increase');
  assert.equal(mk(0.9).looks.length, 2);
});

test('default snapshot grid: one step is exactly intervalDays * 24 * 3600 * 1000 ms over a long span', () => {
  const rows = [{ yi: 0, vi: 1, published_date: '2000-01-01', rob_history: [{ date: '2019-12-31', rob: 'low' }] }];
  const g = M.defaultSnapshots(rows, 1), t0 = Date.UTC(2000, 0, 1);
  assert.equal(g.length, 7305); g.forEach((d, i) => { if (i % 500 === 0 || i > 7300) assert.equal(d, new Date(t0 + i * 864e5).toISOString().slice(0, 10)); });
  assert.equal(M.defaultSnapshots(rows).length, Math.floor((Date.UTC(2019, 11, 31) - t0) / (90 * 864e5)) + 1 + (((Date.UTC(2019, 11, 31) - t0) % (90 * 864e5)) ? 1 : 0));
});

// ---- added after an independent second check (26 Dec 2026): ties that a user can reach by typing the value ----
test('a null value equal to the upper limit does not count as excluded in the tipping search either', () => {
  const rows = makeRows(21, 9, -0.3), hi = M.biasSensitivity(rows, LATE).table[2].ci_hi;
  assert.equal(M.biasSensitivity(rows, LATE, { null: hi }).tipping.from, false);
});

test('a z exactly on the fixed-sample line or on the sequential boundary counts as reached', () => {
  const at = z => M.sequentialOverlay([{ date: 'a', mu: z, se: 1 }], { requiredInfo: 2 }).looks[0];
  assert.equal(at(SM._qnorm(0.975)).fixed_sample_significant, true);
  assert.equal(at(at(1).boundary).crossed, true);
});
