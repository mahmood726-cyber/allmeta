'use strict';
// Pinning tests against the mixmeta 1.2.2 fault register (rows 2-3, 7-8, 13-15, 21, 24-26, 33, 68; classes B, E, G,
// H, I, J). Each test runs the page (tests/page-harness.cjs) or its engines on the input that makes mixmeta go wrong
// and compares with direct algebra or with R values noted beside the assertion (R 4.5.1, mixmeta 1.2.2 under webR).
// Weak claim only: the page does not show these specific faults on these inputs.
const { test } = require('node:test'), assert = require('node:assert/strict');
const engine = require('../../shared/multivariate-ma.js');
require('../../shared/stats-qt.js');
const est = require('../estimators.js'), inf = require('../inference.js'), mr = require('../metareg.js');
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
  const last = p.w._almLastMultivariate();
  // the element double keeps textContent and innerHTML apart: the headline of a successful fit is written as innerHTML
  return { last, head: last ? p.d.getElementById('headline').innerHTML : p.d.getElementById('headline').textContent, omitted: p.d.getElementById('omitted').textContent, stats: p.d.getElementById('stats').innerHTML };
}

// ---- class B (rows 2, 3, 19, 20): a missing outcome must not be read as an observed 0 ----
test('B: a row with a missing outcome is omitted and named, whether or not its variance is typed; it is never fitted as 0', () => {
  const p = page(), full = rowsOf(B), cc = fitOf(full.filter((_, i) => i !== 1));
  for (const cell of ['NA', '', 'NaN', '.', '-']) {
    for (const withVar of [true, false]) {
      const a = B.map(r => r.slice()); a[1][2] = cell; if (!withVar) { a[1][3] = 'NA'; a[1][4] = 'NA'; }
      const r = run(p, text(a));
      assert.match(r.omitted, /^k used = 4; 1 row omitted: line 2 \(missing or non-numeric value\)\.$/, JSON.stringify(cell));
      assert.equal(r.last.k, 4); assert.equal(r.last.labels.join('|'), 'Trial 1|Trial 3|Trial 4|Trial 5');
      near(r.last.mu[0], cc.mu[0], 1e-12, 'PD = complete-case fit'); near(r.last.mu[1], cc.mu[1], 1e-12, 'AL = complete-case fit');
    }
  }
  // mixmeta 1.2.2 on the same four complete studies: 0.40523837, -0.26223764 (its default tolerance)
  near(cc.mu[0], 0.40523837, 1e-5, 'PD vs mixmeta complete case'); near(cc.mu[1], -0.26223764, 1e-5, 'AL vs mixmeta complete case');
  // the faulty reading (AL of study 2 = 0 with its typed variance) gives another answer, so the two cannot be confused
  const zero = B.map(r => r.slice()); zero[1][2] = 0; const z = fitOf(rowsOf(zero));
  assert.ok(Math.abs(z.mu[1] - cc.mu[1]) > 0.01, 'a fitted 0 would move AL: ' + z.mu[1]);
  // estimators panel: BLUPs only for the studies used
  const used = full.filter((_, i) => i !== 1), e = est.compute(used, cc, 95);
  assert.equal(e.status, 'ok'); assert.equal(e.estimators.REML.blup.length, 4);
  assert.equal(est.compute(full, cc, 95).status, 'refused', 'a fit of 4 studies cannot be paired with 5 rows');
});

// ---- class E (rows 6-8): Q and I2 ----
test('E: outcome-specific Q is finite and equals direct algebra; with an omitted row it is the Q of the rows used', () => {
  const rows = rowsOf(B), r = inf.compute(rows, fitOf(rows), 95);
  // register row 7: true values 14.7354 and 112.0898 (mixmeta via addSlist printed 0 and 0)
  near(r.het.Q[1], 14.73537, 1e-6, 'Q PD'); near(r.het.Q[2], 112.08979, 1e-6, 'Q AL'); near(r.het.Q[0], 128.22672, 1e-6, 'Q all');
  [0, 1].forEach(j => { let q = 0; rows.forEach(s => { q += Math.pow(s.y[j] - r.fe.mu[j], 2) / s.v[j]; }); near(r.het.Q[j + 1], q, 1e-12, 'direct sum ' + j); });
  const used = rows.filter((_, i) => i !== 1), u = inf.compute(used, fitOf(used), 95);
  // mixmeta 1.2.2 qtest on the four complete studies: 23.429713, 8.370685, 14.816622 on 6, 3, 3 df
  near(u.het.Q[0], 23.429713, 1e-6, 'Q all (4 rows)'); near(u.het.Q[1], 8.370685, 1e-6, 'Q PD (4 rows)'); near(u.het.Q[2], 14.816622, 1e-6, 'Q AL (4 rows)');
  assert.deepEqual(u.het.df, [6, 3, 3]); assert.ok(u.het.p.every(x => x > 0 && x < 1)); assert.ok(u.het.I2.every(Number.isFinite));
});

// ---- class G (rows 11, 13, 19): parameter counts behind AIC / BIC ----
test('G: AIC and BIC use the full count of covariance parameters (3 for two outcomes), and BIC uses the log of the stated n', () => {
  const rows = rowsOf(B), f = fitOf(rows), s = inf.compute(rows, f, 95).fitstats;
  assert.equal(s.parms, 5); near(s.AIC, -2 * f.logLik + 10, 1e-12, 'AIC'); near(s.BIC, -2 * f.logLik + 5 * Math.log(8), 1e-12, 'BIC log(2k - 2)');
  const data = { y: rows.map(r => r.y), S: rows.map(r => [r.v[0], r.cov, r.v[1]]), X: [[1983], [1982], [1979], [1987], [1988]], names: ['pubyear'] };
  for (const [method, npar, nobs] of [['REML', 7, 6], ['ML', 7, 10], ['FIXED', 4, 10]]) {
    const r = mr.fit(data, { method }); assert.equal(r.status, 'ok'); assert.equal(r.npar, npar, method);
    near(r.AIC, -2 * r.logLik + 2 * npar, 1e-12, method + ' AIC'); near(r.BIC, -2 * r.logLik + Math.log(nobs) * npar, 1e-12, method + ' BIC');
  }
  // the MM and VC estimators (mixmeta counts 1 covariance parameter for them) are shown without logLik, AIC or BIC
  const e = est.compute(rows, f, 95).estimators;
  for (const m of ['MM', 'VC']) for (const key of ['logLik', 'AIC', 'BIC', 'df']) assert.equal(e[m][key], undefined, m + '.' + key);
});

// ---- class H (rows 14, 15, 33, 41, 42, 47): degenerate fits ----
test('H: one study, non-positive variances, saturated and collinear meta-regressions are refused with a reason', () => {
  const p = page();
  let r = run(p, text(B.slice(0, 1)));
  assert.equal(r.last, null); assert.equal(r.head, 'Enter ≥ 2 studies.'); assert.equal(r.stats, '');
  assert.throws(() => engine.fit([{ y: [1, 2], S: [[1, 0], [0, 1]] }]), /k>=2/); assert.throws(() => engine.fitUnivariate([1], [1]), /k>=2/);
  const rows = rowsOf(B), f = fitOf(rows);
  assert.equal(est.compute(rows.slice(0, 1), f, 95).status, 'refused'); assert.equal(inf.compute(rows.slice(0, 1), f, 95).status, 'refused');
  const bad = B.map(x => x.slice()); bad[1][1] = 0; bad[2][3] = -0.0014;
  r = run(p, text(bad));
  assert.match(r.omitted, /^k used = 3; 2 rows omitted: line 2 \(variance must be > 0\); line 3 \(variance must be > 0\)\.$/);
  assert.equal(r.last.k, 3);
  // two studies: every estimator returns a finite covariance of the size of the data (mixmeta mm on a saturated model: 4.6e14)
  const two = rows.slice(0, 2), e2 = est.compute(two, fitOf(two), 95).estimators;
  for (const m of ['REML', 'ML', 'MM', 'VC']) { assert.equal(e2[m].status, 'ok', m); assert.ok(e2[m].G.every(row => row.every(v => Number.isFinite(v) && Math.abs(v) < 1)), m + ' G ' + JSON.stringify(e2[m].G)); }
  const D = X => ({ y: rows.map(x => x.y), S: rows.map(x => [x.v[0], x.cov, x.v[1]]), X, names: X[0].map((_, j) => 'x' + (j + 1)) });
  for (const method of ['REML', 'ML', 'FIXED']) {
    const sat = mr.fit(D([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 0, 0]]), { method });
    assert.equal(sat.status, 'refused', method); assert.match(sat.reason, /Too few studies: 10 observations for 10 coefficients/);
    const col = mr.fit(D([[1, 2], [2, 4], [3, 6], [4, 8], [5, 10]]), { method }); assert.equal(col.status, 'refused'); assert.match(col.reason, /collinear/);
    const con = mr.fit(D([[3], [3], [3], [3], [3]]), { method }); assert.equal(con.status, 'refused'); assert.match(con.reason, /constant/);
  }
  const near3 = mr.fit(D([[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0], [0, 0, 0]]), { method: 'REML' });
  assert.equal(near3.status, 'refused'); assert.match(near3.reason, /10 observations, 8 coefficients and 3 between-study covariance parameters/);
  const neg = mr.fit({ y: rows.map(x => x.y), S: rows.map((x, i) => [i ? x.v[0] : -x.v[0], x.cov, x.v[1]]), X: [[1], [2], [3], [5], [4]], names: ['x'] });
  assert.equal(neg.status, 'refused'); assert.match(neg.reason, /^Study 1: /);
});

// ---- class I (rows 21, 26): impossible or asymmetric within-study covariance ----
test('I: a non-positive-definite or asymmetric within-study covariance is refused, and the line is named', () => {
  const p = page(), bad = B.map(x => x.slice()); bad[0][4] = 0.0090;                     // |r| = 1.18 in study 1
  const r = run(p, text(bad));
  assert.equal(r.last, null); assert.match(r.head, /^Refused: Within-study covariance must be positive definite\. \(\|r\| ≥ 1 on line 1\)$/);
  const hyp = p.w.AlmMvPage.EXAMPLE_HYP.replace('0.78', '1.0').replace('0.45', '-1.2');
  assert.match(run(p, hyp, 'r', 'SBP', 'DBP').omitted, /^k used = 8; 2 rows omitted: line 2 \(within-study r must satisfy \|r\| < 1\); line 3 \(within-study r must satisfy \|r\| < 1\)\.$/);
  const ok = { y: [0, 1], S: [[1, 0], [0, 1]] };
  assert.throws(() => engine.fit([{ y: [1, 2], S: [[1, 0.5], [0.2, 1]] }, ok, ok]), /must be symmetric/);
  assert.throws(() => engine.fit([{ y: [1, 2], S: [[1, 999], [0.2, 1]] }, ok, ok]), /must be symmetric/);
  // register row 26: correlations .9, .9, -.9 (smallest eigenvalue -0.8) are not a correlation matrix
  assert.throws(() => engine.fit([1, 2, 3].map(i => ({ y: [i, 2 * i, 1], S: [[1, 0.9, 0.9], [0.9, 1, -0.9], [0.9, -0.9, 1]] }))), /positive definite/);
});

// ---- class J (rows 24, 25, 68): display ----
// The page harness loads the pooled card only; add the three result panels and their engines to the same context.
// spans stands for the "<span class=...-lv>" level labels in the column headings.
function panels() {
  const q = page(), spans = new Map();
  q.d.querySelectorAll = sel => { if (!spans.has(sel)) spans.set(sel, { textContent: '95' }); return [spans.get(sel)]; };
  for (const f of ['inference.js', 'inference-ui.js', 'estimators.js', 'estimators-ui.js', 'metareg.js', 'metareg-ui.js'])
    require('node:vm').runInContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8'), q.ctx);
  return Object.assign(q, { spans });
}
test('J: very small p-values stay positive until they underflow, and are never written as 0', () => {
  // R: 2 * pnorm(-30) = 9.8134278543e-198; pchisq(1400, 3, lower.tail = FALSE) = 2.9456193610e-303;
  //    pchisq(128.226716212968, 8, lower.tail = FALSE) = 6.5931313323e-24
  near(engine.zTest(3, 0.1).p / 9.8134278543e-198, 1, 1e-8, 'p at z = 30');
  near(engine.chisqSF(1400, 3) / 2.9456193610e-303, 1, 1e-8, 'chi-square upper tail');
  const rows = rowsOf(B), h = inf.compute(rows, fitOf(rows), 95).het; near(h.p[0] / 6.5931313323e-24, 1, 1e-8, 'Q p');
  const p = page(), fp = p.w.AlmMvPlus.fmt.p;
  for (const v of [0, 1e-300, 9.8e-198, 9.9e-5]) assert.equal(fp(v), '<0.0001', String(v));
  assert.equal(fp(0.00012), '0.0001'); assert.equal(fp(NaN), '\u2014');
  // what the three panels actually show, on data with very large z (pooled means near 5, tiny variances)
  const q = panels();
  run(q, text([0, 1, 2, 3, 4].map(i => [5 + i / 10, 0.0001, -4 - i / 20, 0.0001, 0])));
  q.d.getElementById('mr-data').value = [1, 2, 3, 5, 4].map((x, i) => 'Trial ' + (i + 1) + ', ' + x).join('\n');
  q.d.getElementById('mr-method').value = 'FIXED'; q.w.AlmMvMetaregUI.fit();
  const cells = (id, col) => q.d.getElementById(id).children.map(tr => tr.children[col].textContent);
  const columns = { 'inf-het-body': cells('inf-het-body', 3), 'inf-fe-body': cells('inf-fe-body', 4), 'est-mu-body': cells('est-mu-body', 4), 'mr-coef-body': cells('mr-coef-body', 4) };
  for (const [id, col] of Object.entries(columns)) {
    assert.ok(col.length >= 2, id + ' rendered: ' + col);
    for (const v of col) assert.ok(v === '< 0.0001' || (/^\d\.\d{4}$/.test(v) && Number(v) >= 0.0001), id + ' p cell: ' + v);
    assert.ok(col.includes('< 0.0001'), id + ' has a very small p: ' + col);
  }
  // p-values written inside a sentence
  const sentences = cells('inf-joint-body', 1).concat(cells('mr-tests-body', 1)).filter(t => /\bp\b/.test(t));
  assert.ok(sentences.length >= 3, 'sentences with p: ' + sentences.length);
  for (const t of sentences) for (const m of t.matchAll(/\bp (?:= )?(< 0\.0001|[\d.eE+-]+)/g)) assert.ok(m[1] === '< 0.0001' || Number(m[1]) >= 0.0001, 'in "' + t + '": p ' + m[1]);
  const mrP = mr.fit({ y: rows.map(r => [r.y[0] + 3, r.y[1]]), S: rows.map(r => [r.v[0], r.cov, r.v[1]]), X: [[1], [2], [3], [5], [4]], names: ['x'] }, { method: 'FIXED' });
  assert.ok(mrP.coef.some(c => Math.abs(c.z) > 10 && Math.abs(c.z) < 37), 'a coefficient with 10 < |z| < 37: ' + mrP.coef.map(c => c.z));
  mrP.coef.forEach(c => { if (Math.abs(c.z) < 37) assert.ok(c.p > 0, 'meta-regression p at z = ' + c.z + ': ' + c.p); });
});
test('J: confidence levels 97.5 and 99.5 are used and labelled as typed (not 98% and 100%)', () => {
  const rows = rowsOf(B), f = fitOf(rows);
  // R: qnorm(0.9875) = 2.2414027276
  const a = inf.compute(rows, f, 97.5); assert.equal(String(a.level), '97.5'); near((a.re.hi[0] - a.re.mu[0]) / a.re.se[0], 2.2414027276, 1e-8, 'z at 97.5');
  for (const L of [97.5, 99.5, '99.5']) {
    assert.equal(String(inf.compute(rows, f, L).level), String(Number(L))); assert.equal(String(est.compute(rows, f, L).level), String(Number(L)));
    assert.equal(String(mr.fit({ y: rows.map(r => r.y), S: rows.map(r => [r.v[0], r.cov, r.v[1]]), X: [[1], [2], [3], [5], [4]], names: ['x'] }, { level: Number(L) }).level), String(Number(L)));
  }
  // what the three panels print when the level is typed
  for (const L of ['97.5', '99.5', '99.9']) {
    const q = panels();
    for (const id of ['inf-level', 'est-level', 'mr-level']) q.d.getElementById(id).value = L;
    run(q, text(B));
    q.d.getElementById('mr-data').value = [1, 2, 3, 5, 4].map((x, i) => 'Trial ' + (i + 1) + ', ' + x).join('\n');
    q.d.getElementById('mr-method').value = 'REML'; q.w.AlmMvMetaregUI.fit();
    assert.equal(q.d.getElementById('inf-status').textContent, 'k = 5 studies; confidence level ' + L + '%.');
    assert.equal(q.d.getElementById('est-status').textContent, 'k = 5 studies; level ' + L + '%.');
    assert.ok(q.d.getElementById('mr-status').textContent.endsWith('level ' + L + '%.'), q.d.getElementById('mr-status').textContent);
    for (const cls of ['.inf-lv', '.est-lv', '.mr-lv']) assert.equal(q.spans.get(cls).textContent, L, cls + ' column headings');
  }
});
test('J: outcomes named "DNA" and "NA" and a study labelled "NA" keep their names', () => {
  const p = page(), r = run(p, text(B).replace('Trial 2', 'NA'), 'cov', 'DNA', 'NA');
  assert.equal(r.last.outcomes.join('|'), 'DNA|NA'); assert.equal(r.last.labels.slice(0, 2).join('|'), 'Trial 1|NA');
  assert.match(r.stats, />DNA pooled</); assert.match(r.stats, />NA pooled</); assert.match(r.stats, />Between-study SD DNA</); assert.match(r.stats, />Between-study SD NA</);
  assert.equal(r.last.k, 5);
});
