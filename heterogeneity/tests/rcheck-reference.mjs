// Run the actual page engine and results exporter on simulated data, then emit
// the downloadable checks for native R: node this-file | Rscript --vanilla -
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { loadEngine } from '../../hub/shared/tests/unit/p05-heterogeneity-engine.mjs';

const require = createRequire(import.meta.url);
globalThis.AlmPageRCheck = require('../page-rcheck.js');
const { buildScript } = require('../r-check.js');
const compute = loadEngine();
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const exporter = html.match(/window\.__almResults = function \(\) \{[\s\S]*?\n    \};/)[0];
const cases = [
  { id: 'page-example', yi: [-.20, -.35, .05, -.50, .12, -.28, -.10, -.45],
    se: [.10, .12, .18, .15, .11, .09, .14, .20] },
  { id: 'unequal-k10', yi: [.12, .45, -.08, .33, .71, .05, .26, .52, -.15, .38],
    se: [.11, .16, .09, .21, .25, .08, .13, .19, .12, .15] },
  { id: 'two-study', yi: [-.2, .35], se: [.1, .12] },
  { id: 'zero-Q', yi: [0, 0, 0, 0], se: [.1, .2, .15, .12] },
];
for (const data of cases) {
  for (const method of ['pm', 'reml', 'ml', 'eb', 'sj', 'he', 'hs', 'dl']) {
    const info = compute(data, method);
    const context = vm.createContext({
      _almLastFE: () => info,
      _almLastStudies: () => data.yi.map((est, i) => ({ label: `Study ${i + 1}`, est, se: data.se[i], v: data.se[i] ** 2 })),
      __almQProfileCI: () => info.qpci,
    });
    context.window = context;
    vm.runInContext(exporter, context);
    console.log(`cat('\nCASE ${data.id}/${method}\n')`);
    console.log(buildScript(context.__almResults()));
    console.log('stopifnot(.alm$n > 0L, .alm$ok == .alm$n)');
  }
}
