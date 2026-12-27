import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { load } = createRequire(import.meta.url)('./limitations-helper.cjs');
const anchor = '  init();\n})();';
const source = readFileSync(new URL('../app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) <= 1e-6, `${actual}, expected ${expected}`);

// Synthetic review counterexample, not study records: effect = 2 * dose / (3 + dose).
const CSV = `study,treatment,dose,effect,se
S0,Placebo,0,0,0.01
S0,A,1,0.5,0.01
S1,Placebo,0,0,0.01
S1,A,5,1.25,0.01
S2,Placebo,0,0,0.01
S2,A,20,1.7391304347826086,0.01`;

test('Auto compares joint AICc even when the identified curve has no conditional AICc', async t => {
  const p = await load(source.replace(anchor, '  window.__autoReview = { jointAICc };\n' + anchor));
  const api = p.ctx.__p61;
  const el = id => p.document.getElementById(id);
  api.state.rawData = api.parseCSV(CSV);
  el('randomEffectsToggle').checked = false;
  el('baselineToggle').checked = false;
  el('multiArmToggle').checked = false;
  el('covariateToggle').checked = false;
  el('referenceSelect').value = 'Placebo';
  el('targetDose').value = '10';
  const run = model => {
    el('modelSelect').value = model;
    api.updateAnalysis();
    const score = p.ctx.__autoReview.jointAICc(api.state.rawData, api.state.fits, false);
    return { row: api.state.lastStats.find(r => r.treatment === 'A'), score, fit: api.state.fits.A };
  };

  const manual = run('emax');
  assert.ok(!Number.isFinite(manual.fit.aicc), 'three treatment rows cannot supply conditional AICc');
  assert.equal(manual.score.joint.unidentified.length, 0);
  assert.equal(manual.score.joint.df, 1); // Six arms, three offsets, Emax and ED50.
  near(manual.row.target, 20 / 13);
  // Known variances, zero residual: -2 log L + 2*p*max(n,p+2)/(max(n,p+2)-p-1).
  near(manual.score.aicc, 6 * Math.log(2 * Math.PI * 0.01 ** 2) + 70);

  const auto = run('auto');
  t.diagnostic(`Auto ${auto.row.model}: target=${auto.row.target}, joint AICc=${auto.score.aicc}; Emax: target=${manual.row.target}, joint AICc=${manual.score.aicc}`);
  assert.equal(auto.row.model, 'emax');
  near(auto.row.target, manual.row.target);
  near(auto.score.aicc, manual.score.aicc);
});
