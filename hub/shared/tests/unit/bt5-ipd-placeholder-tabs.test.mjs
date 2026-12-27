// IPD-Meta-Pro: the Covariates, Meta-Regression and Consistency tabs show the loaded data, not sample content.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
const call = (code, data) => { p.sandbox.__d = data; return JSON.parse(p.run(`JSON.stringify(${code})`)); };
import fs from 'node:fs';
const html = fs.readFileSync(process.env.IPD_TEST_PAGE, 'utf8').replace(/\r\n/g, '\n');
const panel = id => { const a = html.indexOf(`id="panel-${id}"`); return html.slice(a, html.indexOf('<div class="panel"', a + 10)); };

test('no verdict on consistency is written into the page', () => {
  assert.doesNotMatch(panel('consistency'), /No significant inconsistency/);
  assert.match(panel('consistency'), /Consistency is not assessed on this tab/);
});

test('no sample columns, and no adjustment controls that do nothing', () => {
  for (const id of ['covariates', 'metareg']) assert.doesNotMatch(panel(id), /data-var="(age|stage|year|quality)"/, id);
  assert.doesNotMatch(panel('covariates'), /Selected for Adjustment|name="interaction"/);
  assert.match(panel('covariates'), /not adjusted for covariates/);
});

test('moderators are the numeric columns whose trial averages differ', () => {
  const rows = [0, 1, 2].flatMap(s => Array.from({ length: 6 }, (_, i) => ({ patient_id: s * 10 + i, study: 'T' + s, treatment: i % 2, event: i % 3 ? 0 : 1, bmi: 24 + s + i, dose: 10, sex: i % 2 ? 'M' : 'F', '<b>x': i * s })));
  const box = { innerHTML: '', querySelector: () => null };
  const get = p.document.getElementById;
  const values = { varStudy: 'study', varTreatment: 'treatment', varEvent: 'event', varTime: '', outcomeType: 'binary' };
  p.document.getElementById = id => id === 'moderatorVars' ? box : id in values ? { value: values[id] } : get(id);
  try { call(`(APP.data = __d, updateModeratorChips(), 1)`, rows); } finally { p.document.getElementById = get; }
  assert.deepEqual([...box.innerHTML.matchAll(/data-var="([^"]*)"/g)].map(m => m[1]), ['bmi', '&lt;b&gt;x']);
});
