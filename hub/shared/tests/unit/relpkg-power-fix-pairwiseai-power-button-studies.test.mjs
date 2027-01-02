// Pairwise Pro (Pairwiseai), Advanced tab, button "Run Power Analysis". Found by the second review of PR #1650.
// The button runs the LAST runPowerAnalysis() defined in each page (a later inline script replaces the app-script one).
// On the -dist, -min and -fast pages its "Studies for 80% Power" was
//     ceil(((z_a + z_b) * SE / |theta|)^2)
// which is the ratio (studies needed) / (studies now), not a number of studies: the factor k is missing.
// If every further study carries the average information of the current ones, SE^2 scales as 1 / k, so
//     k_req = k * ((z_a + z_b) * SE / |theta|)^2          (the -bundle page already does this).
// Example (demo SGLT2_ACM): 5 studies, pooled log OR -0.1096, SE 0.03867: power 80.9%, so about 5 studies are needed
// (5 * (2.8016 * 0.03867 / 0.1096)^2 = 4.89 -> 5); the three pages showed "1, currently have 5".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
const Z975 = 1.959963984540054, Z80 = 0.8416212335729143;
function load(file) {
  const src = readFileSync(join(root, 'Pairwiseai', file), 'utf8'), at = src.lastIndexOf('function runPowerAnalysis('); assert.ok(at >= 0);
  let i = src.indexOf('{', src.indexOf(')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
  const els = {}, ctx = { Math, Number, Array, Object, console, document: { getElementById: (id) => (els[id] = els[id] || { innerHTML: '' }) }, showToast: () => {}, renderPowerCurve: () => {}, AppState: {} };
  vm.createContext(ctx); vm.runInContext(readFileSync(join(root, 'shared', 'upper-tail.js'), 'utf8'), ctx);
  vm.runInContext('function pnorm(z) { return 1 - AlmTail.pnormUpper(z); }\n' + src.slice(at, i + 1), ctx);
  return (k, theta, se) => { ctx.AppState.results = { studies: new Array(k).fill({}), k, tau2: 0, pooled: { theta, se } }; vm.runInContext('runPowerAnalysis()', ctx);
    const h = els.powerResults.innerHTML; return { html: h, studies: Number(/Studies for 80% Power<\/div>\s*<div class="stat-card__value">\s*([^<\s]+)/.exec(h)[1]), power: Number(/([\d.]+)%/.exec(h)[1]) }; };
}
for (const file of ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-fast.html']) {
  test(`${file}: demo SGLT2_ACM (5 studies, log OR -0.1096, SE 0.03867, power 80.9%): 5 studies for 80% power, not 1`, () => {
    const r = load(file)(5, -0.1096, 0.03867);
    assert.ok(Math.abs(r.power - 80.9) < 0.11, 'power ' + r.power);
    const want = Math.ceil(5 * ((Z975 + Z80) * 0.03867 / 0.1096) ** 2); assert.equal(want, 5);
    assert.equal(r.studies, want);
  });
  test(`${file}: equal studies: the number needed is (z_a + z_b)^2 v / theta^2 whatever the number of studies now`, () => {
    // log odds ratio 0.3, each study variance 0.2: 7.849 * 0.2 / 0.09 = 17.44 -> 18 studies
    const run = load(file), want = Math.ceil((Z975 + Z80) ** 2 * 0.2 / 0.09); assert.equal(want, 18);
    for (const k of [2, 5, 10, 18, 40]) assert.equal(run(k, 0.3, Math.sqrt(0.2 / k)).studies, want, 'k = ' + k);
    // and it does not change with the unit of the outcome
    for (const c of [1e-3, 1e3]) assert.equal(run(10, 0.3 * c, Math.sqrt(0.2 / 10) * c).studies, want);
  });
  test(`${file}: the card says what the number assumes`, () => {
    assert.match(load(file)(5, -0.1096, 0.03867).html, /studies like the current ones/);
  });
}
