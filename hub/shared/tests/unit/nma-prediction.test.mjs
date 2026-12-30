// nma/prediction-panel.js: prediction intervals averaged over the distribution of tau2. Oracles in validation/nma-prediction.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const P = require('../../../../nma/prediction-panel.js');
const read = (f) => JSON.parse(readFileSync(new URL('../../../../validation/nma-prediction/' + f, import.meta.url), 'utf8'));
const nets = read('networks.json'), ref = read('reference.json').largestDifferenceRelativeToWidth;
const close = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

test('the module gives the intervals that R checked, and R agreed', () => {
  assert.equal(nets.length, 5);
  for (const d of nets) {
    const r = P.analyse(d.rows);
    r.contrasts.forEach((c, i) => { const w = c.upper - c.lower; close(c.lower, d.page[i][0], 1e-8 * w, d.name); close(c.upper, d.page[i][1], 1e-8 * w, d.name); close(c.plainLower, d.plain[i][0], 1e-8 * w, d.name); close(c.plainUpper, d.plain[i][1], 1e-8 * w, d.name); });
    assert.ok(ref[d.name].netmetaDefault < 1e-6, 'one tau2 column = netmeta');
    assert.ok(ref[d.name].PINMA_KR < 1e-3, 'the Kenward-Roger column of the simulation = PINMA');
    assert.ok(ref[d.name].bruteForce < 0.02, 'averaged column = simulation from the same distribution');
  }
});

test('the distribution of tau2 is a distribution, and Q at its quantiles has the chi-square quantiles', () => {
  const E = globalThis.AlmNmaMultiarm, d = nets[2], f = E.fit(d.rows, { model: 're', method: 'DL', ref: 'A' }), asm = E.assemble(E.buildStudies(d.rows).studies, f.treatments, 'A');
  const g = P.tauGrid(asm, asm.y || asm.Y, f.df); close(g.reduce((s, x) => s + x.p, 0), 1, 1e-12, 'sum');
  g.forEach((x, i) => { assert.ok(x.p >= 0); if (i) assert.ok(x.S >= g[i - 1].S); });
  const r = P.analyse(d.rows); close(E._dist.pchisqUpper(P.gls(asm, asm.y || asm.Y, r.tauUpper).Q, f.df), 0.975, 1e-3, 'upper'); close(E._dist.pchisqUpper(P.gls(asm, asm.y || asm.Y, r.tauMedian).Q, f.df), 0.5, 1e-2, 'median');
});

test('the reference, the row order, the direction and the units do not change an interval', () => {
  const rows = nets[2].rows, get = (r, x, y) => { const c = r.contrasts.find((q) => (q.from === x && q.to === y) || (q.from === y && q.to === x)); return c.from === x ? [c.lower, c.upper] : [-c.upper, -c.lower]; };
  const a = P.analyse(rows), v = [[P.analyse(rows, { ref: 'C' }), 1], [P.analyse(rows.slice().reverse().map((r) => ({ study: r.study, t1: r.t2, t2: r.t1, est: -r.est, se: r.se }))), 1], [P.analyse(rows.map((r) => ({ ...r, est: 100 * r.est, se: 100 * r.se }))), 100]];
  for (const [r, s] of v) for (const [x, y] of [['A', 'B'], ['B', 'D'], ['C', 'D']]) { const p = get(r, x, y), q = get(a, x, y); p.forEach((z, i) => close(z / s, q[i], 5e-4 * (q[1] - q[0]), `${x}${y}`)); }
});

test('fewer than 2 degrees of freedom, or a network in two parts: refused with the reason', () => {
  const row = (study, t1, t2) => ({ study, t1, t2, est: 0.1, se: 0.2 });
  assert.throws(() => P.analyse([row('a', 'A', 'B'), row('b', 'B', 'C'), row('c', 'A', 'C')]), /at least 2 degrees of freedom/);
  assert.throws(() => P.analyse([row('a', 'A', 'B'), row('b', 'A', 'B'), row('e', 'A', 'B'), row('c', 'C', 'D'), row('d', 'C', 'D')]), /disconnected|singular/);
});

test('names are safe in the CSV and in the R script', () => {
  const s = (t) => (t === 'B' ? '=1+1,"x"' : t), r = P.analyse(nets[1].rows.map((x) => ({ ...x, t1: s(x.t1), t2: s(x.t2) })));
  assert.match(P.csv(r), /"'=1\+1,""x"""/); assert.match(P.rScript(r), /"=1\+1,\\"x\\""/);
});
