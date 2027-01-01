// Direct R GLS confidence limits for the external-bias option of the page's real engine.
// Generate the saved reference using cross-network-bias-ci-reference.R (installed R packages only).
// CROSS_NETWORK_BIAS_CI_PLANT=1 substitutes a realistic wrong 90% critical value in the first CI;
// the same comparison must fail. The production source is never edited or copied.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const engine = require('../../../../shared/cross-network-synthesis.js');
const reference = JSON.parse(readFileSync(new URL('./cross-network-bias-ci-reference.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../../../../cross-network/index.html', import.meta.url), 'utf8');
assert.match(html, /<script src="\.\.\/shared\/ma-core\.js"><\/script>/);
assert.match(html, /<script src="\.\.\/shared\/cross-network-synthesis\.js"><\/script>/);

// Independently written explicit inputs: never generated observations or Cochrane data.
const cases = [
  { id: 'known-single', yi: [-0.2, -0.7], vi: [0.04, 0.02], design: ['rct', 'obs'],
    prior: { obs: { mean: -0.3, sd: 0 } } },
  { id: 'shared-obs', yi: [-0.2, -0.24, -0.18, -0.7, -0.6], vi: [0.04, 0.03, 0.05, 0.01, 0.02],
    design: ['rct', 'rct', 'rct', 'obs', 'obs'], prior: { obs: { mean: -0.1, sd: 0.3 } } },
  { id: 'both-heterogeneous', yi: [-0.6, 0.1, -0.2, -1.2, 0.8, -1.4, 0.7],
    vi: [0.02, 0.03, 0.04, 0.02, 0.05, 0.03, 0.06],
    design: ['rct', 'rct', 'rct', 'ipd', 'ipd', 'obs', 'obs'],
    prior: { ipd: { mean: 0.15, sd: 0.1 }, obs: { mean: -0.25, sd: 0.4 } } },
  { id: 'omit-unprioritised-ipd', yi: [-0.2, -0.3, 1.1, 1.3, -0.8], vi: [0.02, 0.04, 0.001, 0.002, 0.03],
    design: ['rct', 'rct', 'ipd', 'ipd', 'obs'], prior: { obs: { mean: -0.2, sd: 0.15 } } },
];
assert.equal(reference.cases.length, cases.length);
const fields = ['mu_synthesis', 'se_synthesis', 'ci_lo', 'ci_hi', 'mu_anchor',
  'se_anchor', 'tau2_rct', 'sigma2_ipd', 'sigma2_obs'];
const tolerance = 1e-6; // Absolute; deterministic GLS with no optimized variance component.

for (const [i, c] of cases.entries()) {
  test(`cross-network external-bias GLS and 95% CI against R: ${c.id}`, () => {
    const { expected, ...inputs } = reference.cases[i];
    assert.deepEqual(inputs, c, 'R and Node inputs must be identical');
    assert.deepEqual(Object.keys(expected).sort(), [...fields].sort());
    const rows = c.yi.map((yi, j) => ({ contrast: 'synthetic', yi, vi: c.vi[j], design: c.design[j] }));
    const fit = engine.fit(rows, { biasPrior: c.prior });
    const actual = { ...fit.contrasts.synthetic };
    if (process.env.CROSS_NETWORK_BIAS_CI_PLANT === '1' && i === 0) {
      actual.ci_lo = actual.mu_synthesis - 1.6448536269514722 * actual.se_synthesis;
    }
    let maxDifference = 0;
    for (const field of fields) {
      const delta = Math.abs(actual[field] - expected[field]);
      assert.ok(Number.isFinite(actual[field]) && Number.isFinite(expected[field]) && delta <= tolerance,
        `${c.id} ${field}: page=${actual[field]} R=${expected[field]} abs_difference=${delta} tolerance=${tolerance}`);
      maxDifference = Math.max(maxDifference, delta);
    }
    if (c.id === 'both-heterogeneous') {
      for (const field of ['tau2_rct', 'sigma2_ipd', 'sigma2_obs']) assert.ok(expected[field] > 0);
    }
    if (c.id === 'omit-unprioritised-ipd') assert.match(fit.warnings.join(' '), /ipd rows are not used/);
    console.log(`${c.id}: 9 fields; max absolute difference ${maxDifference}`);
  });
}
