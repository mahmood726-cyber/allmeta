// IPD-Meta-Pro integrity gate: duplicates are repeated patient IDs within a trial, not patients with the same arm and outcome.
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

const rows = [0, 1].flatMap(s => Array.from({ length: 40 }, (_, i) => ({ patient_id: 'P' + i, study: 'T' + s, treatment: i % 2, event: i % 4 < 2 ? 1 : 0, age: 50 + i })));
const gate = data => {
  const els = { varStudy: { value: 'study' }, varTreatment: { value: 'treatment' }, varEvent: { value: 'event' }, varTime: { value: '' }, outcomeType: { value: 'binary' } };
  const get = p.document.getElementById;
  p.document.getElementById = id => els[id] ||= { value: '', textContent: '', innerHTML: '', style: {} };
  try {
    call(`(APP.data = __d, APP.config = { ...APP.config, studyVar: 'study', treatmentVar: 'treatment', eventVar: 'event', timeVar: '', outcomeType: 'binary' }, 1)`, data);
    try { p.run('window.runDataGuardian()'); } catch (e) { /* the page's plots need a real canvas */ }
    return { shown: els.duplicateCount?.textContent, warnings: call('APP.lastIntegrityReport.warnings.concat(APP.lastIntegrityReport.blockers)').join('\n') };
  } finally { p.document.getElementById = get; }
};

test('patients who share arm and outcome are not duplicates; IDs may restart in each trial', () => {
  const r = gate(rows);
  assert.equal(r.shown, '0');
  assert.doesNotMatch(r.warnings, /duplicate/i);
});

test('a patient entered twice is found', () => {
  const r = gate([...rows, rows[3], rows[50]]);
  assert.equal(r.shown, '4');
  assert.match(r.warnings, /Duplicate patient IDs: 4 rows/);
});

test('without an ID column nothing is claimed, and blank IDs are not duplicates', () => {
  assert.equal(gate(rows.map(({ patient_id, ...r }) => r)).shown, 'No ID column');
  assert.equal(gate(rows.map((r, i) => i < 10 ? { ...r, patient_id: '' } : r)).shown, '0');
});

test('a yes/no column called "case" is not a patient ID', () => {
  const r = gate(rows.map(x => ({ case: x.event, ...x })));
  assert.equal(r.shown, '0'); // patient_id is found behind it
  assert.doesNotMatch(r.warnings, /duplicate/i);
  assert.equal(gate(rows.map(({ patient_id, ...x }) => ({ ...x, case: x.event }))).shown, 'No ID column');
  assert.equal(gate(rows.map(({ patient_id, ...x }) => ({ ...x, case_no: patient_id }))).shown, '0');
});
