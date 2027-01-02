// HTA NetworkMetaAnalysis: options.rankingDirection was honoured by the Bayesian ranking only. With the frequentist
// method results.sucra and calculatePScores() ranked "higher is better" whatever the option said, without an error.
// Same class as crossnma 1.3.1, where SUCRA is the same for small.values = "desirable" and "undesirable".
// Expected values: P-score = mean over the other treatments of Phi((d_i - d_j) / se_ij) (Ruecker & Schwarzer 2015),
// computed here from the 2x2 tables of a star network (three two-arm studies sharing A), not from the engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';
const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });

const S = [['s1', 'A', 40, 100, 'B', 20, 100], ['s2', 'A', 42, 100, 'C', 12, 100], ['s3', 'A', 38, 100, 'D', 30, 100]];
const DATA = S.flatMap(([study, a, r1, n1, b, r2, n2]) => [{ study, treatment: a, events: r1, n: n1 }, { study, treatment: b, events: r2, n: n2 }]);
function phi(x) { // Simpson's rule, independent of the engine
  const n = 4000, b = Math.min(Math.abs(x), 9), h = b / n, f = t => Math.exp(-t * t / 2) / Math.sqrt(2 * Math.PI);
  let s = f(0) + f(b); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(i * h);
  return 0.5 + Math.sign(x) * s * h / 3;
}
const d = { A: [0, 0] };
for (const [, , r1, n1, b, r2, n2] of S) d[b] = [Math.log(r2 / (n2 - r2)) - Math.log(r1 / (n1 - r1)), 1 / r1 + 1 / (n1 - r1) + 1 / r2 + 1 / (n2 - r2)];
const expected = lower => Object.fromEntries(Object.keys(d).map(i => [i, 100 / 3 * Object.keys(d).filter(j => j !== i)
  .reduce((t, j) => t + phi((lower ? -1 : 1) * (d[i][0] - d[j][0]) / Math.sqrt(d[i][1] + d[j][1])), 0)]));

async function run(rankingDirection) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A', rankingDirection });
  e.setData(DATA, 'binary');
  return { r: await e.run(), p: e.calculatePScores() };
}
for (const [dir, lower, order] of [['higher', false, 'ADBC'], ['lower', true, 'CBDA'], [undefined, false, 'ADBC'], ['Lower ', true, 'CBDA']]) {
  test(`frequentist P-scores follow rankingDirection = ${dir}`, async () => {
    const { r, p } = await run(dir), exp = expected(lower);
    assert.equal(p.map(x => x.treatment).join(''), order);
    for (const x of p) assert.ok(Math.abs(x.pScore - exp[x.treatment]) < 1e-5, `${x.treatment}: ${x.pScore} vs ${exp[x.treatment]}`);
    for (const x of r.sucra) {
      assert.ok(Math.abs(x.sucra - exp[x.treatment]) < 1e-5);
      assert.ok(Math.abs(x.meanRank - (4 - 3 * exp[x.treatment] / 100)) < 1e-6);
    }
  });
}
test('an unrecognised direction is refused by the frequentist ranking too', async () => {
  await assert.rejects(run('small'), /rankingDirection/);
});
test('Bayesian and frequentist rankings agree on the direction', async () => {
  const e = new NetworkMetaAnalysis({ method: 'bayesian', model: 'fixed', referenceArm: 'A', rankingDirection: 'lower', nIterations: 4000, nBurnin: 1000, nChains: 1, seed: 7 });
  e.setData(DATA, 'binary');
  const b = await e.run(), exp = expected(true);
  for (const x of b.sucra) assert.ok(Math.abs(x.sucra - exp[x.treatment]) < 4, `${x.treatment} ${x.sucra} ${exp[x.treatment]}`);
});
