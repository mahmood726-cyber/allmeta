// The Diagnostics panel's "Design Q" summed residuals that the study offsets force to zero within each study, so it was
// 0 with p = 1 (and "No significant inconsistency detected" in the JSON export) even on a strongly inconsistent network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const file = rel => fileURLToPath(new URL(`../../../../nma-dose-response-app/${rel}`, import.meta.url));
const { load } = createRequire(import.meta.url)(file('tests/limitations-helper.cjs'));

// Drug A and drug B both beat placebo by about 1 to 1.5, but B is 2 below A in the A-B studies.
const rows = ['study,treatment,dose,effect,se'];
const add = (study, arms) => arms.forEach(([t, d, y]) => rows.push(`${study},${t},${d},${y.toFixed(3)},0.1`));
for (let i = 0; i < 4; i += 1) {
  add(`AP${i}`, [['Placebo', 0, 0], ['DrugA', 10, 1 + i * 0.1], ['DrugA', 20, 1.5 + i * 0.05]]);
  add(`BP${i}`, [['Placebo', 0, 0], ['DrugB', 10, 1.2], ['DrugB', 20, 1.6 - i * 0.05]]);
  add(`AB${i}`, [['DrugA', 10, 0], ['DrugA', 20, 0.4], ['DrugB', 10, -2 - i * 0.1], ['DrugB', 20, -1.5]]);
}
// The harness page holds only form controls, so the Diagnostics cells are given to app.js here.
const app = readFileSync(file('app.js'), 'utf8').replace(/document\.getElementById\("(diag(?!nostic)\w+)"\)/g,
  '((window.__cells = window.__cells || {})["$1"] ||= document.createElement("strong"))');
const page = await load(app);
const api = page.ctx.__p61;
const cell = id => page.ctx.__cells[id].textContent;
const el = id => page.document.getElementById(id);

for (const model of ['auto', 'emax', 'log_linear']) for (const random of [false, true]) {
  test(`${model}, ${random ? 'random' : 'fixed'} effects: no design-by-treatment figure on an inconsistent network`, () => {
    api.state.rawData = api.parseCSV(rows.join('\n'));
    el('modelSelect').value = model;
    el('randomEffectsToggle').checked = random;
    el('targetDose').value = '10';
    api.updateAnalysis();
    assert.ok(api.state.loopMetrics.p < 0.001, 'the test network is inconsistent');
    assert.equal(cell('diagDesignQ'), 'Not available');
    assert.equal(cell('diagDesignDf'), '-');
    assert.equal(cell('diagDesignP'), 'Not available');
    const exported = JSON.parse(JSON.stringify(api.state.designByTreatment));
    assert.deepEqual([exported.available, exported.q, exported.df, exported.pValue], [false, null, null, null]);
    assert.match(exported.reason, /study offsets cancel/);
    assert.ok(!('isConsistent' in exported) && !('interpretation' in exported));
  });
}

const NOTE = 'id="diagDesignNote">Design Q and p are not available: the study offsets cancel this statistic';
for (const f of ['index.html', 'index.prod.html', 'nma-studio-standalone.html']) test(`${f} gives the reason beside the figure`, () => {
  const html = readFileSync(file(f), 'utf8');
  assert.ok(html.includes('id="diagDesignQ">Not available<'), 'Q cell');
  assert.ok(html.includes('id="diagDesignP">Not available<'), 'p cell');
  assert.ok(html.includes(NOTE), 'reason');
});
for (const f of ['app.min.js', 'nma-studio-standalone.html']) test(`${f} is built with the fix`, () => {
  const js = readFileSync(file(f), 'utf8');
  assert.ok(js.includes('the study offsets cancel this statistic'), 'reason');
  assert.ok(!js.includes('No significant inconsistency detected'), 'old verdict');
});
