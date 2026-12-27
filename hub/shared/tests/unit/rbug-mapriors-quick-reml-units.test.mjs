// R-package bug bench, wave 2. Bug class: an iteration that stops on an absolute rule, so the answer changes with the
// unit of the outcome (metafor audit rows M03 and M11 are this class in another package).
// mapriors, method "Quick normal approximation", continuous endpoint: deriveMAPContinuous() refines tau^2 by Fisher
// scoring for REML and stopped when |information| < 1e-15 or |step| < 1e-10. The information is in units of 1/variance^2
// and the step in units of variance, so for means in large units (variances of 1e7 and more: costs, cell counts) the
// loop stopped before its first step and reported the DerSimonian-Laird start as REML; for very small units
// (variances near 1e-10) it stopped a step early.
// Here: six historical control arms, means multiplied by c (SDs with them). tau^2 / c^2 and the MAP interval / c must
// not depend on c, and tau^2 must be the REML value (shared/ma-core.js, itself checked against metafor at tol 1e-12).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
require('../../../../shared/ma-core.js');
const html = readFileSync(new URL('../../../../mapriors/index.html', import.meta.url), 'utf8');
const a = html.indexOf('function deriveMAPContinuous('), b = html.indexOf('\nfunction ', a + 10);
const make = new Function('studies', 'moritaESSMixture', 'normalQuantile', html.slice(a, b) + '\n; return deriveMAPContinuous;');
const ARMS = [[5.1, 2.0, 40], [4.2, 2.2, 35], [6.3, 1.9, 50], [5.6, 2.1, 45], [3.9, 2.4, 30], [6.8, 2.0, 60]];
const fit = c => make(ARMS.map(r => ({ mean: r[0] * c, sd: r[1] * c, n: r[2] })), () => 1, () => 1.959963984540054)(0.8, 0.95);
const reml = globalThis.AlmMaCore.tau2REML(ARMS.map(r => r[0]), ARMS.map(r => r[1] * r[1] / r[2]));

test('mapriors quick mode, continuous: tau^2 is the REML value in natural units', () => {
  const f = fit(1);
  assert.ok(Math.abs(f.tau2 - reml) < 1e-8, `${f.tau2} vs REML ${reml}`);
});

for (const c of [1e-8, 1e-6, 1e-4, 1e-2, 1e2, 1e4, 1e6, 1e8]) {
  test(`mapriors quick mode, continuous: same answer with the outcome in units ${c} times as large`, () => {
    const f = fit(c), base = fit(1);
    assert.ok(Math.abs(f.tau2 / (c * c) - reml) < 1e-7 * reml, `tau^2 ${f.tau2 / (c * c)} vs REML ${reml}`);
    for (const k of ['map_mu', 'map_se', 'map_lower', 'map_upper', 'robust_se', 'robust_lower', 'robust_upper'])
      assert.ok(Math.abs(f[k] / c - base[k]) < 1e-7 * Math.abs(base[k]), `${k}: ${f[k] / c} vs ${base[k]}`);
    assert.ok(Math.abs(f.I2 - base.I2) < 1e-9 && Math.abs(f.Q - base.Q) < 1e-7 * base.Q);
  });
}
