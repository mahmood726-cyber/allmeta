// Where the bayesian-nma quick ranking (normal approximation, DerSimonian-Laird tau2 plugged in) and the page's full
// MCMC ranking (gemtc's model) differ, on real networks. The full table for 14 data sets is
// validation/b10-limits/ranking-vs-mcmc.json (ranking-vs-mcmc.mjs). Here the two smallest are rerun (seeded, about 1 s each).
// Finding: the SUCRAs differ by at most 0.07 on all 14; the two disagree about the best treatment on Gurusamy 2011
// (12 contrast rows, DL tau2 = 0, MCMC median tau2 = 0.23), the few-trials case. Where DL tau2 is above 0 they agree to 0.03 (0.01 at tau2 = 0.1 and 28 rows).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../../../../bayesian-nma/mcmc-engine.js');
const FX = JSON.parse(readFileSync(new URL('./real-networks-r-validation.json', import.meta.url), 'utf8')).sections.nma;

function mcmcSucra(c) {
  const re = [];
  c.t1.forEach((a, i) => { re.push({ study: 's' + i, treatment: c.t2[i], diff: null, stdErr: null }); re.push({ study: 's' + i, treatment: a, diff: c.te[i], stdErr: c.se[i] }); });
  const res = M.run(M.model({ ab: [], re }, { likelihood: 'normal', linearModel: 'random' }), { nChain: 4, nAdapt: 2000, nIter: 10000, seed: 20261221 });
  const rk = M.ranking(res, 'low');
  return { sucra: c.trts.map(t => rk.find(r => r.treatment === t).sucra), sd: res.sd.median };
}
const best = (names, v) => names[v.indexOf(Math.max(...v))];

test('quick ranking vs MCMC: with tau2 = 0 from 12 rows (Gurusamy 2011) the two name different best treatments', () => {
  const c = FX.find(x => x.id === 'Gurusamy2011');
  assert.equal(c.tau2, 0);
  const m = mcmcSucra(c);
  assert.ok(m.sd * m.sd > 0.1, `posterior tau2 ${m.sd * m.sd}`);
  assert.notEqual(best(c.trts, c.pscore_small), best(c.trts, m.sucra));
  c.trts.forEach((t, i) => assert.ok(Math.abs(c.pscore_small[i] - m.sucra[i]) < 0.07, `${t}: ${c.pscore_small[i]} vs ${m.sucra[i]}`));
});

test('quick ranking vs MCMC: with tau2 clearly above 0 (Senn 2013, 28 rows) the SUCRAs agree to 0.01 and the order is the same', () => {
  const c = FX.find(x => x.id === 'Senn2013');
  assert.ok(c.tau2 > 0.05);
  const m = mcmcSucra(c);
  c.trts.forEach((t, i) => assert.ok(Math.abs(c.pscore_small[i] - m.sucra[i]) < 0.01, `${t}: ${c.pscore_small[i]} vs ${m.sucra[i]}`));
  assert.equal(best(c.trts, c.pscore_small), best(c.trts, m.sucra));
});
