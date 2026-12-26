'use strict';
// Leave-one-out refits (rare-events-glmm/leave-one-out.js) against metafor::rma.glmm refitted without each study
// (validation/glmm-leave-one-out/results, written by r-reference.R).
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const P = require('../leave-one-out.js'), G = require('../../shared/rare-events-glmm.js');
const dir = path.join(__dirname, '../../validation/glmm-leave-one-out/results');
const csv = f => fs.readFileSync(path.join(dir, f), 'utf8').trim().split(/\r?\n/).filter(l => !l.startsWith('#')).slice(1).map(l => l.split(','));
const rows = csv('data.csv').filter(r => r[0] === 'hine1989').map(r => ({ label: 'S' + r[1], events_T: +r[2], n_T: +r[3], events_C: +r[4], n_C: +r[5] }));
const sparse = label => [[0, 100, 4, 100], [0, 90, 3, 95], [5, 120, 4, 118]].map((v, i) => ({ label: label + i, events_T: v[0], n_T: v[1], events_C: v[2], n_C: v[3] }));

// CM.EL: rma.glmm has no usable fit for 5 of the 7 data sets (RESULTS.md), so that model is held to the base-R integration as well.
const exact = [...fs.readFileSync(path.join(dir, 'diagnose.txt'), 'utf8').matchAll(/^without (\d) +theta (\S+) se (\S+)/gm)].map(m => m.slice(1).map(Number));
test('hine1989, CM.EL: every refit equals the base-R likelihood by integration', () => {
  const x = P.run('CM.EL', rows); assert.equal(exact.length, 7);
  for (const [i, b, se] of exact) { const p = i ? x.rows[i - 1] : { theta: x.full.theta, se: x.full.se_theta }; assert.ok(Math.abs(p.theta - b) < 1e-5 && Math.abs(p.se - se) < 1e-5, `without ${i}`); }
});
test('hine1989: every refit equals rma.glmm without that study, where R has a usable fit', () => {
  let n = 0;
  for (const m of P.MODELS) {
    const x = P.run(m, rows), ref = csv('r-fits.csv').filter(r => r[0] === 'hine1989' && r[1] === m && r[3] !== 'NA' && Number(r[4]) > 1e-4); assert.equal(ref.length, m === 'CM.EL' ? 2 : 7, m);
    for (const r of ref) {
      const i = +r[2], p = i ? x.rows[i - 1] : { theta: x.full.theta, se: x.full.se_theta }; n++;
      assert.ok(Math.abs(p.theta - r[3]) < 1e-3 && Math.abs(p.se - r[4]) < 1e-3, `${m} without ${i}: ${p.theta} (${p.se}) vs R ${r[3]} (${r[4]})`);
    }
  }
  assert.equal(n, 16);
});
test('the measures follow their definitions', () => {
  const x = P.run('UM.FS', rows), r = x.rows[5], f = G.fitModel('UM.FS', rows.slice(0, 5));
  assert.equal(r.theta, f.theta); assert.equal(r.change, x.full.theta - f.theta);
  assert.ok(Math.abs(r.dfbetas - r.change / f.se_theta) < 1e-12 && Math.abs(r.cook - (r.change / x.full.se_theta) ** 2) < 1e-12);
  assert.equal(r.flips, true); assert.equal(x.rows[0].flips, false);
});
test('a study without events changes nothing; the input is not altered', () => {
  const more = [...rows, { label: 'empty', events_T: 0, n_T: 50, events_C: 0, n_C: 60 }], copy = JSON.stringify(more), r = P.run('CM.EL', more).rows[6];
  assert.ok(r.uninformative && Math.abs(r.change) < 1e-12); assert.equal(JSON.stringify(more), copy);
});
test('a refit that is impossible is reported for that study only', () => {
  const x = P.run('UM.FS', sparse('S'));
  assert.equal(x.rows[2].ok, false); assert.ok(x.rows[2].error.length > 10); assert.ok(x.rows[0].ok && x.rows[1].ok);
});
test('bad input fails closed', () => {
  assert.throws(() => P.run('UM.RS', rows), /offered for/); assert.throws(() => P.run('UM.FS', rows.slice(0, 2)), /At least 3/);
  assert.throws(() => P.parse('A, 1.5, 10, 2, 10'), /Line 1/); assert.throws(() => P.parse('A, 11, 10, 2, 10'), /Line 1/); assert.throws(() => P.parse('A, 1, 10'), /Line 1/);
});
test('the R script carries labels safely and writes NA for a missing fit', () => {
  const s = sparse('a"b\u00e9'), t = P.rScript(s, P.run('UM.FS', s));
  assert.ok(t.includes('"a\\"b\\u00e90"')); assert.match(t, /, NA\),/); assert.doesNotMatch(t, /undefined|NaN|null/); assert.match(t, /rhoend = 1e-10/);
  const e = P.rScript(rows, P.run('CM.EL', rows)); assert.match(e, /integrate\(/); assert.doesNotMatch(e, /library\(|undefined|NaN/);
});
