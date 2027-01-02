'use strict';
// Every copy of the Pairwise AI engine that is served from the repository (bundle, app.js and the older dist / min /
// optimized / app.min / evalue copies, plus Truthcert1/app.min.js) is loaded the same way (named functions cut out of
// the file, with the functions they call) and checked for three faults that were fixed in the bundle first:
//  1. calculateEVPPI returned sqrt(explained variance / 2 pi): EVPPI 78.92 for a parameter with EVPI 39.08. The
//     regression-metamodel value equals EVPI for the driving parameter (39.0754, the value of r_evppi_regression.test.cjs) and 0 for an irrelevant one.
//  2. fragilityIndex called calculateEffectSizes, which is defined nowhere: it threw on every significant analysis.
//  3. HR standard error from a CI divided by 3.92 instead of 2 * qnorm(.975) (Truthcert1 copy; tolerance 1e-9 against R).
// Run: node --test Pairwiseai/tests/shipped_copies_faults.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..', '..');
globalThis.__core = require(path.join(root, 'shared', 'ma-core.js'));
const COPIES = [
  ['Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', { evppi: 1 }], ['Pairwiseai/app.js', { evppi: 1 }],
  ['Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html', { evppi: 1 }], ['Pairwiseai/TruthCert-PairwisePro-v1.0-min.html', { evppi: 1 }],
  ['Pairwiseai/TruthCert-PairwisePro-v1.0-optimized.html', { evppi: 0 }], ['Pairwiseai/app.min.js', { evppi: 1 }],
  ['Pairwiseai/pairwise-pro-v2_2_evalue (5).html', { evppi: 0 }], ['Truthcert1/app.min.js', { evppi: 1 }],
];
const PRE = `var AlmMaCore=globalThis.__core; var AppState={settings:{dataType:'binary',effectMeasure:'OR',measure:'OR',continuityCorrection:'constant'}};
var CONFIG={CONTINUITY_CORRECTION:0.5}; var AlmTail={pnormUpper:(z)=>0.5*erfc(z/Math.SQRT2)};
function erfc(x){const z=Math.abs(x),t=1/(1+0.5*z);const r=t*Math.exp(-z*z-1.26551223+t*(1.00002368+t*(0.37409196+t*(0.09678418+t*(-0.18628806+t*(0.27886807+t*(-1.13520398+t*(1.48851587+t*(-0.82215223+t*0.17087277)))))))));return x>=0?r:2-r;}`;

function cut(src, name) {   // text of `function name(...) {...}`; null if absent. The end is the first brace-balanced
  // closing brace after which the text parses (strings, comments and regex literals are not tokenised here).
  const m = new RegExp('(^|[\\n;}])[ \\t]*function ' + name.replace(/\$/g, '\\$') + '\\s*\\(').exec(src);
  if (!m) return null;
  const a = src.indexOf('function', m.index);
  let d = 0;
  for (let k = src.indexOf('{', a); k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}' && --d === 0) {
      const t = src.slice(a, k + 1);
      try { new vm.Script(t); return t; } catch (e) { /* a brace inside a string or comment: keep scanning */ }
    }
  }
  throw new Error('no parseable end for ' + name);
}
// Functions each check needs (those a copy lacks are skipped; a missing one that is really needed fails the check).
const DEPS = ['convertToEffectSizes', 'getContinuityCorrection', 'pairwiseNonZeroOR', 'calculateLogOR', 'calculateLogRR', 'calculateRD', 'calculateSMD', 'calculateMD',
  'sum', 'estimateTau2_REML', 'estimateTau2_REML_local', 'estimateTau2_DL', 'pairwiseDLCoefficient', 'resolveGenQWeights', 'calculatePooledEstimate', 'calculateEVPI', 'pnorm', 'qnorm', 'dnorm', 'lgamma', 'qt', 'tQuantile'];
function load(file, roots) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  const ctx = vm.createContext({ console, Math });
  ctx.globalThis = ctx; ctx.__core = globalThis.__core;
  vm.runInContext(PRE, ctx);
  const have = new Set();
  for (const n of [...new Set([...roots, ...DEPS])]) {
    const t = cut(src, n);
    if (t !== null) { vm.runInContext(t, ctx, { filename: file + '#' + n }); have.add(n); }
  }
  return { ctx, has: (n) => have.has(n) };
}

// The synthetic PSA of validation/r-misc/evppi_r.R (set.seed(20270101); n = 2000; lambda = 20000; th1 ~ N(.30, .10),
// th2 ~ N(1000, 400); effect = .05 + .10 th1, cost = 1500), rebuilt with a JS port of R's RNG (r_rng.cjs).
// R 4.6.2 / voi 1.0.3 on CI: EVPI = EVPPI(th1) = 39.0753578188929 (voi::evpi, linear metamodel and voi::evppi gam agree), EVPPI(th2) = 0.
const { setSeed } = require('./r_rng.cjs');
const rng = setSeed(20270101), TH1 = rng.rnorm(2000, 0.30, 0.10), TH2 = rng.rnorm(2000, 1000, 400), LAMBDA = 20000;
const PSA = { rawResults: TH1.map((t, i) => ({ parameters: { th1: t, th2: TH2[i] }, outputs: { effect: 0.05 + 0.10 * t, cost: 1500 } })) };
const R_EVPI = 39.0753578188929;
const studies = () => [{ events_t: 5, n_t: 100, events_c: 20, n_c: 100 }, { events_t: 8, n_t: 120, events_c: 25, n_c: 118 }, { events_t: 3, n_t: 60, events_c: 12, n_c: 62 }];

for (const [file, cfg] of COPIES) {
  test(`${file}: loads, and every copy has calculateEVPPI where expected`, () => {
    const { has } = load(file, ['convertToEffectSizes']);
    assert.ok(has('convertToEffectSizes'));
    assert.equal(has('calculateEVPPI') || fs.readFileSync(path.join(root, file), 'utf8').includes('function calculateEVPPI('), !!cfg.evppi);
  });
  if (cfg.evppi) test(`${file}: EVPPI equals the regression value (39.0754 = EVPI; 0 for an irrelevant parameter)`, () => {
    const { ctx } = load(file, ['calculateEVPPI', 'calculateEVPI']);
    const f = vm.runInContext('calculateEVPPI', ctx);
    const e1 = f(PSA, 'th1', LAMBDA).evppiPerPatient, e2 = f(PSA, 'th2', LAMBDA).evppiPerPatient;
    assert.ok(Math.abs(e1 - R_EVPI) < 1e-6, `EVPPI(th1) ${e1} vs R ${R_EVPI}`);
    assert.ok(Math.abs(e2) < 1e-6, `EVPPI(th2) ${e2}`);
    if (ctx.calculateEVPI) assert.ok(Math.abs(vm.runInContext('calculateEVPI', ctx)(PSA, LAMBDA).evpiPerPatient - R_EVPI) < 1e-6);
  });
  test(`${file}: fragilityIndex returns a number for a significant binary analysis`, () => {
    const { ctx } = load(file, ['fragilityIndex']);
    const r = vm.runInContext('fragilityIndex', ctx)(studies(), { p_value: 0.001 });
    assert.equal(r.available, true);
    assert.ok(Number.isInteger(r.fragility_index) && r.fragility_index >= 1, JSON.stringify(r));
  });
  test(`${file}: HR with 95% CI 0.2-1.25 gives vi = ((log 1.25 - log 0.2) / (2 qnorm(.975)))^2 = 0.218559860851708`, () => {
    const { ctx } = load(file, ['convertToEffectSizes']);
    ctx.AppState.settings.dataType = 'hr';
    const h = vm.runInContext('convertToEffectSizes', ctx)([{ hr: 0.5, ci_lower: 0.2, ci_upper: 1.25 }], 'HR')[0];
    assert.ok(Math.abs(h.vi - 0.218559860851708) < 1e-9, `vi ${h.vi}`);
    assert.ok(Math.abs(h.yi - Math.log(0.5)) < 1e-12);
  });
}
test('Truthcert1/app.min.js: no CI-to-SE division by 3.92 remains in any copy that is served', () => {
  for (const [file] of COPIES) assert.ok(!/\/\s*3\.92\b/.test(fs.readFileSync(path.join(root, file), 'utf8')), file);
});
