'use strict';
// Second round of pinning tests against the mixmeta 1.2.2 fault register (lane mv2, 24 Dec 2026): neighbours of
// classes A, E, G, H and I that the first round did not cover. Each test runs the page (tests/page-harness.cjs) or its
// engines and compares with direct algebra, an independent multistart optimum, or R values noted beside the assertion
// (R 4.5.1 under webR, mixmeta 1.2.2, mvmeta). Weak claim only: the page does not show these faults on these inputs.
// Three faults found in the same round are NOT pinned here; they have their own draft PRs and tests (#1816 correlation
// beside a zero variance, #1817 note for a study with one reported outcome, #1819 fit-statistic notes).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const engine = require('../../shared/multivariate-ma.js');
require('../../shared/stats-qt.js');
const est = require('../estimators.js'), inf = require('../inference.js'), mr = require('../metareg.js');
const { bestLogLik } = require('./rbug-mixmeta-multivariate-ma-independent.cjs');
const { page } = require('./page-harness.cjs');
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), what + ': ' + a + ' vs ' + b);
const B = [[0.47, 0.0075, -0.32, 0.0077, 0.0030], [0.20, 0.0057, -0.60, 0.0008, 0.0009], [0.40, 0.0021, -0.12, 0.0014, 0.0007],
  [0.26, 0.0029, -0.31, 0.0015, 0.0009], [0.56, 0.0148, -0.39, 0.0304, 0.0072]];
const rowsOf = a => a.map(r => ({ y: [r[0], r[2]], v: [r[1], r[3]], cov: r[4] }));
const S = r => [[r.v[0], r.cov], [r.cov, r.v[1]]];
const fitOf = rows => engine.fit(rows.map(r => ({ y: r.y, S: S(r) })));
const text = a => a.map((r, i) => 'Trial ' + (i + 1) + ', ' + r.join(', ')).join('\n');
function run(p, data, mode, o1, o2) {
  p.w.AlmMvPage.load(data, mode || 'cov', o1 || 'PD', o2 || 'AL');
  const last = p.w._almLastMultivariate(), d = p.d;
  return { last, head: last ? d.getElementById('headline').innerHTML : d.getElementById('headline').textContent, omitted: d.getElementById('omitted').textContent,
    stats: d.getElementById('stats').innerHTML, diag: d.getElementById('likelihood-diagnostic').textContent, diagHidden: d.getElementById('likelihood-diagnostic').hidden };
}

// ---- class E: I2 beside Q, with and without an omitted row ----
test('E: I2 is max(0, (Q - df) / Q) of the Q shown, per outcome and overall, also when a row is omitted', () => {
  const rows = rowsOf(B), h = inf.compute(rows, fitOf(rows), 95).het;
  // direct: Q_j = sum (y_ij - mu_j)^2 / v_ij at the fixed-effect means; overall Q with the 2 x 2 within-study covariances
  [0, 1].forEach(j => { const w = rows.map(r => 1 / r.v[j]), mu = rows.reduce((t, r, i) => t + w[i] * r.y[j], 0) / w.reduce((a, b) => a + b, 0);
    const q = rows.reduce((t, r, i) => t + w[i] * Math.pow(r.y[j] - mu, 2), 0);
    // univariate fixed-effect Q differs from the multivariate one (the fixed means are fitted jointly): it bounds it
    assert.ok(h.Q[j + 1] >= q - 1e-9, 'Q at the joint fixed means is not below the univariate minimum: ' + h.Q[j + 1] + ' vs ' + q); });
  h.Q.forEach((q, i) => near(h.I2[i], Math.max(0, 100 * (q - h.df[i]) / q), 1e-12, 'I2 ' + i));
  near(h.I2[0], 93.76105055, 1e-8, 'I2 all'); near(h.I2[1], 72.85443063, 1e-8, 'I2 PD'); near(h.I2[2], 96.43143232, 1e-8, 'I2 AL');
  const used = rows.filter((_, i) => i !== 1), u = inf.compute(used, fitOf(used), 95).het;
  u.Q.forEach((q, i) => near(u.I2[i], Math.max(0, 100 * (q - u.df[i]) / q), 1e-12, 'I2 (4 rows) ' + i));
  near(u.I2[0], 74.39149201, 1e-8, 'I2 all, 4 rows'); near(u.I2[1], 64.16063810, 1e-8, 'I2 PD, 4 rows'); near(u.I2[2], 79.75246957, 1e-8, 'I2 AL, 4 rows');
  // homogeneous data: Q below df gives I2 = 0, not a negative number or NaN
  const hom = rowsOf([[0.30, 0.01, -0.30, 0.01, 0.002], [0.31, 0.01, -0.29, 0.012, 0.002], [0.29, 0.012, -0.31, 0.01, 0.002], [0.30, 0.011, -0.30, 0.01, 0.002]]);
  const z = inf.compute(hom, fitOf(hom), 95).het; assert.deepEqual(z.I2, [0, 0, 0]); assert.ok(z.p.every(v => v > 0.99 && v <= 1));
});

// ---- class A neighbours: few studies, boundaries ----
test('A: three and two studies: the reported REML and ML log-likelihoods are at the independent optimum, and a boundary is said', () => {
  const p = page();
  for (const k of [3, 4]) {
    const rows = rowsOf(B.slice(0, k)), f = fitOf(rows), ind = rows.map(r => ({ y: r.y, S: S(r), x: [1] }));
    assert.ok(f.logLik >= bestLogLik(ind, true, 21) + Math.log(k) - 1e-6, 'REML k=' + k);
    const ml = est.compute(rows, f, 95).estimators.ML; assert.ok(ml.logLik >= bestLogLik(ind, false, 22) - 1e-6, 'ML k=' + k);
  }
  const three = rowsOf(B.slice(0, 3)), f3 = fitOf(three);
  near(f3.logLik, 2.1392507630, 1e-8, 'REML logLik, k = 3'); near(f3.rho, 0.93508633, 1e-6, 'rho, k = 3');
  const ml3 = est.compute(three, f3, 95).estimators.ML; near(ml3.logLik, 4.6386, 1e-4, 'ML logLik, k = 3');
  assert.equal(ml3.rho, 1); assert.equal(ml3.boundary, 'rank one');
  // two studies: exact solution, correlation +/-1, and the page shows its boundary note
  const r2 = run(p, text(B.slice(0, 2)));
  assert.equal(r2.last.k, 2); assert.equal(Math.abs(r2.last.rho), 1); assert.equal(r2.diagHidden, false);
  assert.match(r2.diag, /^The fit is at a covariance boundary: a between-study variance is near zero or a correlation is near ±1\./);
  // perfectly collinear true effects: correlation 1 with the boundary note; identical studies: both variances 0, correlation not printed
  const perfect = [[0.1, 0.0001, 0.2, 0.0001, 0], [0.5, 0.0001, 1.0, 0.0001, 0], [0.9, 0.0001, 1.8, 0.0001, 0], [1.3, 0.0001, 2.6, 0.0001, 0], [-0.3, 0.0001, -0.6, 0.0001, 0]];
  const rp = run(p, text(perfect)); assert.equal(rp.last.rho, 1); assert.equal(rp.last.diagnostic.verdict, 'boundary maximum'); assert.equal(rp.diagHidden, false);
  const hom = [[0.30, 0.01, -0.30, 0.01, 0.002], [0.31, 0.01, -0.29, 0.012, 0.002], [0.29, 0.012, -0.31, 0.01, 0.002], [0.30, 0.011, -0.30, 0.01, 0.002]];
  const rh = run(p, text(hom)); assert.equal(rh.last.rho, null); assert.equal(JSON.stringify(rh.last.G), '[[0,0],[0,0]]'); assert.equal(rh.diagHidden, false);
  assert.match(rh.stats, /Between-study ρ<\/span><span class='v'>—</);
  // the default example is an interior maximum and shows no boundary note
  const rd = run(p, p.w.AlmMvPage.EXAMPLE); assert.equal(rd.last.diagnostic.verdict, 'interior maximum'); assert.equal(rd.diagHidden, true); assert.equal(rd.diag, '');
});

// ---- class I neighbours: within-study correlation exactly at +/-1 ----
test('I: a within-study correlation typed as 1 or -1, or a covariance equal to sqrt(v1 v2), is refused or omitted with a reason', () => {
  const p = page(), H = p.w.AlmMvPage.EXAMPLE_HYP;
  for (const v of ['1', '-1', '1.0', '-1e0']) {
    const r = run(p, H.replace('0.78', v), 'r', 'SBP', 'DBP');
    assert.equal(r.omitted, 'k used = 9; 1 row omitted: line 2 (within-study r must satisfy |r| < 1).', v); assert.equal(r.last.k, 9);
  }
  const near1 = run(p, H.replace('0.78', '0.999999'), 'r', 'SBP', 'DBP'); assert.equal(near1.last.k, 10); assert.ok(near1.last.mu.every(Number.isFinite));
  const eq = B.map(x => x.slice()); eq[0][4] = Math.sqrt(eq[0][1] * eq[0][3]);
  const re = run(p, text(eq)); assert.equal(re.last, null); assert.match(re.head, /^Refused: Within-study covariance must be positive definite\. \(\|r\| ≥ 1 on line 1\)$/);
  for (const v of ['1', '-1']) {
    p.d.getElementById('f-rhow').value = v;
    const rr = run(p, B.map((x, i) => 'Trial ' + (i + 1) + ', ' + x.slice(0, 4).join(', ')).join('\n'), 'rhoW');
    assert.equal(rr.last, null); assert.equal(rr.head, 'Refused: Assumed within-study correlation must satisfy |ρw| < 1.');
  }
  p.d.getElementById('f-rhow').value = '0.5';
});

// ---- class A / K: very small and very large units ----
test('K: outcomes in units 1e-9 to 1e9 (and mixed) give the same fit: means, G, correlation, Q, I2 and logLik up to the unit change', () => {
  const rows = rowsOf(B), f = fitOf(rows), h = inf.compute(rows, f, 95).het, ml = est.compute(rows, f, 95).estimators.ML;
  for (const c of [[1e-9, 1e-9], [1e-6, 1e-6], [1e6, 1e6], [1e9, 1e9], [1e6, 1e-6]]) {
    const sc = rows.map(r => ({ y: [r.y[0] * c[0], r.y[1] * c[1]], v: [r.v[0] * c[0] * c[0], r.v[1] * c[1] * c[1]], cov: r.cov * c[0] * c[1] }));
    const g = fitOf(sc), tag = ' at units ' + c.join(' / ');
    [0, 1].forEach(j => { near(g.mu[j] / c[j], f.mu[j], 1e-9, 'mean' + tag); near(g.muSE[j] / c[j], f.muSE[j], 1e-8, 'SE' + tag); near(g.G[j][j] / c[j] / c[j], f.G[j][j], 1e-8, 'variance' + tag); });
    near(g.rho, f.rho, 1e-8, 'correlation' + tag); near(g.logLik, f.logLik - 4 * (Math.log(c[0]) + Math.log(c[1])), 1e-9, 'REML logLik' + tag);
    assert.equal(g.diagnostic.verdict, 'interior maximum', 'verdict' + tag);
    const hs = inf.compute(sc, g, 95).het; hs.Q.forEach((q, i) => { near(q, h.Q[i], 1e-9, 'Q' + tag); near(hs.I2[i], h.I2[i], 1e-9, 'I2' + tag); });
    const e = est.compute(sc, g, 95), m = e.estimators.ML;
    [0, 1].forEach(j => near(m.mu[j] / c[j], ml.mu[j], 1e-8, 'ML mean' + tag)); near(m.rho, ml.rho, 1e-7, 'ML correlation' + tag);
    // the moment and VC estimators are floored at sqrt(machine epsilon) in the outcome's own units, as in mvmeta; at
    // small units that floor dominates, and the page says so in a visible note (never silently)
    if (Math.min(c[0], c[1]) < 1) assert.match(est.floorNote(e), /floored at sqrt\(machine epsilon\)/, 'floor note' + tag); else assert.equal(est.floorNote(e), '');
  }
});

// ---- class G neighbour: nothing comparable-looking is printed for the estimators without a likelihood ----
test('G: the estimator table gives a log-likelihood only for REML and ML, on their own scales, and none for the moment and VC rows', () => {
  const rows = rowsOf(B), f = fitOf(rows), e = est.compute(rows, f, 95).estimators;
  assert.equal(est.describe('REML', e.REML), 'logLik 3.6918'); assert.equal(est.describe('ML', e.ML), 'logLik 5.8407');
  // R: mixmeta(method = "reml") logLik 3.69176769 (includes + 1/2 log|X'X| = log 5); ml 5.84065688
  near(e.REML.logLik, 3.69176769, 1e-7, 'REML'); near(e.ML.logLik, 5.84065688, 1e-7, 'ML');
  for (const m of ['MM', 'VC']) assert.doesNotMatch(est.describe(m, e[m]), /logLik|AIC|BIC/);
});

// ---- class H / I neighbours in the meta-regression panel ----
test('H: meta-regression refuses nearly collinear and nearly constant moderators, and fits a one-study dummy without inventing numbers', () => {
  const rows = rowsOf(B), D = X => ({ y: rows.map(x => x.y), S: rows.map(x => [x.v[0], x.cov, x.v[1]]), X, names: X[0].map((_, j) => 'x' + (j + 1)) });
  for (const method of ['REML', 'ML', 'FIXED']) {
    assert.match(mr.fit(D([[1, 2.0000001], [2, 4], [3, 6], [4, 8], [5, 10.0000002]]), { method }).reason, /collinear/);
    assert.match(mr.fit(D([[3], [3], [3], [3], [3.0000001]]), { method }).reason, /collinear \(or a moderator is constant\)/);
  }
  // a dummy for one study (that study has full leverage on the slope): finite, and at the independent optimum
  for (const method of ['REML', 'ML']) {
    const r = mr.fit(D([[1], [0], [0], [0], [0]]), { method }); assert.equal(r.status, 'ok');
    const b = bestLogLik(rows.map((x, i) => ({ y: x.y, S: S(x), x: [1, i === 0 ? 1 : 0] })), method === 'REML', 31);
    assert.ok(r.logLik >= b - 1e-6, method + ' ' + r.logLik + ' < ' + b);
    assert.ok(r.coef.every(c => Number.isFinite(c.est) && Number.isFinite(c.se) && c.se > 0 && Math.abs(c.est) < 10));
    // the slope of the dummy is study 1 minus the pooled rest, so its SE cannot be below the SE of study 1 alone
    assert.ok(r.coef[1].se >= Math.sqrt(rows[0].v[0]) && r.coef[3].se >= Math.sqrt(rows[0].v[1]), 'dummy SEs ' + r.coef[1].se + ', ' + r.coef[3].se);
  }
  // ML does not depend on the units of the moderator; the fitted Psi is the same in both units for REML too
  const yr = [1983, 1982, 1979, 1987, 1988], a = mr.fit(D(yr.map(v => [v])), { method: 'ML' }), b = mr.fit(D(yr.map(v => [v * 1000])), { method: 'ML' });
  near(a.logLik, 6.00429634, 1e-7, 'ML logLik (R: 6.004296)'); near(b.logLik, a.logLik, 1e-7, 'ML logLik, year x 1000'); near(b.AIC, a.AIC, 1e-6, 'AIC'); near(b.BIC, a.BIC, 1e-6, 'BIC');
  near(b.coef[1].est * 1000, a.coef[1].est, 1e-6, 'slope scales with the unit');
});

test('I: moderators are matched to studies by exact label; a typo, a case change or a duplicate refuses, and reserved names are ordinary labels', () => {
  // metareg-ui.js needs a few DOM calls the page double lacks only on the success path; its two pure helpers are used here
  const p = page();
  p.ctx.document.querySelectorAll = () => [];
  for (const f of ['metareg.js', 'metareg-ui.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), p.ctx);
  const ui = p.w.AlmMvMetaregUI, M = 'label, pubyear\nTrial 1, 1983\nTrial 2, 1982\nTrial 3, 1979\nTrial 4, 1987\nTrial 5, 1988';
  p.w.AlmMvPage.load(text(B), 'cov', 'PD', 'AL');
  const parsed = p.w.AlmMvPage.current().parsed, build = m => { const mods = ui.parseModerators(m); return mods.error ? mods : ui.build(parsed, mods); };
  const ok = build(M); assert.equal(ok.error, undefined); assert.deepEqual(JSON.parse(JSON.stringify(ok.data.X)), [[1983], [1982], [1979], [1987], [1988]]); assert.deepEqual(JSON.parse(JSON.stringify(ok.unused)), []);
  // rows in another order are matched by label, not by position
  const shuffled = build('label, pubyear\nTrial 5, 1988\nTrial 3, 1979\nTrial 1, 1983\nTrial 4, 1987\nTrial 2, 1982');
  assert.deepEqual(JSON.parse(JSON.stringify(shuffled.data.X)), [[1983], [1982], [1979], [1987], [1988]]);
  assert.equal(build(M.replace('Trial 5', 'Trial 6')).error, 'No moderator row for study "Trial 5". Every study used in the fit needs moderator values.');
  assert.equal(build(M.replace('Trial 5', 'trial 5')).error, 'No moderator row for study "Trial 5". Every study used in the fit needs moderator values.');
  assert.equal(build(M.replace('Trial 5', 'Trial 4')).error, 'Moderators: study label "Trial 4" appears more than once.');
  assert.match(build(M.replace('1988', 'NA')).error, /^Moderators, line 6 \(Trial 5\): every moderator value must be a number\.$/);
  const extra = build(M + '\nTrial 9, 1990'); assert.deepEqual(JSON.parse(JSON.stringify(extra.unused)), ['Trial 9']);
  // study labels that are property names of every JavaScript object
  p.w.AlmMvPage.load(text(B).replace('Trial 1', 'constructor').replace('Trial 2', '__proto__').replace('Trial 3', 'toString'), 'cov', 'PD', 'AL');
  const parsed2 = p.w.AlmMvPage.current().parsed, M2 = M.replace('Trial 1', 'constructor').replace('Trial 2', '__proto__').replace('Trial 3', 'toString');
  const res = ui.build(parsed2, ui.parseModerators(M2)); assert.equal(res.error, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(res.data.X)), [[1983], [1982], [1979], [1987], [1988]]);
  assert.match(ui.build(parsed2, ui.parseModerators(M)).error, /^No moderator row for studies "constructor", "__proto__", "toString"\./);
  // two studies with the same label cannot be matched
  p.w.AlmMvPage.load(text(B).replace('Trial 2', 'Trial 1'), 'cov', 'PD', 'AL');
  assert.match(ui.build(p.w.AlmMvPage.current().parsed, ui.parseModerators(M)).error, /^Study labels must be unique to match moderators; "Trial 1" appears more than once in the study data\.$/);
});
