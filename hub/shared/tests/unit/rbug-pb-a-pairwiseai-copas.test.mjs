// Pairwise Pro (Pairwiseai/app.js and its built copies; the same function is in Truthcert1/app.min.js): the card
// that was called "Copas Selection Model" / "Run Copas" does not fit a Copas model. It must say so.
//
// Fault class: an "adjusted" result built from the unadjusted fit (found while checking the page against
// fault classes seen in publication-bias R packages). copasSelectionModelAdjusted() searches a fixed grid
// gamma0 in [-2, 0], gamma1 in [0, 2] for the smallest weighted Q, with weights (1/v_i) * p_i,
// p_i = pnorm(gamma0 + gamma1/se_i). At gamma1 = 0 every p_i is the same constant, so Q is the ordinary Q
// times that constant, and the smallest constant on the grid (pnorm(-2) = 0.0228, the first grid point) always
// wins. The value returned is therefore the unadjusted common-effect estimate, and the reported SE is
// sqrt(1 / (sum(1/v_i) * 0.0228)), i.e. the common-effect SE times 1/sqrt(pnorm(-2)) = 6.63.
//
// Decision: no engine change. The card is labelled as a heuristic sensitivity display, not a Copas
// selection-model fit; it says the value is the unadjusted estimate with a widened standard error and points
// to the Copas page. This test pins (a) that the numbers are unchanged and (b) the label, in the source and
// in each built copy. Labels are applied by scripts/patch_pairwiseai_copas_label.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../../../..');
const read = f => readFileSync(path.join(root, f), 'utf8');
const CC = createRequire(import.meta.url)(path.join(root, 'shared/copas-core.js'));
const src = read('Pairwiseai/app.js');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const engine = cut('function copasSelectionModelAdjusted(', 'function copasSelectionModel(') +
  cut('function interpretCopas(', 'function zejnullahiCI(');
const copas = new Function('pnorm', engine + '\nreturn copasSelectionModelAdjusted;')(CC.pnorm);

// three simulated data sets (14, 8 and 12 studies; the first with true mean 0 and strong selection for significance)
const DATA = [
  { te: [0.29, 0.455, 0.709, 0.244, 0.012, 0.444, -0.004, -0.217, 0.818, 0.145, 0.054, 0.186, -0.097, 0.118],
    se: [0.08, 0.423, 0.411, 0.14, 0.052, 0.264, 0.472, 0.294, 0.447, 0.057, 0.134, 0.058, 0.319, 0.063],
    // [theta_unadj, theta_adj, se_adj, ci_lower, ci_upper] as returned before this change
    was: [0.1348694436973887, 0.13486944369738874, 0.16858854148692473, -0.19556409761698373, 0.4653029850117612] },
  { te: [0.442, 0.201, 0.719, 0.957, 0.563, 0.071, 0.188, 0.253], se: [0.17, 0.082, 0.266, 0.451, 0.18, 0.144, 0.086, 0.065],
    was: [0.25430987919289416, 0.25430987919289405, 0.2593778443917263, -0.2540706958148895, 0.7626904542006776] },
  { te: [0.547, 0.237, 0.449, -0.24, 0.734, 0.577, 0.519, 0.255, 0.688, -0.462, 0.286, 0.135],
    se: [0.297, 0.113, 0.097, 0.345, 0.319, 0.224, 0.333, 0.057, 0.213, 0.45, 0.056, 0.232],
    was: [0.30473563269870135, 0.3047356326987013, 0.21913846784763172, -0.12477576428265685, 0.7342470296800594] },
];

test('numbers are unchanged: the engine function is byte-identical and returns the same values', () => {
  assert.equal(createHash('sha256').update(engine).digest('hex'),
    '348de5dab647e4eeee70dac07f00f0c6420d011ba446d75cc693e8b15af83c21');
  for (const d of DATA) {
    const r = copas(d.te, d.se.map(s => s * s));
    assert.equal(r.success, true);
    assert.deepEqual([r.theta_unadj, r.theta_adj, r.se_adj, r.ci_lower, r.ci_upper], d.was);
  }
});

test('what the label states is true of the numbers: unadjusted estimate, standard error 6.63 times wider', () => {
  for (const d of DATA) {
    const r = copas(d.te, d.se.map(s => s * s));
    const feSE = Math.sqrt(1 / d.se.reduce((a, s) => a + 1 / (s * s), 0));
    assert.ok(Math.abs(r.theta_adj - r.theta_unadj) < 1e-12);
    assert.ok(Math.abs(r.se_adj / feSE - 1 / Math.sqrt(CC.pnorm(-2))) < 1e-9);
    assert.ok(Math.abs(r.se_adj / feSE - 6.63) < 0.01);
    assert.equal(r.gamma0, -2); assert.equal(r.gamma1, 0);
  }
});

const P = 'Pairwiseai/';
const CARDS = ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
  'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-fast.html'].map(f => P + f);
const RESULTS = [P + 'app.js', P + 'app.min.js', P + 'TruthCert-PairwisePro-v1.0-bundle.html',
  P + 'TruthCert-PairwisePro-v1.0-dist.html', P + 'TruthCert-PairwisePro-v1.0-min.html'];

for (const f of CARDS) test(`card label, ${f}: heuristic display, not a Copas fit, with a pointer to the Copas page`, () => {
  const h = read(f);
  assert.ok(!h.includes('Copas Selection Model</h3>'), 'old card title still present');
  assert.ok(!h.includes('>Run Copas</button>'), 'old button text still present');
  assert.ok(!h.includes('Best-performing bias adjustment'), 'old subtitle still present');
  assert.match(h, /Selection sensitivity display \(heuristic, not a Copas model fit\)<\/h3>/);
  assert.match(h, /id="copasHeuristicNote">Heuristic sensitivity display, not a Copas selection-model fit\./);
  assert.match(h, /unadjusted common-effect estimate with a widened standard error/);
  assert.match(h, /<a href="\.\.\/copas\/index\.html">Copas selection model page<\/a>/);
  assert.match(h, /onclick="runCopasModel\(\)">Run heuristic display<\/button>/);
});

for (const f of RESULTS) test(`result labels, ${f}: no "Adjusted" estimate, no publication-bias verdict`, () => {
  const h = read(f);
  const at = h.indexOf('function runCopasModel(');
  const body = h.slice(at, h.indexOf('showToast("Copas model failed', at));
  assert.ok(at > 0 && body.length > 200 && body.length < 6000, 'runCopasModel not found');
  assert.ok(!body.includes('Adjusted \u03b8:'), 'still labelled "Adjusted"');
  assert.ok(!body.includes('${e.interpretation}'), 'still prints the "publication bias detected" sentence');
  assert.ok(!body.includes('Bias estimate:'));
  assert.ok(body.includes('Heuristic \u03b8 (not Copas-adjusted):'));
  assert.ok(body.includes('95% CI (widened SE):'));
  assert.ok(body.includes('Heuristic sensitivity display, not a Copas selection-model fit.'));
  assert.ok(body.includes('does not measure or test for publication bias'));
  assert.ok(body.includes('../copas/index.html'));
  // the values printed are the same fields as before
  for (const v of ['e.theta_unadj.toFixed(4)', 'e.theta_adj.toFixed(4)', 'e.ci_lower.toFixed(4)', 'e.ci_upper.toFixed(4)'])
    assert.ok(body.includes(v), v);
});

test('Truthcert1/app.min.js (same function): result row no longer says "Adjusted"', () => {
  const h = read('Truthcert1/app.min.js');
  const at = h.indexOf('function runCopasModel(');
  const body = h.slice(at, h.indexOf('showToast("Copas model failed', at));
  assert.ok(!body.includes('Adjusted \u03b8:'));
  assert.ok(body.includes('Heuristic \u03b8 (not Copas-adjusted):'));
});

test('the pointer leads to a page that exists', () => {
  assert.match(read('copas/index.html'), /<title>/);
});
