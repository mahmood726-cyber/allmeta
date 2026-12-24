// Pairwise Pro (Pairwiseai/app.js; the same function is in app.min.js, the -bundle, -dist and -min builds and
// Truthcert1/app.min.js): "Run Copas" does not adjust anything, and reports a standard error 6.63 times too large.
//
// TEST ONLY. It fails on main on purpose; the fix is a decision (see the pull request).
//
// Fault class: an "adjusted" result built from the unadjusted fit (found while checking the page against
// fault classes seen in publication-bias R packages). copasSelectionModelAdjusted() searches a fixed grid
// gamma0 in [-2, 0], gamma1 in [0, 2] for the smallest weighted Q, with weights (1/v_i) * p_i,
// p_i = pnorm(gamma0 + gamma1/se_i). At gamma1 = 0 every p_i is the same constant, so Q is the ordinary Q
// times that constant, and the smallest constant on the grid (pnorm(-2) = 0.0228, the first grid point) always
// wins. The "Copas-adjusted" estimate is therefore the unadjusted common-effect estimate, the interpretation
// is always "Minimal publication bias detected", and the reported SE is sqrt(1 / (sum(1/v_i) * 0.0228)),
// i.e. the common-effect SE times 1/sqrt(pnorm(-2)) = 6.63, so the CI is 6.63 times too wide.
//
// Reference: exact arithmetic for the SE (the estimate equals the common-effect estimate, whose SE is
// sqrt(1/sum(1/v_i))). The same held on 60 of 60 further simulated data sets in the audit (not repeated here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CC = createRequire(import.meta.url)(path.join(here, '../../../../shared/copas-core.js'));
const src = readFileSync(path.join(here, '../../../../Pairwiseai/app.js'), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const copas = new Function('pnorm', cut('function copasSelectionModelAdjusted(', 'function copasSelectionModel(') +
  cut('function interpretCopas(', 'function zejnullahiCI(') + '\nreturn copasSelectionModelAdjusted;')(CC.pnorm);

// three simulated data sets (14, 8 and 12 studies; the first with true mean 0 and strong selection for significance)
const DATA = [
  { te: [0.29, 0.455, 0.709, 0.244, 0.012, 0.444, -0.004, -0.217, 0.818, 0.145, 0.054, 0.186, -0.097, 0.118],
    se: [0.08, 0.423, 0.411, 0.14, 0.052, 0.264, 0.472, 0.294, 0.447, 0.057, 0.134, 0.058, 0.319, 0.063] },
  { te: [0.442, 0.201, 0.719, 0.957, 0.563, 0.071, 0.188, 0.253], se: [0.17, 0.082, 0.266, 0.451, 0.18, 0.144, 0.086, 0.065] },
  { te: [0.547, 0.237, 0.449, -0.24, 0.734, 0.577, 0.519, 0.255, 0.688, -0.462, 0.286, 0.135],
    se: [0.297, 0.113, 0.097, 0.345, 0.319, 0.224, 0.333, 0.057, 0.213, 0.45, 0.056, 0.232] },
];
const fits = DATA.map(d => ({ d, r: copas(d.te, d.se.map(s => s * s)), feSE: Math.sqrt(1 / d.se.reduce((a, s) => a + 1 / (s * s), 0)) }));

test('the function runs and returns an estimate on each data set', () => {
  for (const { r } of fits) { assert.equal(r.success, true); assert.ok(Number.isFinite(r.theta_adj)); }
});

test('an estimate equal to the unadjusted one must carry the unadjusted standard error', () => {
  for (const { r, feSE } of fits) {
    if (Math.abs(r.theta_adj - r.theta_unadj) > 1e-9) continue;
    assert.ok(Math.abs(r.se_adj / feSE - 1) < 0.01,
      `no adjustment was made (estimate ${r.theta_adj.toFixed(4)}), yet SE ${r.se_adj.toFixed(4)} is ${(r.se_adj / feSE).toFixed(2)} times the common-effect SE ${feSE.toFixed(4)}`);
  }
});

test('the search over the selection parameters must not end at its first grid point on every data set', () => {
  const first = fits.filter(({ r }) => r.gamma0 === -2 && r.gamma1 === 0).length;
  assert.ok(first < fits.length, `gamma0 = -2, gamma1 = 0 chosen on ${first} of ${fits.length} data sets`);
});
