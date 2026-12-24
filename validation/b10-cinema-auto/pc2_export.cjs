// pc2 R comparison, step 1: export the four fixture networks of make-tables.cjs as CSV (treat1,treat2,TE,seTE,studlab)
// and the page's compute() output for several (tau2 estimator, PI df) configurations. Usage: node pc2_export.cjs <outdir>
"use strict";
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..', '..'), out = process.argv[2];
const A = require(path.join(root, 'shared/cinema-auto.js')), E = require(path.join(root, 'shared/cinema-nma-engine.js'));
const R = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/b4-nma-inconsistency-reference.json'), 'utf8'));
const load = (f, n) => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(root, f), 'utf8'), { window: w }); return w[n]; };
const inco = load('nma-inconsistency/plus-examples.js', 'AlmIncoExamples'), nma = load('nma/example-datasets.js', 'NMA_EXAMPLES');
const senn = nma.Senn2013.data.split('\n').map(l => { const p = l.split(',').map(s => s.trim()); return [p[1], p[2], p[3], p[4], p[0]].join(','); }).join('\n');
const lr = { lo: Math.log(0.8), hi: Math.log(1.25) };
const nets = { baker: [inco.find(e => e.id === 'Baker2009').text, lr], linde: [inco.find(e => e.id === 'Linde2015').text, lr], senn: [senn, { lo: -0.2, hi: 0.2 }],
  fixture: [R.rows.map(r => [r.A, r.B, r.te, r.se, r.study].join(',')).join('\n'), { lo: -0.2, hi: 0.2 }] };
const res = {};
for (const [id, [text, range]] of Object.entries(nets)) {
  const rows = E.parse(text);
  fs.writeFileSync(path.join(out, 'net_' + id + '.csv'), 'treat1,treat2,TE,seTE,studlab\n' + rows.map(r => [r.A, r.B, r.te != null ? r.te : r.y, r.se, r.study].join(',')).join('\n') + '\n');
  res[id] = { range, nStudies: new Set(rows.map(r => r.study)).size, cfg: {} };
  for (const tm of ['REML', 'DL', 'PM', 'ML', 'FE']) {
    const base = A.compute(E, rows, { range, tauMethod: tm });
    for (const dfName of ['k-2', 'k-1', 'z']) {
      const piDf = dfName === 'k-2' ? undefined : dfName === 'k-1' ? base.nStudies - 1 : 1e9;
      const r = A.compute(E, rows, { range, tauMethod: tm, piDf });
      res[id].cfg[tm + '|' + dfName] = { tau2: r.tau2, piDf: r.piDf, global: r.global, comparisons: r.comparisons.map(c => ({ key: c.key, a: c.a, b: c.b, evidence: c.evidence, est: c.est, se: c.se, ci: c.ci, pi: c.pi, imp: c.imprecision.rating, het: c.heterogeneity.rating, inc: c.incoherence.rating, incSrc: c.incoherence.source, incP: c.incoherence.p, direct: c.incoherence.direct, indirect: c.incoherence.indirect })) };
    }
  }
}
fs.writeFileSync(path.join(out, 'page_cinema.json'), JSON.stringify(res));
console.log(Object.keys(res).map(k => k + ':' + res[k].nStudies).join(' '));
