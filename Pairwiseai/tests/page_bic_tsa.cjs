'use strict';
// Run the page's own seven-model comparison (robustBayesianMA) and trial sequential analysis on the synthetic cases and write JSON.
// usage: node page_bic_tsa.cjs <out.json> [bundle|app]
const fs = require('node:fs'), path = require('node:path');
const P = require('./page_closure.cjs');
const file = process.argv[3] === 'app' ? P.APP : P.BUNDLE;
const page = P.loadFrom(file, ['robustBayesianMA', 'trialSequentialAnalysis', 'sequentialMetaAnalysis'], ['robustBayesianMA', 'trialSequentialAnalysis', 'sequentialMetaAnalysis']);
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'bic_tsa_cases.json'), 'utf8'));
const out = { bic: {}, tsa: {} };
for (const [name, d] of Object.entries(cases.bic)) {
  const r = page.robustBayesianMA(d.yi, d.vi);
  const models = {};
  for (const m of r.models) models[m.name] = { theta: m.theta, se: m.se, ll: m.ll, bic: m.bic, weight: m.weight, excluded: !!m.excluded, reason: m.exclusionReason || null };
  out.bic[name] = { theta: r.theta, se: r.se, pEffect: r.pEffect, pBias: r.pBias, bf10: r.bf10, models };
}
const s = cases.tsa.studies;
const studies = s.yi.map((yi, i) => ({ yi, vi: s.vi[i], year: s.year[i], n: s.n[i] }));
const pooled = (() => { const w = studies.map((x) => 1 / x.vi), W = w.reduce((a, b) => a + b, 0); return Math.abs(w.reduce((a, x, i) => a + x * studies[i].yi, 0) / W); })();
for (const [name, delta] of [['ris_not_reached', null], ['early_looks', 0.4 * pooled], ['ris_passed', 2.5 * pooled]]) {
  const r = page.trialSequentialAnalysis(studies, 0.05, 0.2, delta);
  out.tsa[name] = { alpha: 0.05, delta: r.delta, RIS: r.RIS, timing: r.cumulative.map((x) => x.informationFraction), upper: r.cumulative.map((x) => x.upperBoundary), z: r.cumulative.map((x) => x.z), r: r.boundaryGridR, conclusion: r.conclusion };
}
// Sequential meta-analysis panel: same boundary, so it goes through the same comparison (timing = information fraction, capped at 1 by R side)
for (const [name, c] of Object.entries(cases.seq || {})) {
  const r = page.sequentialMetaAnalysis(c.yi, c.vi, null, { alpha: c.alpha, beta: c.beta, expectedEffect: c.expectedEffect });
  out.tsa['seq_' + name] = { alpha: c.alpha, RIS: r.informationSize, timing: r.cumulative.map((x) => x.infoFraction), upper: r.cumulative.map((x) => x.upperBoundary), z: r.cumulative.map((x) => x.z), r: r.boundaryGridR, conclusion: r.conclusion.type };
}
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
console.log('wrote', process.argv[2]);
