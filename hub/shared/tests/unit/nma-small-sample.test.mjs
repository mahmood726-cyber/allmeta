// nma/small-sample-panel.js: Kenward-Roger intervals. Oracle: CRAN package NMA, method "NH" (validation/nma-kenward-roger).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const K = require('../../../../nma/small-sample-panel.js');
const read = (f) => JSON.parse(readFileSync(new URL('../../../../validation/nma-kenward-roger/' + f, import.meta.url), 'utf8'));
const nets = read('networks.json'), ref = read('reference.json');

test('estimates and intervals equal the R package NMA, multi-arm trials included', () => {
  assert.equal(nets.length, 5);
  for (const d of nets) {
    const r = K.analyse(d.rows), R = ref.networks[d.name].NMA;
    assert.equal(R.length, r.treatments.length - 1, d.name);
    // the package stops its REML iteration at a coarser tolerance: agreement within 0.1% of the interval width
    R.forEach((x, i) => { const c = r.contrasts[i], w = 1e-3 * (c.upper - c.lower); [c.est, c.lower, c.upper].forEach((v, q) => assert.ok(Math.abs(v - x[q]) < w, `${d.name} ${c.to}: ${v} vs ${x[q]}`)); });
  }
  assert.equal(nets.filter((d) => K.analyse(d.rows).multiArm > 0).length, 4);
});

test('the reference, the row order, the direction and the units do not change an interval', () => {
  const rows = nets[2].rows, a = K.analyse(rows);
  const get = (r, x, y) => { const c = r.contrasts.find((q) => (q.from === x && q.to === y) || (q.from === y && q.to === x)); return c.from === x ? [c.lower, c.upper, c.df] : [-c.upper, -c.lower, c.df]; };
  const near = (p, q, s) => p.forEach((v, i) => assert.ok(Math.abs(v - q[i] * (i < 2 ? s : 1)) < 1e-5 * Math.max(1, Math.abs(v)), `${v} vs ${q[i]}`));
  const c = K.analyse(rows, { ref: 'C' }), f = K.analyse(rows.slice().reverse().map((r) => ({ study: r.study, t1: r.t2, t2: r.t1, est: -r.est, se: r.se })));
  const u = K.analyse(rows.map((r) => ({ ...r, est: 100 * r.est, se: 100 * r.se })));
  for (const [x, y] of [['A', 'B'], ['B', 'D'], ['C', 'D']]) { near(get(c, x, y), get(a, x, y), 1); near(get(f, x, y), get(a, x, y), 1); near(get(u, x, y), get(a, x, y), 100); }
});

test('the standard error is never below the REML one and the degrees of freedom never below 3', () => {
  for (const d of nets) for (const c of K.analyse(d.rows).contrasts) { assert.ok(c.seKR >= c.se * (1 - 1e-12)); assert.ok(c.df >= 3); assert.ok(c.upper - c.lower > c.zUpper - c.zLower); }
});

test('no degrees of freedom, or a network in two parts: refused with the reason', () => {
  const row = (study, t1, t2) => ({ study, t1, t2, est: 0.1, se: 0.2 });
  assert.throws(() => K.analyse([row('a', 'A', 'B'), row('b', 'B', 'C')]), /no degrees of freedom/);
  assert.throws(() => K.analyse([row('a', 'A', 'B'), row('b', 'A', 'B'), row('c', 'C', 'D'), row('d', 'C', 'D')]), /disconnected|singular/);
});

test('names are safe in the CSV and in the R script', () => {
  const s = (t) => (t === 'B' ? '=1+1,"x"' : t), r = K.analyse(nets[1].rows.map((x) => ({ ...x, t1: s(x.t1), t2: s(x.t2) })));
  assert.match(K.csv(r), /"'=1\+1,""x"""/); assert.match(K.rScript(r), /"=1\+1,\\"x\\""/);
});
