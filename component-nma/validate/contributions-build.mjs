// Collects the R outputs into contributions-reference.json.
//   Rscript contributions-reference.R <dir>/nma.json nma ; Rscript contributions-reference.R <dir>/linde.json linde
//   node contributions-build.mjs <dir>              writes <dir>/exported.R (the page's own R script for Linde2016)
//   Rscript exported.R  (run in <dir>)              writes <dir>/exported.json
//   node contributions-build.mjs <dir> collect      writes contributions-reference.json
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url), here = new URL('./', import.meta.url), dir = process.argv[2];
const M = require('../cnma-multiarm.js'), K = require('../cnma-contrib.js'), P = require('../cnma-contrib-panel.js');
const json = (f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
const linde = json('linde.json'), text = linde.text.join('\n');
if (process.argv[3] !== 'collect') {
  const stats = { isquared: () => ({ I2: null, lower: null, upper: null }), chisqUpper: () => NaN, normQuantile: () => 1.96, pTwoSided: () => NaN };
  const one = P.analyse(M, K, text, { model: 'random', inactive: 'placebo', interactions: [], stats, component: 'ssri' })[0];
  const code = P.rCode(M.parse(text, []), one).replace(/\nres <- [\s\S]*$/, '\n');
  writeFileSync(path.join(dir, 'exported.R'), code + `out <- lapply(fit$comps, function(cc) { r <- cnma_contributions(fit, cc, model = "random"); list(component = cc, effect = r$effect, assigned = r$assigned, rebuilt = r$rebuilt, comparison = I(r$comparisons$comparison), contribution = I(r$comparisons$contribution)) })
jsonlite::write_json(out, "exported.json", digits = NA, auto_unbox = TRUE)\n`);
} else {
  const nma = json('nma.json'), c = linde.cnma['Linde2016 common'], r = linde.cnma['Linde2016 random'];
  writeFileSync(new URL('contributions-reference.json', here), JSON.stringify({
    provenance: { netmeta: nma.netmeta, r: nma.r, script: 'contributions-reference.R, contributions-build.mjs', data: 'data sets shipped with netmeta' },
    ordinary: nma.nma,
    linde: { text, refusal: r.netcontrib, comps: r.comps, beta: { common: c.beta, random: r.beta }, exported: json('exported.json') },
  }) + '\n');
}
