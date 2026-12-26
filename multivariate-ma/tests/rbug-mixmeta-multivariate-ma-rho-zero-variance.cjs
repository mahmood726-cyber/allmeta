'use strict';
// mixmeta 1.2.2 fault register, rows 14-15 (a number that is not an estimate is printed as one), neighbouring case on
// this page: when one between-study variance is zero to rounding (6.998e-19 here, not exactly 0), the page printed a
// between-study correlation beside it. That number is not identified: the restricted likelihood is flat in it, and
// the same four studies typed in another order gave -0.093, +0.093 and -0.169 at the same logLik (-2.2512728142).
// The page already reports "undefined" when the variance is exactly 0; this test asks for the same when the fit's own
// diagnostic calls the variance zero. The default example must not change.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const engine = require('../../shared/multivariate-ma.js');
const plus = require('../plus.js');
const { page } = require('./page-harness.cjs');
// PD is the same in every study (0.30), AL varies widely: the between-study variance of PD is zero.
const Z = [['a', 0.30, 0.01, -0.9, 0.0001, 0], ['b', 0.30, 0.01, 1.0, 0.0001, 0], ['c', 0.30, 0.012, 1.8, 0.0001, 0], ['d', 0.30, 0.011, -2.6, 0.0001, 0]];
const ORDERS = [[0, 1, 2, 3], [3, 2, 1, 0], [1, 0, 3, 2], [2, 3, 0, 1]];
const study = r => ({ y: [r[1], r[3]], S: [[r[2], r[5]], [r[5], r[4]]] });
const text = rows => rows.map(r => r.join(', ')).join('\n');
function run(p, data) {
  p.w.AlmMvPage.load(data, 'cov', 'PD', 'AL');
  return { last: p.w._almLastMultivariate(), stats: p.d.getElementById('stats').innerHTML, results: p.d.getElementById('plus-results').value, interp: p.d.getElementById('plus-interpretation').textContent };
}

test('engine: no correlation is returned beside a between-study variance the diagnostic calls zero, in any row order', () => {
  const ll = [];
  for (const o of ORDERS) {
    const f = engine.fit(o.map(i => study(Z[i])));
    assert.deepEqual(f.diagnostic.boundary.zeroVariances.map(z => z.component), [0], 'PD variance is flagged zero');
    assert.ok(f.G[0][0] < 1e-12, 'PD variance ' + f.G[0][0]);
    assert.equal(f.rho, null, 'order ' + o.join('') + ': rho ' + f.rho + ' is not an estimate');
    ll.push(f.logLik);
  }
  ll.forEach(v => assert.ok(Math.abs(v - ll[0]) < 1e-9, 'same logLik in every order: ' + ll));
  assert.ok(Math.abs(ll[0] - (-2.2512728142)) < 1e-8);
});

test('page: the card, the results text and the stored result say the correlation is undefined', () => {
  const p = page();
  for (const o of ORDERS) {
    const r = run(p, text(o.map(i => Z[i])));
    assert.equal(r.last.rho, null);
    assert.match(r.stats, /Between-study ρ<\/span><span class='v'>—</, r.stats);
    assert.match(r.results, /The between-study variance of PD was estimated as zero; the between-study correlation is undefined\./);
    assert.doesNotMatch(r.results, /between-study correlation -?\d/);
    assert.match(r.interp, /The between-study variance of PD is estimated as zero, so the between-study correlation is undefined/);
  }
  // the outcome named is the one with the zero variance, also when it is the second outcome
  const swapped = Z.map(r => [r[0], r[3], r[4], r[1], r[2], r[5]]), s = run(p, text(swapped));
  assert.equal(s.last.rho, null);
  assert.match(s.results, /The between-study variance of AL was estimated as zero/);
});

test('other fits: the shared rule (variance <= 1e-10 x mean within-study variance) marks the same cases, and the tables use it', () => {
  const meanV = plus.meanWithin(Z.map(r => ({ v: [r[2], r[4]] })));
  assert.ok(Math.abs(meanV[0] - 0.01075) < 1e-12 && Math.abs(meanV[1] - 0.0001) < 1e-15);
  assert.equal(plus.rhoUndefined([[6.998e-19, -1.5e-10], [-1.5e-10, 3.8957]], meanV), true);   // REML fit above
  assert.equal(plus.rhoUndefined([[2.4e-40, 2.7e-20], [2.7e-20, 2.9218]], meanV), true);       // ML fit of the same data (printed rho = 1)
  assert.equal(plus.rhoUndefined([[0, 0], [0, 1]], meanV), true);
  assert.equal(plus.rhoUndefined([[0.0117, 0.0119], [0.0119, 0.0327]], [0.0054, 0.0082]), false); // Berkey
  // scale-free: the same data in units 1e-6 times smaller
  assert.equal(plus.rhoUndefined([[0.0117e-12, 0.0119e-12], [0.0119e-12, 0.0327e-12]], [0.0054e-12, 0.0082e-12]), false);
  for (const f of ['estimators-ui.js', 'metareg-ui.js']) assert.match(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), /AlmMvPlus\.rhoUndefined\(/, f);
});

test('default example (Berkey 1998) is unchanged: correlation 0.609', () => {
  const p = page(), r = run(p, p.w.AlmMvPage.EXAMPLE);
  assert.ok(Math.abs(r.last.rho - 0.6087986822824825) < 1e-9); assert.match(r.stats, /Between-study ρ<\/span><span class='v'>0\.609</);
  assert.match(r.results, /with between-study correlation 0\.609\./);
  // a rank-one fit with two positive variances still reports its boundary correlation
  const f = engine.fit([['a', 0.1, 0.0001, 0.2, 0.0001, 0], ['b', 0.5, 0.0001, 1.0, 0.0001, 0], ['c', 0.9, 0.0001, 1.8, 0.0001, 0], ['d', 1.3, 0.0001, 2.6, 0.0001, 0], ['e', -0.3, 0.0001, -0.6, 0.0001, 0]].map(study));
  assert.equal(f.rho, 1);
});

test('page: moments and VC rows with a variance raised from zero to the sqrt(eps) floor show no correlation either', () => {
  // AL is 0.50 in every study: both estimators floor its variance at 1.490e-8, and printed "0.0000" beside it.
  const data = text([['a', 0.21, 0.020, 0.50, 0.030, 0], ['b', -0.10, 0.015, 0.50, 0.012, 0], ['c', 0.55, 0.040, 0.50, 0.025, 0],
    ['d', 0.02, 0.010, 0.50, 0.018, 0], ['e', 0.33, 0.025, 0.50, 0.040, 0], ['f', 0.47, 0.012, 0.50, 0.022, 0]]);
  const rowsOf = (p) => p.d.getElementById('est-g-body').children.map(tr => tr.children.map(td => td.textContent));
  // the shared harness does not load the estimator panel: add it to the same context
  const withPanel = () => { const q = page(); q.d.querySelectorAll = () => [];
    for (const f of ['estimators.js', 'estimators-ui.js']) require('node:vm').runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), q.ctx);
    return q; };
  const p = withPanel(); run(p, data);
  const rows = rowsOf(p);
  assert.equal(rows.length, 4);
  for (const r of rows.slice(2)) { assert.match(r[2], /^1\.490e-8$/, r.join(' | ')); assert.equal(r[4], '—', r.join(' | ')); }
  // the default example keeps its four correlations
  const q = withPanel(); run(q, q.w.AlmMvPage.EXAMPLE);
  for (const r of rowsOf(q)) assert.match(r[4], /^-?\d\.\d{4}$/, r.join(' | '));
});
