// RoBMA 5.0.0 register, class F5 (a probability printed as exactly 0).
// mapriors, prior-data conflict diagnostics: the tail probability is 2 * (1 - normalCDF(z)) with the page's
// Abramowitz-Stegun normalCDF, printed as (tailProb * 100).toFixed(2) + '%'; the "Bayesian p-value" is the same
// expression printed with toFixed(4). 1 - normalCDF(z) cancels to exactly 0 from z = 8.3, and the format prints
// "0.00%" / "0.0000" for every tail below 5e-5, so the strongest conflicts all read as probability zero.
// Reference (closed form, python math.erfc): 2 * pnorm(-z) = erfc(z / sqrt 2)
//   z = 4.5: 6.795e-6    z = 9: 2.257e-19    z = 30: 9.813e-198
// NO FIX ON THIS BRANCH: the page's own tests load it through validation/harness/load_app.js, which is not in this
// checkout, so a change to the page could not be checked against them here.
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-mapriors-tail-prob-display.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const html = fs.readFileSync(path.join(ROOT, 'mapriors/index.html'), 'utf8');
// the page's own normalCDF, and its own expressions for the tail probability and for printing it
const cdfSrc = html.slice(html.indexOf('function normalCDF(x) {'), html.indexOf('function normalQuantile(p) {'));
const tailExpr = (/const tailProb = ([^;]+);/.exec(html) || [])[1];
const showExpr = (/Tail probability: <strong>\$\{([^}]+)\}/.exec(html) || [])[1];
function page(z) {
  const sb = { Math, dev: z, r: { map_se: 1 } }; vm.createContext(sb);
  vm.runInContext(cdfSrc + '; var tailProb = ' + tailExpr + '; var shown = ' + showExpr + ';', sb);
  return { tailProb: sb.tailProb, shown: String(sb.shown) };
}

test('the page still computes and prints the tail probability by the expressions this test reads', () => {
  assert.ok(cdfSrc.length > 50 && tailExpr && showExpr, 'normalCDF, "const tailProb = ..." and the "Tail probability:" template were found');
});
for (const [z, ref] of [[4.5, 6.795e-6], [9, 2.257e-19], [30, 9.813e-198]]) {
  test(`z = ${z}: a tail probability of ${ref} is not printed as zero`, () => {
    const p = page(z);
    assert.doesNotMatch(p.shown, /^0\.0+%?$/, `shown "${p.shown}" for a tail probability of ${ref} (page value ${p.tailProb})`);
    assert.ok(p.tailProb > 0 && Math.abs(Math.log10(p.tailProb) - Math.log10(ref)) < 0.01, `page value ${p.tailProb}, reference ${ref}`);
  });
}
test('z = 1: an ordinary tail probability is printed as before (31.73%)', () => {
  assert.equal(page(1).shown.replace(/%$/, ''), '31.73');             // 2 * pnorm(-1) = 0.317311
});
