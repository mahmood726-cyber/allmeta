// nma-dose-response-app: three controls gave the same answer whatever the data were, and eight did nothing when clicked.
// Runs the page's own app.js in the app's Node test harness.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const file = rel => fileURLToPath(new URL(`../../../../nma-dose-response-app/${rel}`, import.meta.url));
const { load } = createRequire(import.meta.url)(file('tests/limitations-helper.cjs'));
const page = await load(readFileSync(file('app.js'), 'utf8').replace(/\r\n/g, '\n'));
const api = page.ctx.__p61;
const el = id => page.document.getElementById(id);
const ONE_ROW = 'study,treatment,dose,effect,se\n' + [-0.31, -0.55, -0.22, -0.71, -0.05, -0.95].map((y, i) => `S${i},DrugA,${10 + 5 * i},${y},0.15`).join('\n');

// R: power.t.test(delta = 0.3, sd = 1, power = 0.8)$n = 175.4; the page said 16 per arm for every dataset
test('Sample Size gives no number: the data carry no standard deviation', () => {
  el('expectedEffect').value = '0.3';
  el('targetPower').value = '0.8';
  el('calcSampleSize').click();
  assert.doesNotMatch(el('powerResult').textContent, /per arm \(/);
  assert.match(el('powerResult').textContent, /^Not available/);
  assert.equal(el('calcSampleSize').disabled, true);
});

test('CINeMA: no rating is written from values that were never computed', () => {
  let written = 0;
  page.ctx.Blob = function () { written += 1; };
  page.ctx.alert = () => {};
  api.state.rawData = api.parseCSV('study,treatment,dose,effect,se\nA,P,0,0,0.1\nA,D,5,1,0.1\nA,D,10,2,0.1\nB,P,0,0,0.1\nB,D,5,-3,0.1\nB,D,10,-6,0.1');
  api.updateAnalysis();
  assert.ok(api.state.lastStats.length > 0);
  el('runCINeMA').click();
  assert.equal(written, 0);
  assert.equal(el('runCINeMA').disabled, true);
});

test('VIF: one covariate has no variance inflation factor', () => {
  api.state.rawData = api.parseCSV(ONE_ROW);
  el('mrDiagResult').textContent = '';
  el('runVIF').click();
  assert.match(el('mrDiagResult').textContent, /^Not available/);
});

// wired by the page after the harness stops (checked in Chromium: each one answers)
const WIRED_LATER = ['runAnalysis', 'calcNNT', 'calcNNTFromPooled', 'runBucher', 'runPermutationTest', 'exportGRADE', 'exportGRADEProfile', 'exportLatexTable', 'exportLatexForest', 'webrRunBtn'];
test('every button that can be clicked answers a click', () => {
  const html = readFileSync(file('index.html'), 'utf8');
  const dead = [...html.matchAll(/<button\b([^>]*)>/g)].map(m => m[1]).filter(a => !/\bonclick=|\bdisabled\b/.test(a))
    .map(a => (a.match(/\bid="([^"]+)"/) || [])[1]).filter(Boolean)
    .filter(id => !WIRED_LATER.includes(id) && !el(id).disabled && !(el(id)._listeners.click || el(id).onclick));
  assert.deepEqual(dead, []);
});
