// nma/ranking-panel.js: ranking probabilities averaged over the distribution of tau2. Oracles in validation/nma-ranking.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
globalThis.AlmNmaPrediction = require('../../../../nma/prediction-panel.js');
const R = require('../../../../nma/ranking-panel.js');
const read = (f) => JSON.parse(readFileSync(new URL('../../../../validation/nma-ranking/' + f, import.meta.url), 'utf8'));
const page = read('page.json'), ref = read('reference.json').largestDifference;
const close = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);

test('the module gives the probabilities that R checked, and R agreed', () => {
  assert.equal(page.length, 10); assert.equal(ref.length, 10);
  page.forEach((d, i) => {
    const r = R.analyse(d.rows, { smaller: d.smaller });   // 20,000 draws here, 100,000 in the file
    r.treatments.forEach((t, j) => { assert.equal(t.treatment, d.treatments[j]); close(t.best, d.averaged[j], 0.02, d.name); close(t.plainBest, d.netmeta[j], 0.02, d.name); });
    assert.equal(ref[i].network, d.name); assert.equal(ref[i].smaller, d.smaller);
    assert.ok(ref[i].netmeta < 0.02 && ref[i].netmetaSucra < 0.02, 'one tau2 = netmeta::rankogram');
    assert.match(ref[i].script, /^MATCH/, 'exported R code');
  });
});

test('one treatment comparison: P(best) equals the normal mixture without random numbers', () => {
  const rows = [0.5, -0.4, 0.9, 0.1].map((est, i) => ({ study: 's' + i, t1: 'A', t2: 'B', est, se: 0.2 + 0.05 * i }));
  const r = R.analyse(rows, { draws: 2e5 }), E = globalThis.AlmNmaMultiarm, f = E.fit(rows, { model: 're', method: 'DL' }), asm = E.assemble(E.buildStudies(rows).studies, f.treatments, f.refTreat);
  const want = globalThis.AlmNmaPrediction.tauGrid(asm, asm.y || asm.Y, f.df).reduce((s, g) => s + g.p * E._dist.pnormUpper(g.d[0] / Math.sqrt(g.C[0][0])), 0);
  close(r.treatments[1].best, want, 0.004, 'B best');
});

test('probabilities add up; SUCRA averages 1/2; the other direction reverses the order', () => {
  const d = page[4].rows, a = R.analyse(d), b = R.analyse(d, { smaller: false }), T = a.treatments.length;
  for (let k = 0; k < T; k++) close(a.treatments.reduce((s, t) => s + t.ranks[k], 0), 1, 1e-9, 'rank ' + k);
  a.treatments.forEach((t, i) => { close(t.ranks.reduce((s, x) => s + x, 0), 1, 1e-9, t.treatment); close(t.best, b.treatments[i].ranks[T - 1], 1e-9, 'reverse'); });
  close(a.treatments.reduce((s, t) => s + t.sucra, 0) / T, 0.5, 1e-9, 'mean SUCRA');
});

test('the reference does not matter beyond random noise, and the same data give the same table', () => {
  const d = page[4].rows, a = R.analyse(d), b = R.analyse(d, { ref: a.treatments[2].treatment });
  for (const t of a.treatments) close(t.best, b.treatments.find((x) => x.treatment === t.treatment).best, 0.025, t.treatment);
  assert.deepEqual(R.analyse(d).treatments, a.treatments);
});

test('too few degrees of freedom is refused; names are safe in the CSV and in the R script', () => {
  const row = (study, t1, t2) => ({ study, t1, t2, est: 0.1, se: 0.2 });
  assert.throws(() => R.analyse([row('a', 'A', 'B'), row('b', 'B', 'C'), row('c', 'A', 'C')]), /at least 2 degrees of freedom/);
  const s = (t) => (t === page[2].treatments[1] ? '=1+1,"x"' : t), r = R.analyse(page[2].rows.map((x) => ({ ...x, t1: s(x.t1), t2: s(x.t2) })));
  assert.match(R.csv(r), /"'=1\+1,""x"""/); assert.match(R.rScript(r), /"=1\+1,\\"x\\""/);
});
