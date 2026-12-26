// B11 planted-change run of 26 Dec 2026: gaps shown by the rerun on shared/everything-model.js.
// The reference is an independent exact maximum-likelihood solver written here (own linear algebra, own log-grid + golden
// section on the profile likelihood), so the page's iteration, start values and polishing are checked by what they must reach:
// the maximum of the marginal likelihood and its GLS covariance, not by the page's own steps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const E = require('../../../../shared/everything-model.js');
const Z975 = 1.959963984540054;
const near = (a, b, tol) => Math.abs(a - b) <= tol * (1 + Math.abs(b));
function solve(A, b) { const n = b.length, M = A.map((r, i) => [...r, b[i]]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map((r, i) => r[n] / r[i]); }
function inv(A) { const n = A.length; return A.map((_, j) => solve(A, A.map((_, i) => (i === j ? 1 : 0)))).map((col, j, all) => all.map(c => c[j])); }
// rows: {study,time,outcome,yi,vi}; tauOf(row) gives the between-study variance of the block (study,outcome) or study
function design(rows, refTime) {
  const outs = [...new Set(rows.map(r => r.outcome))], times = [...new Set(rows.map(r => r.time))], ref = refTime ?? times[0], nonref = times.filter(t => t !== ref);
  const X = rows.map(r => { const x = new Array(outs.length + nonref.length).fill(0); x[outs.indexOf(r.outcome)] = 1; const g = nonref.indexOf(r.time); if (g >= 0) x[outs.length + g] = 1; return x; });
  return { outs, times, ref, nonref, X };
}
function profile(rows, D, y, blocks, tauBlock) { // blocks: array of row index arrays; tauBlock(b) variance
  const p = D.X[0].length, XtVX = Array.from({ length: p }, () => new Array(p).fill(0)), XtVy = new Array(p).fill(0), Vi = [];
  blocks.forEach((idx, b) => {
    const n = idx.length, t = tauBlock(b), V = idx.map((i, a) => idx.map((j, c) => (a === c ? rows[i].vi : 0) + t)), W = inv(V); Vi.push(W);
    for (let a = 0; a < n; a++) for (let c = 0; c < n; c++) { const w = W[a][c]; for (let u = 0; u < p; u++) { XtVy[u] += D.X[idx[a]][u] * w * y[idx[c]]; for (let q = 0; q < p; q++) XtVX[u][q] += D.X[idx[a]][u] * w * D.X[idx[c]][q]; } }
  });
  const beta = solve(XtVX, XtVy); let ll = 0;
  blocks.forEach((idx, b) => { const n = idx.length, t = tauBlock(b), V = idx.map((i, a) => idx.map((j, c) => (a === c ? rows[i].vi : 0) + t)), e = idx.map(i => y[i] - D.X[i].reduce((s, x, u) => s + x * beta[u], 0));
    // log det of diag + t J: prod(v) * (1 + t sum 1/v)
    const ld = idx.reduce((s, i) => s + Math.log(rows[i].vi), 0) + Math.log(1 + t * idx.reduce((s, i) => s + 1 / rows[i].vi, 0)); const W = Vi[b]; let q = 0; for (let a = 0; a < n; a++) for (let c = 0; c < n; c++) q += e[a] * W[a][c] * e[c]; ll += -0.5 * (ld + q); });
  return { beta, ll, cov: inv(XtVX) };
}
function golden(f, lo, hi) { const g = (Math.sqrt(5) - 1) / 2; let a = lo, b = hi, c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d); for (let i = 0; i < 300 && b - a > 1e-14 * (1 + b); i++) { if (fc >= fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); } } return (a + b) / 2; }
function refFit(rows, opts = {}) {
  const D = design(rows, opts.refTime), y = rows.map(r => r.yi - (opts.bias ? opts.bias(r) : 0)), byStudy = {}; rows.forEach((r, i) => (byStudy[r.study] ||= []).push(i)); const blocks = Object.values(byStudy);
  const f = t => profile(rows, D, y, blocks, () => t).ll;
  const sc = Math.max(...y) - Math.min(...y), U = 10 * sc * sc + 1e-9; let best = 0, bl = f(0); const grid = []; for (let g = -120; g <= 0; g++) grid.push(U * 10 ** (g / 10));
  grid.forEach((t, i) => { const l = f(t); if (l > bl) { bl = l; best = i + 1; } });
  const pts = [0, ...grid]; let t = pts[best]; if (best > 0) t = golden(f, pts[Math.max(0, best - 1)], pts[Math.min(pts.length - 1, best + 1)]); if (f(t) < f(0)) t = 0;
  const P = profile(rows, D, y, blocks, () => t); return { D, tau2: t, ...P, blocks, y };
}
function refOutcomeVar(rows, opts = {}) {
  const D = design(rows, opts.refTime), y = rows.map(r => r.yi - (opts.bias ? opts.bias(r) : 0)), key = {}; const blocks = [], bo = []; rows.forEach((r, i) => { const k = r.study + '|' + r.outcome; if (key[k] == null) { key[k] = blocks.length; blocks.push([]); bo.push(D.outs.indexOf(r.outcome)); } blocks[key[k]].push(i); });
  const O = D.outs.length, sc = Math.max(...y) - Math.min(...y); let t = new Array(O).fill(0.05 * sc * sc + 1e-12); const f = tv => profile(rows, D, y, blocks, b => tv[bo[b]]).ll;
  for (let round = 0; round < 20; round++) for (let o = 0; o < O; o++) { const g = x => { const tv = t.slice(); tv[o] = x; return f(tv); }; const U = 100 * sc * sc + 1; let bx = 0, bv = g(0); for (let gi = -100; gi <= 0; gi += 2) { const x = U * 10 ** (gi / 10), v = g(x); if (v > bv) { bv = v; bx = x; } } const lo = bx === 0 ? 0 : bx / 10 ** 0.1, hi = bx === 0 ? U * 1e-10 : Math.min(U, bx * 10 ** 0.1); const x = golden(g, lo, hi); t[o] = g(x) >= g(0) ? x : 0; }
  return { D, t, ...profile(rows, D, y, blocks, b => t[bo[b]]), blocks, bo, y };
}
function rng(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; }
function makeRows({ seed, S, outcomes = ['A'], times = ['t1', 't2'], het = 0.2, multi = true }) {
  const r = rng(seed), rows = []; for (let s = 0; s < S; s++) { const d = (r() - 0.5) * 2 * het; for (const o of outcomes) { const od = (r() - 0.5) * 2 * het; for (const t of times) { if (r() < 0.2 && times.length > 1 && !(t === times[0])) continue; rows.push({ study: 's' + s, time: t, outcome: o, yi: (o === 'A' ? -0.3 : 0.4) + (t === 't2' ? 0.1 : t === 't3' ? -0.05 : 0) + (multi ? d : od) + (r() - 0.5) * 0.3, vi: 0.01 + r() * 0.06 }); } } } return rows;
}

test('fit: the final estimates are the exact maximum-likelihood solution (independent solver): tau2, outcome means, time effects, SEs, limits, log-likelihood', () => {
  let n = 0, zero = 0, pos = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const rows = makeRows({ seed, S: 3 + (seed % 8), outcomes: seed % 3 ? ['A'] : ['A', 'B'], times: seed % 4 ? ['t1', 't2'] : ['t1', 't2', 't3'], het: seed % 5 === 0 ? 0.001 : 0.25 });
    const ref = refFit(rows), f = E.fit(rows);
    assert.equal(f.ok, true);
    assert.ok(near(f.tau2_delta, ref.tau2, 1e-6) || Math.abs(f.tau2_delta - ref.tau2) < 1e-9, `seed ${seed}: tau2 ${f.tau2_delta} vs ${ref.tau2}`);
    ref.tau2 > 1e-9 ? pos++ : zero++;
    ref.D.outs.forEach((o, i) => { const se = Math.sqrt(ref.cov[i][i]); assert.ok(near(f.mu[o].estimate, ref.beta[i], 1e-6) && near(f.mu[o].se, se, 1e-6), `seed ${seed} ${o}`); assert.ok(near(f.mu[o].ci_lo, ref.beta[i] - Z975 * se, 1e-6) && near(f.mu[o].ci_hi, ref.beta[i] + Z975 * se, 1e-6)); });
    ref.D.times.forEach(t => { const g = f.gamma[t]; if (t === ref.D.ref) { assert.equal(g.estimate, 0); assert.equal(g.se, 0); assert.equal(g.is_reference, true); } else { const i = ref.D.outs.length + ref.D.nonref.indexOf(t); assert.ok(near(g.estimate, ref.beta[i], 1e-6) && near(g.se, Math.sqrt(ref.cov[i][i]), 1e-6), `seed ${seed} gamma ${t}`); assert.equal(g.is_reference, false); } });
    // log-likelihood: same maximum up to the constant of the normal density
    const N = rows.length; assert.ok(Math.abs((f.log_likelihood - ref.ll) - (-0.5 * N * Math.log(2 * Math.PI))) < 1e-6 || Math.abs(f.log_likelihood - ref.ll) < 1e-6, `seed ${seed} ll ${f.log_likelihood} vs ${ref.ll}`);
    // study effects (BLUP): tau2 * sum(e / v) / (1 + tau2 * sum(1 / v))
    for (const s of f.studies) { const idx = ref.blocks.find(b => rows[b[0]].study === s); let se = 0, si = 0; idx.forEach(i => { const e = ref.y[i] - ref.D.X[i].reduce((a, x, u) => a + x * ref.beta[u], 0); se += e / rows[i].vi; si += 1 / rows[i].vi; }); assert.ok(near(f.delta[s].estimate, ref.tau2 * se / (1 + ref.tau2 * si), 1e-5) || Math.abs(f.delta[s].estimate - ref.tau2 * se / (1 + ref.tau2 * si)) < 1e-7, `seed ${seed} delta ${s}`); }
    assert.equal(f.polished, true, 'seed ' + seed); assert.ok(f.n_iter >= 1 && f.n_iter <= 200); assert.equal(typeof f.converged, 'boolean');
    assert.deepEqual(Object.keys(f.delta).sort(), [...f.studies].sort()); assert.deepEqual(Object.keys(f.gamma).sort(), [...f.times].sort()); assert.deepEqual(Object.keys(f.mu).sort(), [...f.outcomes].sort());
    assert.deepEqual(f.outcomes, ref.D.outs); assert.deepEqual(f.times, ref.D.times); assert.equal(f.ref_time, ref.D.times[0]); n++;
  }
  assert.ok(pos >= 15 && zero >= 3, `${pos} positive, ${zero} zero`);
});

test('fit: reference time, RoB shifts (map and scale), input filtering, and the two-row minimum', () => {
  const rows = makeRows({ seed: 4, S: 6, outcomes: ['A', 'B'], times: ['t1', 't2', 't3'] });
  const rt = E.fit(rows, { refTime: 't2' }), ref = refFit(rows, { refTime: 't2' });
  assert.equal(rt.ref_time, 't2'); assert.equal(rt.gamma.t2.is_reference, true); assert.ok(near(rt.gamma.t1.estimate, ref.beta[2 + ref.D.nonref.indexOf('t1')], 1e-6));
  // RoB shift: rows with rob 'High' (map key lower-cased and trimmed) are shifted by map value * scale
  const withRob = rows.map((r, i) => ({ ...r, rob: i % 3 === 0 ? ' High ' : i % 3 === 1 ? 'low' : undefined }));
  const map = { high: 0.3, low: 0.1 };
  const sh = E.fit(withRob, { biasMap: map, biasScale: 2 }), refSh = refFit(rows, { bias: r => { const i = rows.indexOf(r); return i % 3 === 0 ? 0.6 : i % 3 === 1 ? 0.2 : 0; } });
  assert.ok(near(sh.mu.A.estimate, refSh.beta[0], 1e-6) && near(sh.mu.B.estimate, refSh.beta[1], 1e-6) && sh.bias_scale === 2);
  assert.ok(Math.abs(sh.mu.A.estimate - E.fit(withRob, { biasMap: map }).mu.A.estimate) > 1e-3, 'default scale 0 means no shift');
  assert.equal(E.fit(withRob, { biasMap: map }).bias_scale, 0);
  assert.equal(E._biasShift('high', map, 2), 0.6); assert.equal(E._biasShift('nonsense', map, 2), 0); assert.equal(E._biasShift(5, map, 2), 0); assert.equal(E._biasShift('high', map, NaN), 0.3); assert.equal(E._biasShift('High ', undefined, 1), 0);
  // input filtering and the minimum of two valid rows
  const base = [{ study: 'a', time: 't', outcome: 'o', yi: 0.1, vi: 0.1 }, { study: 'b', time: 't', outcome: 'o', yi: 0.3, vi: 0.2 }];
  assert.equal(E.fit(base).ok, true); assert.equal(E.fit(base.slice(0, 1)).ok, false); assert.match(E.fit(base.slice(0, 1)).error, /need ≥ 2 valid rows/);
  for (const bad of [{ vi: 0 }, { vi: -1 }, { yi: NaN }, { vi: Infinity }, { study: '' }, { outcome: '' }, { time: '' }]) assert.equal(E.fit([base[0], { ...base[1], ...bad }]).ok, false, JSON.stringify(bad));
  assert.equal(E.fit([base[0], base[1], null, { ...base[0], vi: 0 }]).ok, true);
  assert.equal(E.fit([...base, { ...base[0], vi: 0 }]).studies.length, 2);
});

test('fitOutcomeVar: outcome-specific variances, means, SEs, limits, log-likelihood = independent exact ML (DIAG structure)', () => {
  let n = 0, pos = 0, zero = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const rows = makeRows({ seed, S: 4 + (seed % 6), outcomes: ['A', 'B'], times: seed % 2 ? ['t1', 't2'] : ['t1', 't2', 't3'], het: seed % 4 === 0 ? 0.001 : 0.3, multi: false });
    const ref = refOutcomeVar(rows), f = E.fitOutcomeVar(rows);
    assert.equal(f.ok, true);
    ref.D.outs.forEach((o, i) => {
      assert.ok(Math.abs(f.tau2_by_outcome[o].tau2 - ref.t[i]) <= 1e-6 * (1 + ref.t[i]) + 1e-8, `seed ${seed} ${o}: tau2 ${f.tau2_by_outcome[o].tau2} vs ${ref.t[i]}`); ref.t[i] > 1e-6 ? pos++ : zero++;
      const se = Math.sqrt(ref.cov[i][i]); assert.ok(near(f.mu[o].estimate, ref.beta[i], 1e-5) && near(f.mu[o].se, se, 1e-5), `seed ${seed} ${o}`);
      assert.ok(near(f.mu[o].ci_lo, f.mu[o].estimate - Z975 * f.mu[o].se, 1e-12) && near(f.mu[o].ci_hi, f.mu[o].estimate + Z975 * f.mu[o].se, 1e-12));
      assert.equal(f.tau2_by_outcome[o].n_studies, new Set(rows.filter(r => r.outcome === o).map(r => r.study)).size);
    });
    ref.D.times.forEach(t => { const g = f.gamma[t]; if (t === ref.D.ref) { assert.equal(g.estimate, 0); assert.equal(g.se, 0); assert.equal(g.is_reference, true); } else { const i = ref.D.outs.length + ref.D.nonref.indexOf(t); assert.ok(near(g.estimate, ref.beta[i], 1e-5) && near(g.se, Math.sqrt(ref.cov[i][i]), 1e-5)); assert.equal(g.is_reference, false); } });
    assert.ok(Math.abs(f.log_likelihood - ref.ll) < 1e-6 || Math.abs((f.log_likelihood - ref.ll) + 0.5 * rows.length * Math.log(2 * Math.PI)) < 1e-6, `seed ${seed} ll ${f.log_likelihood} vs ${ref.ll}`);
    assert.deepEqual(Object.keys(f.gamma).sort(), [...f.times].sort()); assert.deepEqual(Object.keys(f.mu).sort(), [...f.outcomes].sort()); assert.deepEqual(Object.keys(f.tau2_by_outcome).sort(), [...f.outcomes].sort());
    assert.equal(f.n_params, ref.beta.length + ref.D.outs.length); assert.equal(f.converged, true); assert.equal(f.ref_time, ref.D.times[0]);
    // few studies per outcome: warning names exactly the outcomes with fewer than 5
    const few = ref.D.outs.filter(o => new Set(rows.filter(r => r.outcome === o).map(r => r.study)).size < 5);
    if (few.length) { assert.match(f.warning, /fewer than 5 each/); few.forEach(o => assert.ok(f.warning.includes(o))); } else assert.equal(f.warning, null);
    n++;
  }
  assert.ok(pos >= 6 && zero >= 1, `${pos} positive, ${zero} zero`);
  // five studies per outcome: no warning; four: warning
  const five = makeRows({ seed: 2, S: 5, outcomes: ['A', 'B'], het: 0.2, multi: false }); assert.equal(E.fitOutcomeVar(five).warning, null);
  assert.match(E.fitOutcomeVar(makeRows({ seed: 2, S: 4, outcomes: ['A', 'B'], het: 0.2, multi: false })).warning, /for: A, B/);
});

test('fitOutcomeVar: input rules and options match fit (reference time, RoB shift, two-row minimum)', () => {
  const rows = makeRows({ seed: 6, S: 6, outcomes: ['A', 'B'], times: ['t1', 't2', 't3'], multi: false });
  assert.equal(E.fitOutcomeVar(rows, { refTime: 't3' }).gamma.t3.is_reference, true);
  const withRob = rows.map((r, i) => ({ ...r, rob: i % 2 ? 'High' : 'low' })), map = { high: 0.25, low: 0 };
  const sh = E.fitOutcomeVar(withRob, { biasMap: map, biasScale: 2 }), refSh = refOutcomeVar(rows, { bias: r => (rows.indexOf(r) % 2 ? 0.5 : 0) });
  assert.ok(near(sh.mu.A.estimate, refSh.beta[0], 1e-5) && sh.bias_scale === 2);
  assert.equal(E.fitOutcomeVar(withRob, { biasMap: map }).bias_scale, 0);
  const base = [{ study: 'a', time: 't', outcome: 'o', yi: 0.1, vi: 0.1 }, { study: 'b', time: 't', outcome: 'o', yi: 0.3, vi: 0.2 }];
  assert.equal(E.fitOutcomeVar(base).ok, true); assert.equal(E.fitOutcomeVar(base.slice(0, 1)).ok, false);
  for (const bad of [{ vi: 0 }, { vi: -1 }, { yi: NaN }, { study: '' }, { outcome: '' }, { time: '' }]) assert.equal(E.fitOutcomeVar([base[0], { ...base[1], ...bad }]).ok, false, JSON.stringify(bad));
});

// ---- added after the second look at the survivors (26 Dec 2026): the optimum is checked by what defines it ----
// At the maximum of the marginal likelihood, beta is the GLS solution at the returned variances and the score of every
// variance is 0 (or <= 0 where the variance is 0). The score of a block with S = sum 1/v and r = sum e/v is
// -0.5 * (S / (1 + tau S) - (r / (1 + tau S))^2) (derivative of the profile likelihood; checked here against differences of the
// independent likelihood above), so a stopping rule that halts early, a start value that leads elsewhere or a bound that
// is too small shows up as a nonzero score, at any data scale.
function blockScore(rows, D, y, beta, idx, tau) { let S = 0, r = 0; idx.forEach(i => { const e = y[i] - D.X[i].reduce((a, x, u) => a + x * beta[u], 0); S += 1 / rows[i].vi; r += e / rows[i].vi; }); const d = 1 + tau * S; return { sc: -0.5 * (S / d - (r / d) ** 2), mag: 0.5 * (S / d + (r / d) ** 2) }; }
function scoreProperty(rows, f, kind, tag) {
  const D = design(rows, undefined), y = rows.map(r => r.yi), byS = {}, byB = {}; rows.forEach((r, i) => { (byS[r.study] ||= []).push(i); (byB[r.study + '|' + r.outcome] ||= []).push(i); });
  const beta = [...D.outs.map(o => f.mu[o].estimate), ...D.nonref.map(t => f.gamma[t].estimate)];
  if (kind === 'fit') {
    const blocks = Object.values(byS), P = profile(rows, D, y, blocks, () => f.tau2_delta);
    beta.forEach((b, i) => assert.ok(near(b, P.beta[i], 1e-9), `${tag} beta ${i}`));
    let sc = 0, mag = 0; blocks.forEach(idx => { const q = blockScore(rows, D, y, P.beta, idx, f.tau2_delta); sc += q.sc; mag += q.mag; });
    assert.ok(f.tau2_delta >= 0, `${tag} tau2 ${f.tau2_delta}`);
    if (f.tau2_delta > 0) assert.ok(Math.abs(sc) <= 1e-9 * mag, `${tag}: score ${sc} at tau2 ${f.tau2_delta}`); else assert.ok(sc <= 1e-9 * mag, `${tag}: score ${sc} at tau2 0`);
    // the same score is the derivative of the independent log-likelihood
    if (f.tau2_delta > 0) { const h = f.tau2_delta * 1e-4, d = (profile(rows, D, y, blocks, () => f.tau2_delta + h).ll - profile(rows, D, y, blocks, () => f.tau2_delta - h).ll) / (2 * h);
      assert.ok(Math.abs(d - sc) <= 1e-4 * mag, `${tag}: numerical derivative ${d} vs score ${sc}`); }
    assert.ok(Math.abs(f.log_likelihood - P.ll) < 1e-8 * (1 + Math.abs(P.ll)) || Math.abs(f.log_likelihood - P.ll + 0.5 * rows.length * Math.log(2 * Math.PI)) < 1e-8 * (1 + Math.abs(P.ll)), `${tag}: ll ${f.log_likelihood} vs ${P.ll}`);
  } else {
    const keys = Object.keys(byB), blocks = keys.map(k => byB[k]), bo = keys.map(k => D.outs.indexOf(k.split('|')[1])), tv = D.outs.map(o => f.tau2_by_outcome[o].tau2), P = profile(rows, D, y, blocks, b => tv[bo[b]]);
    beta.forEach((b, i) => assert.ok(near(b, P.beta[i], 1e-9), `${tag} beta ${i}`));
    D.outs.forEach((o, oi) => { let sc = 0, mag = 0; blocks.forEach((idx, b) => { if (bo[b] === oi) { const q = blockScore(rows, D, y, P.beta, idx, tv[oi]); sc += q.sc; mag += q.mag; } });
      assert.ok(tv[oi] >= 0, `${tag} ${o} tau2 ${tv[oi]}`); if (tv[oi] > 0) assert.ok(Math.abs(sc) <= 1e-9 * mag, `${tag} ${o}: score ${sc} at ${tv[oi]}`); else assert.ok(sc <= 1e-9 * mag, `${tag} ${o}: score ${sc} at 0`); });
    assert.ok(Math.abs(f.log_likelihood - P.ll) < 1e-8 * (1 + Math.abs(P.ll)) || Math.abs(f.log_likelihood - P.ll + 0.5 * rows.length * Math.log(2 * Math.PI)) < 1e-8 * (1 + Math.abs(P.ll)), `${tag}: ll ${f.log_likelihood} vs ${P.ll}`);
  }
}
test('optimum property (GLS beta, zero score, non-negative variance) at every data scale, with homogeneous data, one outcome, few studies', () => {
  let n = 0, zeros = 0, scaled = 0;
  for (let seed = 1; seed <= 36; seed++) {
    let rows = makeRows({ seed, S: 2 + (seed % 9), outcomes: seed % 3 ? ['A'] : ['A', 'B'], times: seed % 4 ? ['t1', 't2'] : ['t1', 't2', 't3'], het: seed % 5 === 0 ? 0.0005 : seed % 7 === 0 ? 1.5 : 0.25, multi: seed % 2 === 0 });
    if (seed % 6 === 0) { rows = rows.map(r => ({ ...r, yi: r.yi * 1e4, vi: r.vi * 1e8 })); scaled++; } else if (seed % 6 === 1) { rows = rows.map(r => ({ ...r, yi: r.yi * 1e-4, vi: r.vi * 1e-8 })); scaled++; }
    const f = E.fit(rows); if (!f.ok) continue; scoreProperty(rows, f, 'fit', `fit seed ${seed}`); if (f.tau2_delta === 0) zeros++; n++;
    const g = E.fitOutcomeVar(rows); if (g.ok) { scoreProperty(rows, g, 'ov', `fitOV seed ${seed}`); if (Object.values(g.tau2_by_outcome).some(o => o.tau2 === 0)) zeros++; n++; }
  }
  // homogeneous, few studies (the case a too-small search bound turns into a negative variance)
  for (let seed = 100; seed < 130; seed++) { const rows = makeRows({ seed, S: 3 + (seed % 3), outcomes: ['A'], times: ['t1'], het: 0.0001 }).map(r => ({ ...r, yi: -0.3 + (r.yi + 0.3) * 0.05, vi: 0.05 })); const g = E.fitOutcomeVar(rows), f = E.fit(rows); if (g.ok) scoreProperty(rows, g, 'ov', `homog ov ${seed}`); if (f.ok) scoreProperty(rows, f, 'fit', `homog fit ${seed}`); n += 2; }
  assert.ok(n >= 80 && zeros >= 10 && scaled >= 10, `${n} ${zeros} ${scaled}`);
});

test('study effects (BLUP) with RoB shifts: tau2 * sum((y - bias - mu - gamma) / v) / (1 + tau2 * sum(1 / v))', () => {
  const rows = makeRows({ seed: 4, S: 7, outcomes: ['A', 'B'], times: ['t1', 't2', 't3'] }).map((r, i) => ({ ...r, rob: i % 3 === 0 ? 'high' : i % 3 === 1 ? 'some' : 'low' }));
  const map = { high: 0.4, some: 0.15, low: 0 }, f = E.fit(rows, { biasMap: map, biasScale: 1.5 });
  assert.ok(f.tau2_delta > 0);
  const bias = rows.map(r => map[r.rob] * 1.5), D = design(rows), y = rows.map((r, i) => r.yi - bias[i]);
  for (const s of f.studies) { let se = 0, si = 0; rows.forEach((r, i) => { if (r.study === s) { const e = y[i] - D.X[i].reduce((a, x, u) => a + x * [...D.outs.map(o => f.mu[o].estimate), ...D.nonref.map(t => f.gamma[t].estimate)][u], 0); se += e / r.vi; si += 1 / r.vi; } }); assert.ok(Math.abs(f.delta[s].estimate - f.tau2_delta * se / (1 + f.tau2_delta * si)) < 1e-9, `study ${s}`); }
  scoreProperty(rows.map((r, i) => ({ ...r, yi: y[i] })), f, 'fit', 'rob-shifted');
  const g = E.fitOutcomeVar(rows, { biasMap: map, biasScale: 1.5 }); scoreProperty(rows.map((r, i) => ({ ...r, yi: y[i] })), g, 'ov', 'rob-shifted ov');
});

test('default bias map shifts nothing (only a map given by the user shifts); rows with variance 0 are not valid rows', () => {
  const rows = makeRows({ seed: 4, S: 6, outcomes: ['A', 'B'], times: ['t1', 't2'] }), withRob = rows.map((r, i) => ({ ...r, rob: ['low', 'some', 'high', 'critical', 'unclear', 'no-info', 'some-concerns'][i % 7] }));
  for (const fn of ['fit', 'fitOutcomeVar']) { const plain = E[fn](rows), shifted = E[fn](withRob, { biasScale: 3 }); assert.equal(shifted.mu.A.estimate, plain.mu.A.estimate, fn); assert.equal(shifted.log_likelihood, plain.log_likelihood); }
  for (const k of Object.keys(E.DEFAULT_BIAS_MAP)) assert.strictEqual(E.DEFAULT_BIAS_MAP[k], 0, k);
  const base = [{ study: 'a', time: 't', outcome: 'o', yi: 0.1, vi: 0.1 }, { study: 'b', time: 't', outcome: 'o', yi: 0.3, vi: 0.2 }, { study: 'c', time: 't', outcome: 'o', yi: 0.2, vi: 0 }];
  for (const fn of ['fit', 'fitOutcomeVar']) { const g = E[fn](base.slice(0, 2).concat([{ ...base[2], vi: 0 }]).slice(0, 3).filter((_, i) => i !== 1)); assert.equal(g.ok, false); assert.match(g.error, /need ≥ 2 valid rows/, fn); }
});

// ---- added after an independent second check (26 Dec 2026): small, rounded data sets on which changes that no data set above noticed do alter a result ----
const small = a => a.map(([s, o, t, yi, vi]) => ({ study: 's' + s, outcome: 'o' + o, time: 't' + t, yi, vi }));
test('information matrix with an entry of exactly 1: the inverse still eliminates it (3 rows, 2 outcomes, 2 periods)', () => {
  const rows = small([[0, 0, 0, -3, 1], [0, 0, 1, 0, 0.05], [0, 1, 1, 1, 0.25]]);
  for (const [fn, kind] of [['fit', 'fit'], ['fitOutcomeVar', 'ov']]) { const f = E[fn](rows); assert.equal(f.ok, true, fn); scoreProperty(rows, f, kind, fn); }
});

test('identical effects: a result with variance 0, not a refusal', () => {
  const f = E.fitOutcomeVar(small([[0, 0, 0, 0.9, 0.5], [1, 0, 0, 0.9, 0.1]]));
  assert.equal(f.ok, true); assert.ok(near(f.mu.o0.estimate, 0.9, 1e-12) && near(f.mu.o0.se, Math.sqrt(1 / 12), 1e-12)); assert.equal(f.tau2_by_outcome.o0.tau2, 0);
});

test('two maxima in one outcome (variance 0 and a large variance): the higher one is found, between the right grid neighbours', () => {
  const rows = small([[0, 0, 0, 5.6, 9.8], [1, 0, 0, -9.2, 6.8], [2, 0, 0, -1.4, 14.6], [3, 0, 0, -1.5, 0.33]]), D = design(rows), y = rows.map(r => r.yi), blocks = rows.map((_, i) => [i]);
  const f = E.fitOutcomeVar(rows), t = f.tau2_by_outcome.o0.tau2, ll = x => profile(rows, D, y, blocks, () => x).ll;
  assert.ok(ll(0) > ll(1e-3), 'variance 0 is a local maximum'); assert.ok(t > 1 && ll(t) > ll(0) + 0.5, `tau2 ${t}`);
  for (let g = -60; g <= 30; g++) assert.ok(ll(10 ** (g / 10)) <= ll(t) + 1e-10, `tau2 ${10 ** (g / 10)} is better than ${t}`);
  scoreProperty(rows, f, 'ov', 'two maxima');
});

test('few rows with very unequal variances: the first iteration does not end in "cannot be separated"', () => {
  for (const [tag, d] of [['4 rows', [[0, 0, 0, 2, 0.05], [0, 1, 1, -1, 0.1], [1, 0, 0, 3, 1], [1, 0, 1, 1, 0.2]]], ['6 rows', [[0, 0, 0, -2, 0.2], [0, 0, 1, 0, 0.1], [0, 1, 0, 2, 0.05], [1, 0, 0, -3, 0.5], [1, 0, 1, -3, 0.5], [1, 1, 1, -3, 0.04]]]]) {
    const rows = small(d), f = E.fit(rows); assert.equal(f.ok, true, tag); scoreProperty(rows, f, 'fit', tag);
  }
});
