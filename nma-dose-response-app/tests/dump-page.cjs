'use strict';
// Dumps the page's own contrasts/powers/emax parameters for each validation dataset -> JSON (stdout)
const { runPage } = require('./mbnmadose-page-run.cjs');
const { load, DATASETS } = require('./mbnmadose-compare.cjs');
(async () => {
  const out = {};
  for (const ds of DATASETS) {
    const csv = load(ds, 'loglinear').csv; out[ds] = { csv };
    for (const m of ['fp', 'emax']) { const r = await runPage(csv, m); out[ds][m] = { contrast: r.contrast, powers: r.powers, emaxPar: r.emaxPar, rows: r.rows, placebo: r.placeboFit }; }
  }
  process.stdout.write(JSON.stringify(out));
})();
