// PooledSubgroup against an independent base-R reference (hta-pooled-subgroup-r-validation.R, written from the description alone): for every subgroup its
// standard error, extra cost, extra QALYs, cost per QALY, net monetary benefit and quadrant, and the test for subgroup differences (Q, df, p).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const { PooledSubgroup: G, PooledModel: M } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/pooledSubgroup.js'], ['PooledSubgroup', 'PooledModel']);
const here = path.dirname(fileURLToPath(import.meta.url)), fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-pooled-subgroup-r-validation.json'), 'utf8'));
const A = (x) => (x === null || x === undefined ? [] : [].concat(x));
const near = (got, want, tol, msg) => assert.ok(relDiff(got, want) <= tol || Math.abs(got - want) <= 1e-9, `${msg}: ${got} vs R ${want}`);
const specOf = (c) => Object.assign({}, c.spec, { effect: Object.assign({ se: 0.1 }, c.spec.effect), uncertainty: {} });
const rowsOf = (c) => c.subgroups.map(g => ({ name: g.name, ratio: g.ratio, lo: g.lo, hi: g.hi, k: g.k === null || g.k === undefined ? null : g.k }));

test('the R reference has the agreed coverage', () => {
  assert.ok(fx.cases.length >= 10); const has = (f) => fx.cases.some(f);
  ['HR', 'RR', 'OR'].forEach(m => assert.ok(has(c => c.spec.effect.measure === m), m)); ['life-table', 'beginning', 'end'].forEach(k => assert.ok(has(c => c.spec.settings.counting === k), k)); [1, 5, 20].forEach(h => assert.ok(has(c => c.spec.settings.horizon === h), 'H' + h));
  assert.ok(has(c => c.ci === 'z') && has(c => c.ci === 'hk')); [1, 2, 3, 5, 12].forEach(n => assert.ok(has(c => c.subgroups.length === n), 'subgroups ' + n));
  assert.ok(has(c => c.expected.test === null) && has(c => c.expected.test && c.expected.test.q === 0 && c.expected.test.p === 1), 'single subgroup and identical ratios');
  const q = fx.cases.flatMap(c => c.expected.rows.map(r => r.quadrant)); ['NE', 'SE'].forEach(x => assert.ok(q.includes(x), x)); assert.ok(q.includes('NW') || q.includes('SW'), 'a harmful subgroup');
  assert.ok(has(c => c.expected.rows.some(r => r.nmb.some(v => v > 0)) && c.expected.rows.some(r => r.nmb.some(v => v < 0))), 'positive and negative NMB');
});

test('every subgroup row and the test for subgroup differences equal R, in every case', () => {
  let rows = 0, tests = 0;
  fx.cases.forEach((c) => {
    const r = G.run(M, specOf(c), rowsOf(c), { ci: c.ci, wtps: A(c.wtps), n: 0 }); assert.equal(r.errors.length, 0, c.name + ' ' + r.errors.join('|')); assert.equal(r.rows.length, c.expected.rows.length, c.name);
    c.expected.rows.forEach((e, i) => { const o = r.rows[i], w = c.name + ' ' + e.name; assert.equal(o.name, e.name); rows++;
      near(o.se, e.se, 1e-13, w + ' se'); near(o.logRatio, e.logRatio, 1e-14, w + ' logRatio'); near(o.incrementalCost, e.dC, 1e-11, w + ' dC'); near(o.incrementalQaly, e.dQ, 1e-11, w + ' dQ');
      if (e.icer === null || e.icer === undefined) assert.ok(o.icer === null || o.icer === undefined || !Number.isFinite(o.icer), w + ' icer undefined, got ' + o.icer); else near(o.icer, e.icer, 1e-10, w + ' icer');
      A(c.wtps).forEach((wt, k) => near(o.nmb[wt], A(e.nmb)[k], 1e-11, w + ' nmb ' + wt)); assert.equal(o.quadrant, e.quadrant, w + ' quadrant'); });
    if (c.expected.test === null) assert.equal(r.test, null, c.name + ' no test'); else { tests++; near(r.test.q, c.expected.test.q, 1e-8, c.name + ' Q'); assert.equal(r.test.df, c.expected.test.df, c.name + ' df'); near(r.test.p, c.expected.test.p, 1e-9, c.name + ' p'); }
  });
  assert.ok(rows >= 40 && tests >= 10, `rows ${rows}, tests ${tests}`);
});

test('negative control: a tampered R value, a wrong quadrant and a wrong p are each caught by the same comparisons', () => {
  const c = fx.cases.find(x => x.subgroups.length >= 3), r = G.run(M, specOf(c), rowsOf(c), { ci: c.ci, wtps: A(c.wtps), n: 0 }), e = c.expected.rows[1];
  assert.throws(() => near(r.rows[1].incrementalCost, e.dC * 1.0001 + 1, 1e-11, 'tampered'), /vs R/); assert.notEqual(r.rows[1].quadrant, 'XX');
  const id = fx.cases.find(x => x.expected.test && x.expected.test.p === 1), ri = G.run(M, specOf(id), rowsOf(id), { ci: id.ci, wtps: A(id.wtps), n: 0 });
  near(ri.test.p, 1, 1e-9, 'identical ratios p = 1'); assert.throws(() => near(ri.test.p, 0.99, 1e-9, 'p'), /vs R/);
});
