'use strict';
// Pre-registered planted defects (VALIDATION_PROTOCOL.md section 6): each mutation is applied to the engine source in
// memory and the pre-registered comparisons must flag at least one check. Detected / planted is printed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const C = require('./compare.cjs');

const ENGINE = path.join(__dirname, '..', '..', 'shared', 'bayesian-multilevel-ma.js');
const SRC = fs.readFileSync(ENGINE, 'utf8');
function load(src) {
  const m = new Module(ENGINE, module);
  m.filename = ENGINE; m.paths = Module._nodeModulePaths(path.dirname(ENGINE));
  m._compile(src, ENGINE);
  return m.exports;
}
const DEFECTS = [
  ['1 drop log(denom) from the block log-determinant', 'logdet += ld + Math.log(denom);', 'logdet += ld;'],
  ['2 omit the Jacobian of s = c u / (1 - u)', 'var lj = Math.log(cb) - 2 * Math.log(1 - ub) + Math.log(cw) - 2 * Math.log(1 - uw);', 'var lj = 0;'],
  ['3 leave sigma_w^2 out of the existing-cluster predictive variance', 'sE.push(Math.sqrt(varC + nd.sw * nd.sw));', 'sE.push(Math.sqrt(varC));'],
  ['4 normal quantile instead of t(k-1) in the REML prediction interval', 'STATS.qt(0.975, k - 1)', 'STATS.qnorm(0.975)'],
  ['5 sigma_b instead of sigma_b^2 in the Sherman-Morrison denominator', 'var denom = 1 + s2b * S1;', 'var denom = 1 + sb * S1;'],
  ['6 scale^2 in place of scale in the half-Cauchy density', 'if (p.type === "halfcauchy") return -Math.log(1 + z * z);', 'if (p.type === "halfcauchy") { var z2 = s / (p.scale * p.scale); return -Math.log(1 + z2 * z2); }'],
];
const SEL = { fits: ['S2_P1', 'K_P1', 'K_P2'], reml: ['K', 'S2'], mcmc: [] };

test('unmutated engine passes the selected checks (baseline)', () => {
  const res = C.all(load(SRC), SEL).filter((c) => c.pass !== null);
  assert.ok(res.length > 60);
  assert.deepEqual(res.filter((c) => !c.pass).map((c) => `${c.fit}:${c.q}`), []);
});

let detected = 0;
for (const [name, from, to] of DEFECTS) {
  test(`planted defect ${name} is detected`, () => {
    assert.equal(SRC.split(from).length, 2, `mutation anchor must occur exactly once: ${from}`);
    let eng, res;
    try { eng = load(SRC.replace(from, to)); res = C.all(eng, SEL); } catch (e) { detected++; return; } // a crash is a detection
    const failed = res.filter((c) => c.pass === false);
    assert.ok(failed.length > 0, 'no check flagged the defect');
    detected++;
    console.log(`  defect ${name.split(' ')[0]}: ${failed.length} checks fail, e.g. ${failed[0].part}/${failed[0].fit}/${failed[0].q}`);
  });
}
test('summary', () => { console.log(`planted defects detected: ${detected} / ${DEFECTS.length}`); assert.equal(detected, DEFECTS.length); });
