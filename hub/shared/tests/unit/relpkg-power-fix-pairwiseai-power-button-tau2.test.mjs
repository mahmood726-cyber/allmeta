// Pairwise Pro (Pairwiseai), Advanced tab, button "Run Power Analysis". Found by the second review of PR #1650.
// The card ends with "Power analysis assumes fixed effect size. With tau2 = X, actual power may vary." X is read from
// AppState.results.heterogeneity.tau2, a field the analysis never sets (the result object carries tau2 at the top
// level, see `AppState.results = { ..., tau2: p, ... }` in app.js). So the card always said "tau2 = 0.0000", also for
// demo BP_REDUCTION, where the page's own tau2 is 0.3005.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
function load(file) {
  const src = readFileSync(join(root, 'Pairwiseai', file), 'utf8'), at = src.lastIndexOf('function runPowerAnalysis('); assert.ok(at >= 0);
  let i = src.indexOf('{', src.indexOf(')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
  const els = {}, ctx = { Math, Number, Array, Object, console, document: { getElementById: (id) => (els[id] = els[id] || { innerHTML: '' }) }, showToast: () => {}, renderPowerCurve: () => {}, AppState: {} };
  vm.createContext(ctx); vm.runInContext(readFileSync(join(root, 'shared', 'upper-tail.js'), 'utf8'), ctx);
  vm.runInContext('function pnorm(z) { return 1 - AlmTail.pnormUpper(z); }\n' + src.slice(at, i + 1), ctx);
  return (results) => { ctx.AppState.results = results; vm.runInContext('runPowerAnalysis()', ctx); return els.powerResults.innerHTML.replace(/\s+/g, ' '); };
}
const res = (tau2) => ({ studies: new Array(5).fill({}), k: 5, tau2, pooled: { theta: -7.7635, se: 0.9 } });
test('the analysis stores tau2 at the top level of AppState.results, and nothing stores results.heterogeneity', () => {
  const app = readFileSync(join(root, 'Pairwiseai', 'app.js'), 'utf8'), at = app.indexOf('AppState.results = {'), obj = app.slice(at, at + 1500);
  assert.match(obj, /\n\s*tau2: \w+,/); assert.doesNotMatch(obj, /heterogeneity\s*:/);
});
for (const file of ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-fast.html']) {
  test(`${file}: the card states the tau2 of the analysis (0.3005), not 0.0000`, () => {
    const html = load(file)(res(0.3005));
    assert.match(html, /τ² = 0\.3005/); assert.doesNotMatch(html, /τ² = 0\.0000/);
  });
  test(`${file}: a tau2 of 0 reads 0.0000; a tau2 too small for 4 decimals is not printed as 0.0000; a missing tau2 is not printed as 0`, () => {
    const run = load(file);
    assert.match(run(res(0)), /τ² = 0\.0000/);
    // outcome in units 1,000 times smaller: tau2 = 0.3005e-6 is not zero
    const small = run(res(0.3005e-6)); assert.doesNotMatch(small, /τ² = 0\.0000,/); assert.match(small, /τ² = 3\.0\de-7/);
    const none = run({ studies: new Array(5).fill({}), k: 5, pooled: { theta: -7.7635, se: 0.9 } });
    assert.doesNotMatch(none, /τ² = 0\.0000/); assert.doesNotMatch(none, /NaN|undefined/);
  });
}
