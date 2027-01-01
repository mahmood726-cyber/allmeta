// bayesian-nma/mcmc-engine.js (AlmBnmaMcmc, the engine of the page's MCMC panel) on gemtc's smoking network: random effects, binomial-logit.
// Relative effects against the alphabetically first treatment and the between-study SD; the draws go to R for the Monte Carlo SEs.
const fs = require('fs'), path = require('path');
const E = require(path.resolve(__dirname, '../../../bayesian-nma/mcmc-engine.js'));
const F = process.env.FRESH;
const abRaw = JSON.parse(fs.readFileSync(path.join(F, 'smoking.json'), 'utf8')).ab;
// jsonlite writes a data.frame as row objects [{study,treatment,responders,sampleSize},...]; column arrays are accepted too
const rows = Array.isArray(abRaw) ? abRaw : abRaw.study.map((s, i) => ({ study: s, treatment: abRaw.treatment[i], responders: abRaw.responders[i], sampleSize: abRaw.sampleSize[i] }));
const data = { ab: rows.map(r => ({ study: r.study, treatment: String(r.treatment), responders: +r.responders, sampleSize: +r.sampleSize })) };
if (data.ab.length !== 50) console.error('WARNING: expected 50 arm rows for gemtc::smoking, got', data.ab.length);
const opts = { nChain: 4, nAdapt: 5000, nIter: 40000, thin: 1, seed: 20270101 };
const mdl = E.model(data, { likelihood: 'binom', linearModel: 'random' });
console.error('page engine: chains', opts.nChain, 'adapt', opts.nAdapt, 'iter', opts.nIter, 'seed', opts.seed, 'treatments', mdl.trts.join(','));
const res = E.run(mdl, opts);
const T = mdl.trts, out = {}, draws = { trts: T, rel: {}, sd: res.samples.sd.map(a => Array.from(a)) };
const d = res.samples.d;   // d[chain][treatment] = draws of d[root, t]
for (let t = 1; t < T.length; t++) {
  const nm = 'd.' + T[0] + '.' + T[t];
  const ch = d.map(c => Array.from(c[t], (v, i) => v - c[0][i]));
  draws.rel[nm] = ch;
  const all = ch.flat(), n = all.length, m = all.reduce((a, b) => a + b, 0) / n;
  out[nm] = { mean: m, sd: Math.sqrt(all.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) };
}
{ const all = draws.sd.flat(), n = all.length, m = all.reduce((a, b) => a + b, 0) / n;
  out['sd.d'] = { mean: m, sd: Math.sqrt(all.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1)) }; }
console.error('page DIC', res.dic.DIC, 'pD', res.dic.pD, '(not compared: JAGS DIC has its own Monte Carlo error)');
fs.writeFileSync(path.join(F, 'draws.json'), JSON.stringify(draws));
process.stdout.write(JSON.stringify(out));
