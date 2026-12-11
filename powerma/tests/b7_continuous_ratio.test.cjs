// B7: continuous-outcome sample size with an allocation ratio other than 1.
// The page computed N per (control) arm as 2 (z_a + z_b)^2 / (MD/SD)^2 whatever the ratio, so a 1:2 design was
// oversized and a 2:1 design (ratio 0.5) undersized: its total N gave less than the requested power.
// Oracle: tests/fixtures/b7_continuous_ratio.json, written by base R (b7_continuous_ratio.R), which solves the
// two-sample normal-approximation power equation with n_E = ratio * n_C by uniroot (no closed form).
// Run: node --test powerma/tests/b7_continuous_ratio.test.cjs
const {test} = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
const {execFileSync, spawnSync} = require('node:child_process'); const os = require('node:os');
const ROOT = path.resolve(__dirname, '../..');
const ref = require('./fixtures/b7_continuous_ratio.json');

function page() {
  // The page's own sampleSize() and qnorm(), taken from its inline script.
  const html = fs.readFileSync(path.join(ROOT, 'powerma/index.html'), 'utf8');
  const grab = (name) => { const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name);
    let d = 0, j = html.indexOf('{', i); for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && --d === 0) break; }
    return html.slice(i, j + 1); };
  const ctx = vm.createContext({}); vm.runInContext(grab('qnorm') + '\n' + grab('sampleSize') + '\nthis.sampleSize = sampleSize;', ctx);
  return ctx.sampleSize;
}
const sampleSize = page();
for (const c of ref.cases) {
  test(`continuous ratio ${c.ratio}: N per arm and total N equal base R (${c.id})`, () => {
    const r = sampleSize('continuous', {alpha: c.alpha, power: c.power, ratio: c.ratio, md: c.md, sdC: c.sd});
    assert.ok(Math.abs(r.nPerArmRaw - c.nPerArmRaw) <= 1e-6 * c.nPerArmRaw, `n per arm: page ${r.nPerArmRaw}, R ${c.nPerArmRaw}`);
    assert.equal(r.nPerArm, c.nPerArm); assert.equal(r.totalN, c.totalN);
  });
}
// Codex review of #848: the whole-number arms must keep the ratio (no fewer than ratio * control) and reach the power.
test('unequal arms: the integer design keeps the allocation and reaches the target power', () => {
  const c = {alpha: 0.05, power: 0.8, ratio: 0.5, md: 1.8, sdC: 1};
  const r = sampleSize('continuous', c);
  assert.deepEqual([r.nPerArm, r.totalN], [8, 12]);
  for (const ratio of [0.1, 0.5, 0.7, 1.5, 2, 3]) for (const md of [0.3, 0.9, 1.8, 2.6]) {
    const s = sampleSize('continuous', {alpha: 0.05, power: 0.8, ratio, md, sdC: 1}), nC = s.nPerArm, nE = s.totalN - nC;
    assert.ok(nE >= ratio * nC - 1e-9, `ratio ${ratio} md ${md}: arms ${nC}, ${nE}`);
    // power Phi(d / sqrt(1/nC + 1/nE) - z_{0.975}) >= 0.8 = Phi(z_0.8)
    assert.ok(md / Math.sqrt(1 / nC + 1 / nE) - 1.959963984540054 >= 0.8416212335729143 - 1e-9, `ratio ${ratio} md ${md}: underpowered`);
  }
});
const hasR = spawnSync('Rscript', ['--version']).status === 0;
test('the downloaded R check recomputes a ratio-2 continuous design with the same sizes as base R', {skip: !hasR && 'Rscript not found'}, () => {
  const ctx = vm.createContext({}); ctx.globalThis = ctx;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'powerma/rcheck.js'), 'utf8'), ctx);
  const c = ref.cases.find(x => x.ratio === 2), I2 = 40, D2 = 50;
  const adj = (f) => [Math.ceil(c.nPerArm / (1 - f)), Math.ceil(c.totalN / (1 - f)), null];
  const st = {outcome: 'continuous', method: 'arcsine', alpha: c.alpha, power: c.power, ratio: c.ratio, i2Pct: I2, d2Pct: D2,
    p0: 0.15, rrr: 0.2, md: c.md, sd: c.sd, page: [[c.nPerArm, c.totalN, null], adj(I2 / 100), adj(D2 / 100)]};
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'powerma-')), 'check.R');
  fs.writeFileSync(f, ctx.AlmPowerRCheck.buildRScript(st));
  const out = execFileSync('Rscript', ['--vanilla', f], {encoding: 'utf8'});
  assert.match(out, /^MATCH 6\/6$/m, out);
});
