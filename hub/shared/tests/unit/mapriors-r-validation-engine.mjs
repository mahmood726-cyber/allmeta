// Loads MAPEngine out of mapriors/index.html (not a copy) for the R-validation test and the draws generator.
// The engine's closure also holds predictiveDraws(), the stratified draws the mixture fit is run on; it is added to
// the returned object here so that RBesT's EM can be given exactly the same draws.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export function loadEngine() {
  const html = fs.readFileSync(path.join(here, '../../../../mapriors/index.html'), 'utf8');
  const a = html.indexOf('/* ==== RBesT-model engine (MAPEngine) ==== */'), b = html.indexOf('/* ==== End RBesT-model engine ==== */');
  if (!(a > 0 && b > a)) throw new Error('MAPEngine block not found in mapriors/index.html');
  let src = html.slice(a, b);
  src = src.slice(0, src.indexOf('// Existing implementations were a 7-digit CDF'));
  if (!src.includes('return {normalPDF:pdf,')) throw new Error('MAPEngine export list changed');
  src = src.replace('return {normalPDF:pdf,', 'return {predictiveDraws,normalPDF:pdf,');
  const ctx = { Math, Float64Array, Int32Array, Map, Set, Number, Array, Object, JSON, console };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(src + '\nthis.__E = MAPEngine;', ctx);
  return ctx.__E;
}
// The three models whose predictive draws are fitted in part C.
export const MIXFIT_CASES = {
  c_crohn: { family: 'normal', data: [-51, -49, -36, -47, -76, -38].map((y, i) => ({ y, se: 88 / Math.sqrt([107, 44, 51, 39, 139, 20][i]) })), tauScale: 44, betaMean: -50, betaSD: 88, sigma: 88 },
  c_three: { family: 'normal', data: [{ y: 1, se: 0.5 }, { y: 1.4, se: 0.3 }, { y: 0.2, se: 0.4 }], tauScale: 0.5, betaMean: 0, betaSD: 10, sigma: 1 },
  c_bin: { family: 'binomial', data: [{ r: 12, n: 60 }, { r: 30, n: 110 }, { r: 9, n: 35 }], tauScale: 0.5, betaMean: 0, betaSD: 2 },
};
export const MIXFIT_DRAWS = 1000, MIXFIT_SEED = 36;
