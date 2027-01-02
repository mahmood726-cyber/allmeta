'use strict';
// The shared engines behind spec-collapse, reporting-bias, registry-pubbias, grade-sof, review-dashboard and analyse-my-data:
// Egger (shared/egger.js), trim-and-fill (shared/trimfill.js) and the specification grid with its weighted-likelihood interval
// (shared/spec-collapse.js), run on the seeded synthetic datasets. Usage: node engine_page.cjs inputs.json out.json
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '../..');
globalThis.AlmMaCore = require(path.join(R, 'shared/ma-core.js'));
globalThis.AlmTrimFill = require(path.join(R, 'shared/trimfill.js'));
const Egger = require(path.join(R, 'shared/egger.js')), SC = require(path.join(R, 'shared/spec-collapse.js'));
const inp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), out = {};
for (const d of inp.datasets) {
  const vi = d.sei.map(s => s * s), rec = {};
  const e = Egger.eggerTest(d.yi.map((y, i) => ({ y, se: d.sei[i] })));
  rec.egger = e && { intercept: e.intercept, se: e.se, t: e.t, p: e.p, df: e.df };
  rec.trimfill = {};
  for (const m of ['DL', 'REML', 'PM']) {
    try { const t = AlmTrimFill.trimAndFill(d.yi, vi, { method: m }); rec.trimfill[m] = { k0: t.k0, side: t.side, mu: t.mu, se: t.se, tau2: t.tau2 }; }
    catch (err) { rec.trimfill[m] = null; }
  }
  try {
    const a = SC.analyze(d.yi.map((y, i) => ({ est: y, se: d.sei[i], label: 'S' + i })));
    rec.specs = a.specs.map(s => ({ estimator: s.estimator, ci: s.ci_method, outlier: s.outlier, tf: s.trimfill, theta: s.theta, se: Math.sqrt(s.var), k: s.k, ciLo: s.ciLo, ciHi: s.ciHi, piLo: s.piLo, piHi: s.piHi, tau2: s.tau2, Q: s.Q }));
    rec.weighted = { theta: a.weighted.theta, var: a.weighted.var, ciLo: a.weighted.ciLo, ciHi: a.weighted.ciHi };
    rec.naive = { theta: a.naive.theta, var: a.naive.var, ciLo: a.naive.ciLo, ciHi: a.naive.ciHi };
    rec.concordance = a.concordance.pctSig;
  } catch (err) { rec.specs = null; rec.err = String(err); }
  out[d.id] = rec;
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
