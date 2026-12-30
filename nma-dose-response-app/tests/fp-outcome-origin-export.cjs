'use strict';
// Supply actual page outputs to the independent R check; no statistical replicas.
const { loadPage } = require('./p61_page.cjs');
const path = require('node:path');
(async () => {
  const p = await loadPage(path.resolve(__dirname, '..'));
  const el = id => p.document.getElementById(id);
  const sample = el('csvInput').value.trim().split(/\r?\n/).slice(1).map(line => line.split(','));
  const noise = [.03, -.02, .05, -.04, .01, .02, -.03, .04, -.01, .02, -.05, .03, .01];
  const cases = [];
  for (const noisy of [false, true]) for (const model of ['fp', 'auto']) for (const add of [0, 5, -3, 5000]) {
    el('modelSelect').value = model;
    el('csvInput').value = 'study,treatment,dose,effect,se\n' + sample.map((r, i) =>
      [r[0], r[1], r[2], Number(r[3]) + (noisy ? noise[i] : 0) + add, r[4]].join(',')).join('\n');
    el('parseCsv').click();
    const s = p.ctx._nmaState;
    cases.push(JSON.parse(JSON.stringify({ noisy, model, add, data: s.data, fits: s.fits,
      range: s.range, targetDose: s.targetDose, reference: s.reference,
      stats: s.lastStats, curves: s.lastCurves, q: s.globalQ, df: s.residualDf })));
  }
  process.stdout.write(JSON.stringify(cases, null, 2) + '\n');
})().catch(error => { console.error(error); process.exitCode = 1; });
