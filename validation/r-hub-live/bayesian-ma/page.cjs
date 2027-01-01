// bayesian-ma/bayes-full.js: the engine the page's "Full Bayesian (integrate over tau)" panel calls (fit(studies, opts)).
const path = require('path');
const B = require(path.resolve(__dirname, '../../../bayesian-ma/bayes-full.js'));
const C = require('./cases.json');
const out = {};
for (const d of C.data) for (const p of C.priors) {
  const key = d.name + '|' + p.name;
  try {
    const r = B.fit(d.y.map((y, i) => ({ est: y, se: d.se[i] })), { tauPrior: p.tau, muPrior: p.mu, level: 0.95 });
    const o = {};
    for (const [nm, s] of [['tau', r.tau], ['mu', r.mu], ['pred', r.pred]]) {
      o[nm + '_mean'] = s.mean; o[nm + '_median'] = s.median; o[nm + '_sd'] = s.sd; o[nm + '_lower'] = s.lower; o[nm + '_upper'] = s.upper;
    }
    o.tau_mode = r.tau.mode;
    out[key] = o;
  } catch (e) { out[key] = { refused: true }; }
}
process.stdout.write(JSON.stringify(out));
