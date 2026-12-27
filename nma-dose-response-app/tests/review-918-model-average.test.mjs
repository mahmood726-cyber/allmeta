import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { load } = createRequire(import.meta.url)('./limitations-helper.cjs');
const anchor = '  init();\n})();';
const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// Synthetic DRH regression fixture from b12-dose-response-review.test.mjs;
// these labels and effects are test inputs, not clinical study records.
const DRH = `study,treatment,dose,effect,se
S0,Placebo,0,0.0123,0.1
S0,DrugA,5,0.7847,0.1
S0,DrugA,20,1.1748,0.1
S1,Placebo,0,0.1058,0.1
S1,DrugA,5,0.9336,0.1
S1,DrugA,20,1.3730,0.1
S2,Placebo,0,0.4686,0.1
S2,DrugA,5,1.0791,0.1
S2,DrugA,20,1.6945,0.1
S3,Placebo,0,-0.2116,0.1
S3,DrugA,5,0.4111,0.1
S3,DrugA,20,0.9842,0.1
S4,Placebo,0,0.0664,0.1
S4,DrugA,5,0.8334,0.1
S4,DrugA,20,1.3452,0.1
S5,Placebo,0,0.6701,0.1
S5,DrugA,5,1.4903,0.1
S5,DrugA,20,1.6966,0.1
S6,Placebo,0,0.0613,0.1
S6,DrugA,5,0.7033,0.1
S6,DrugA,20,1.2172,0.1
S7,Placebo,0,0.3919,0.1
S7,DrugA,5,1.0818,0.1
S7,DrugA,20,1.3755,0.1`;

// Review's synthetic two-dose fixture: no comparator within any study, so
// study offsets confound Emax/ED50 even though conditional fits can return them.
const TWO_DOSE = `study,treatment,dose,effect,se
S0,A,5,1.2,.1
S0,A,20,1.5,.1
S1,A,5,1.208060461173628,.1
S1,A,20,1.852441295442369,.1
S2,A,5,1.1167706326905715,.1
S2,A,20,1.9727892280477044,.1
S3,A,5,1.1020015006799109,.1
S3,A,20,1.8423360024179603,.1
S4,A,5,1.2692712758272775,.1
S4,A,20,1.6729592514076215,.1`;

async function page() {
  return load(source.replace(anchor,
    '  window.__averageReview = { jointSolve, fitNetwork, computeAiccWeights, exportSummaryCsv };\n' + anchor));
}

function fit(p, csv = DRH, model = 'auto', random = false, reference = 'Placebo') {
  const api = p.ctx.__p61;
  const el = id => p.document.getElementById(id);
  api.state.rawData = api.parseCSV(csv);
  el('modelSelect').value = model;
  el('randomEffectsToggle').checked = random;
  el('baselineToggle').checked = false;
  el('multiArmToggle').checked = false;
  el('covariateToggle').checked = false;
  el('tau2Method').value = 'reml';
  el('targetDose').value = '10';
  el('referenceSelect').value = reference;
  api.updateAnalysis();
  return api;
}

test('Auto withholds conditional Target MA and AUC MA, retaining the selected joint fit', async t => {
  const p = await page();
  const api = fit(p);
  const row = api.state.lastStats.find(r => r.treatment === 'DrugA');
  const candidate = api.state.fitCandidates.DrugA?.find(f => f.model === 'emax');
  if (candidate) {
    const joint = p.ctx.__averageReview.jointSolve(api.state.rawData,
      { Placebo: api.state.fits.Placebo, DrugA: candidate }, false);
    t.diagnostic(`cached Emax=${api.predictModel(candidate, 10)}, joint Emax=${api.predictModel(joint.fits.DrugA, 10)}, Target MA=${row.targetAvg}`);
  }
  assert.equal(row.model, 'fp');
  assert.ok(Math.abs(row.target - 0.960976870004678) < 1e-8); // R: FP1(-0.5), zero at dose 0 (b12-dose-response-review).
  assert.ok(Number.isNaN(row.targetAvg), `conditional Target MA must be withheld: ${row.targetAvg}`);
  assert.ok(Number.isNaN(row.aucAvg), `conditional AUC MA must be withheld: ${row.aucAvg}`);
  assert.match(api.state.validation.warnings.join(' '), /Auto.*Target MA.*AUC MA.*withheld/i);
  const rows = p.document.getElementById('summaryBody').children;
  const drugCells = rows.filter(r => r.innerHTML.includes('DrugA')).at(-1).innerHTML.match(/<td[^>]*>[\s\S]*?<\/td>/g);
  // The displayed columns use the same unavailable marker as other withheld estimates.
  assert.equal(drugCells[19], '<td>-</td>'); // AUC MA
  assert.equal(drugCells[21], '<td>-</td>'); // Target MA
});

test('Auto network results expose no averaging candidates or conditional AICc weights', async () => {
  const p = await page();
  const api = fit(p);
  for (const randomEffects of [false, true]) {
    const result = p.ctx.__averageReview.fitNetwork(api.state.rawData, 'auto', { randomEffects });
    assert.ok(result.jointSolved);
    assert.equal(Object.keys(result.candidates).length, 0);
    assert.equal(p.ctx.__averageReview.computeAiccWeights(result.candidates.DrugA), null);
  }
});

test('Auto does not resurrect the unidentified Emax model on the two-dose fixture', async t => {
  const p = await page();
  const api = fit(p, TWO_DOSE, 'auto', false, '');
  const rejected = p.ctx.__averageReview.fitNetwork(api.state.rawData, 'emax');
  assert.ok(rejected.notIdentified.includes('A'), 'Emax must be rejected by the joint fit');
  assert.equal(rejected.fits.A, undefined);
  const candidates = api.state.fitCandidates.A || [];
  t.diagnostic(`Auto weights: ${JSON.stringify(p.ctx.__averageReview.computeAiccWeights(candidates))}`);
  assert.ok(!candidates.some(f => f.model === 'emax'), 'unidentified Emax must not re-enter the averaging cache');
  assert.ok(api.state.lastStats.length > 0);
  assert.ok(api.state.lastStats.every(r => Number.isNaN(r.targetAvg) && Number.isNaN(r.aucAvg)));
});

test('Auto JSON and CSV exports withhold both averages', async () => {
  const p = await page();
  const api = fit(p);
  const downloads = [];
  p.ctx.Blob = class { constructor(parts) { downloads.push(parts.join('')); } };
  api.exportJson();
  const payload = JSON.parse(downloads.pop());
  for (const row of payload.summary) {
    assert.equal(row.targetAvg, null);
    assert.equal(row.aucAvg, null);
  }
  p.ctx.__averageReview.exportSummaryCsv();
  const [header, ...rows] = downloads.pop().split('\n').map(s => s.split(','));
  for (const row of rows) {
    assert.equal(row[header.indexOf('target_avg')], 'NaN');
    assert.equal(row[header.indexOf('auc_avg')], 'NaN');
  }
});

test('switching away from Auto retains single-model summaries and clears the warning', async () => {
  const p = await page();
  fit(p);
  const api = fit(p, DRH, 'log_linear');
  for (const row of api.state.lastStats) {
    assert.equal(row.targetAvg, row.target);
    assert.equal(row.aucAvg, row.auc);
  }
  assert.doesNotMatch(api.state.validation.warnings.join(' '), /Auto.*Target MA.*withheld/i);
});
