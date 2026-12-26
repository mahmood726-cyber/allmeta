// Writes mapriors-r-validation-draws.R: the page's own stratified predictive draws for the three part-C models,
// as R vectors, so that RBesT's EM (mapriors-r-validation.R, part C) fits exactly what the page fits.
//   node hub/shared/tests/unit/mapriors-r-validation-draws.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine, MIXFIT_CASES, MIXFIT_DRAWS, MIXFIT_SEED } from './mapriors-r-validation-engine.mjs';

const E = loadEngine();
let out = '## Written by mapriors-r-validation-draws.mjs: ' + MIXFIT_DRAWS + ' predictive draws per model (seed ' + MIXFIT_SEED + ') from the mapriors page.\n';
for (const [id, options] of Object.entries(MIXFIT_CASES)) {
  const x = Array.from(E.predictiveDraws(E.gMAP(options), MIXFIT_DRAWS, MIXFIT_SEED));
  out += id + ' <- c(' + x.map((v) => v.toPrecision(17)).join(',') + ')\n';
}
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'mapriors-r-validation-draws.R'), out);
