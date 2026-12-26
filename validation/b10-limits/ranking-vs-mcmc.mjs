// Quick ranking (normal approximation, DL tau2 plugged in) against the full Bayesian MCMC panel's ranking on the
// same contrast rows, for the 14 real networks of real-networks-r-validation.json.
// usage: node ranking-vs-mcmc.mjs [nIter] > ranking-vs-mcmc.json
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const M = require(path.join(root, 'bayesian-nma/mcmc-engine.js'));
const FX = JSON.parse(readFileSync(path.join(root, 'hub/shared/tests/unit/real-networks-r-validation.json'), 'utf8'));
const nIter = +(process.argv[2] || 10000);
const out = [];
for (const c of FX.sections.nma) {
  const re = [];
  c.t1.forEach((a, i) => { re.push({ study: 's' + i, treatment: c.t2[i], diff: null, stdErr: null }); re.push({ study: 's' + i, treatment: a, diff: c.te[i], stdErr: c.se[i] }); });
  const t0 = Date.now();
  const mdl = M.model({ ab: [], re }, { likelihood: 'normal', linearModel: 'random', reference: c.ref });
  const res = M.run(mdl, { nChain: 4, nAdapt: 2000, nIter, seed: 20261221 });
  const rk = M.ranking(res, 'low');                         // small values desirable = netrank "desirable" = page 'negative'
  const row = { id: c.id, k: c.k, nTrt: c.trts.length, tau2_DL: c.tau2, sd_mcmc_median: res.sd ? res.sd.median : null, tau2_mcmc_medianSD2: res.sd ? res.sd.median ** 2 : null, secs: (Date.now() - t0) / 1000, sucra: [] };
  c.trts.forEach((t, i) => { const m = rk.find(r => r.treatment === t); row.sucra.push({ t, quick: c.pscore_small[i], mcmc: m.sucra }); });
  const d = row.sucra.map(s => Math.abs(s.quick - s.mcmc));
  row.maxAbsDiff = Math.max(...d);
  const ord = a => a.slice().sort((x, y) => y.v - x.v).map(x => x.t).join('>');
  row.sameOrder = ord(row.sucra.map(s => ({ t: s.t, v: s.quick }))) === ord(row.sucra.map(s => ({ t: s.t, v: s.mcmc })));
  row.bestQuick = row.sucra.reduce((a, b) => (b.quick > a.quick ? b : a)).t; row.bestMcmc = row.sucra.reduce((a, b) => (b.mcmc > a.mcmc ? b : a)).t;
  const rhat = res.relative.map(r => r.rhat).filter(Number.isFinite); row.maxRhat = Math.max(...rhat);
  out.push(row); console.error(c.id, row.maxAbsDiff.toFixed(3), row.sameOrder, row.secs);
}
console.log(JSON.stringify(out, null, 1));
