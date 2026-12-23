// node make-reference-input.cjs   page.json: the five networks of ../nma-prediction with the three P(best) columns of the simulation, and the page's R code
const fs = require('fs'), path = require('path'), at = (f) => path.join(__dirname, f);
const E = globalThis.AlmNmaMultiarm = require('../../shared/nma-multiarm-v1.js'); globalThis.AlmNmaPrediction = require('../../nma/prediction-panel.js');
const RK = require('../../nma/ranking-panel.js'), KR = require('./kenward-roger.cjs'), out = [];
for (const d of JSON.parse(fs.readFileSync(at('../nma-prediction/networks.json')))) for (const smaller of [true, false]) {
  const r = RK.analyse(d.rows, { smaller, draws: 1e5 }), f = E.fit(d.rows, { model: 're', method: 'REML' }), asm = E.assemble(E.buildStudies(d.rows).studies, f.treatments, f.refTreat);
  if (f.treatments.join() !== r.treatments.map((t) => t.treatment).join()) throw new Error('order of treatments');
  const P = RK.probabilities([{ p: 1, d: f.d, C: KR.PhiA(asm, f.tau2, f.cov) }], RK._draws(1e5, asm.K, 5), smaller);
  out.push({ name: d.name, smaller, rows: d.rows, treatments: f.treatments, netmeta: r.treatments.map((t) => t.plainBest), netmetaSucra: r.treatments.map((t) => t.plainSucra), NMA: P.map((x) => x[0]), averaged: r.treatments.map((t) => t.best), script: RK.rScript(r) });
}
fs.writeFileSync(at('page.json'), JSON.stringify(out, null, 1) + '\n');
