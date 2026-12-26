import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { load } = createRequire(import.meta.url)('./limitations-helper.cjs');
const anchor = '  init();\n})();';
const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const near = (actual, expected, tol = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual}, expected ${expected}`);

// Synthetic adversarial fixture from the review: REML alternates between zero and
// positive tau2 as ED50 moves onto/off its upper bound. These are not study records.
const OSCILLATING = `study,treatment,dose,effect,se
S0,Placebo,0,0.33257776079699397,0.5009062073379755
S0,A,1,1.1742949392646551,0.30280323009472343
S1,Placebo,0,0.32921481179073453,0.4747569404728711
S1,A,2,-0.029457297734916232,0.19437459213193506
S2,Placebo,0,-0.027995208743959665,0.31338456060737374
S2,A,5,-0.06802834197878838,0.33377897515427324
S3,Placebo,0,0.13330530608072877,0.3016855606995523
S3,A,10,1.7884954557252617,0.05595740871038288
S4,Placebo,0,0.24753527296707034,0.052721488028764724
S4,A,1,0.3951422441750765,0.1328950660256669
S5,Placebo,0,-0.4443792807869613,0.257139110211283
S5,A,2,-0.21694716867059471,0.3754584222054109
S6,Placebo,0,0.09651089599356055,0.06003198746591806
S6,A,5,1.1044542044401169,0.14197069368790835
S7,Placebo,0,-0.22611029585823417,0.29180595112964514
S7,A,10,0.9194449492228718,0.19883805894758552`;

const csvOf = pairs => 'study,treatment,dose,effect,se\n' + pairs.flatMap(([y, se], i) =>
  [`S${i + 1},Placebo,0,0,0.1`, `S${i + 1},A,10,${y},${se}`]).join('\n');
const FOUR = csvOf([[0, .1], [1, .4], [.5, .2], [.8, .3]]);
const EIGHT = csvOf([[-1, .1], [.1, .4], [.5, .2], [1.3, .3], [-.5, .12], [1.5, .5], [-.8, .25], [1.2, .2]]);

async function page(extra = '') {
  const p = await load(source.replace(anchor, `
    window.__review = { fitNetwork, jointSolve };
    ${extra}
${anchor}`));
  p.ctx.setTimeout = fn => { setImmediate(fn); return 0; };
  return p;
}

function fit(p, csv, model = 'log_linear', random = true) {
  const api = p.ctx.__p61;
  const el = id => p.document.getElementById(id);
  api.state.rawData = api.parseCSV(csv);
  el('modelSelect').value = model;
  el('randomEffectsToggle').checked = random;
  el('baselineToggle').checked = false;
  el('multiArmToggle').checked = false;
  el('tau2Method').value = 'reml';
  el('targetDose').value = '10';
  el('referenceSelect').value = 'Placebo';
  el('bootstrapIter').value = '200';
  el('bootstrapSeed').value = '42';
  p.ctx.seedNmaRng(42);
  api.updateAnalysis();
  return api;
}

test('nonconverged random-effects network withholds fits and tau2', async () => {
  const p = await page();
  const api = fit(p, OSCILLATING, 'emax', false);
  // R weighted lm, profiling log ED50 at tau2 = 0 (review convergence.R).
  near(api.state.fits.A.ed50, 29.535383, 1e-4);
  near(api.state.lastStats.find(r => r.treatment === 'A').target, 1.472310);
  const result = p.ctx.__review.fitNetwork(api.state.rawData, 'emax', { randomEffects: true, tau2Method: 'reml' });
  assert.equal(Object.keys(result.fits).length, 0, 'do not publish the last oscillating iterate');
  assert.equal(result.jointSolved, false);
  assert.ok(Number.isNaN(result.globalTau2));
  assert.equal(Object.keys(result.candidates).length, 0);
  assert.equal(result.adjustedData.length, 0);
});

test('page clears previous results and warns when random-effects fitting does not converge', async () => {
  const p = await page();
  const api = fit(p, EIGHT);
  await api.runBootstrap();
  assert.ok(api.state.bootstrapResult && api.state.lastStats.length);
  fit(p, OSCILLATING, 'emax');
  assert.match(api.state.validation.warnings.join(' '), /did not converge.*withheld/i);
  assert.equal(api.state.lastStats.length, 0);
  assert.equal(api.state.lastCurves.length, 0);
  assert.equal(Object.keys(api.state.fits).length, 0);
  assert.equal(Object.keys(api.state.fitCandidates).length, 0);
  assert.ok(Number.isNaN(api.state.globalTau2));
  assert.equal(api.state.bootstrapResult, null);
  assert.equal(p.document.getElementById('summaryBody').innerHTML, '');
});

test('bootstrap gives repeated study draws separate offsets without mutating the source rows', async () => {
  const p = await page(`
    const originalFit = fitNetwork;
    fitNetwork = (...args) => {
      const result = originalFit(...args);
      if (window.__draws && args[3] === 2) window.__draws.push({ rows: args[0], result });
      return result;
    };
    // Force S1,S1,S2,S2; only the resampling RNG is controlled, not the estimator.
    makeRng = () => { let i = 0; return () => [0, 0, .25, .25][i++ % 4]; };
  `);
  const api = fit(p, FOUR);
  const original = JSON.stringify(api.state.rawData);
  p.ctx.__draws = [];
  p.document.getElementById('bootstrapIter').value = '50';
  await api.runBootstrap();
  assert.equal(p.ctx.__draws.length, 50);
  for (const { rows, result } of p.ctx.__draws) {
    assert.equal(new Set(rows.map(r => r.study)).size, 4, 'each draw is an independent cluster');
    for (let i = 0; i < 8; i += 2) assert.equal(rows[i].study, rows[i + 1].study, 'keep arms together');
    assert.equal(result.residualDf, 3); // 8 rows - 4 offsets - 1 slope
    // Independently reproduced with metafor rma(effect, se^2, mods = ~0+factor(study)+x), REML.
    near(result.globalTau2, 0.11298774033470241);
    near(api.predictModel(result.fits.A, 10), 0.3831686460230777);
  }
  assert.equal(JSON.stringify(api.state.rawData), original);
});

test('seeded bootstrap intervals match independent draw labels', async () => {
  const p = await page();
  const api = fit(p, EIGHT);
  await api.runBootstrap();
  const result = api.state.bootstrapResult;
  assert.equal(result.targetCounts.A, 200);
  // Review's seed-42 200-draw replay with distinct study labels for every draw.
  near(result.targetCI.A.low, -0.38187266702242273);
  near(result.targetCI.A.high, 0.8481228273317803);
});

test('converged random-effects curves and row weights use the reported tau2', async () => {
  const p = await page();
  const api = fit(p, EIGHT);
  const state = api.state;
  assert.ok(state.globalTau2 > 0);
  for (const row of state.data) {
    assert.equal(row.tau2, state.globalTau2);
    near(row.weight, 1 / (1 / row.baseWeight + state.globalTau2), 1e-12);
  }
  const joint = p.ctx.__review.jointSolve(state.rawData, state.fits, false, { tau2ByTreatment: state.tau2ByTreatment });
  near(api.predictModel(joint.fits.A, 10), api.predictModel(state.fits.A, 10), 1e-10);
});
