import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function onImportJson(file) {');
const end = html.indexOf('    function onReset()', start);
const saved = { _schema: 'cumulative-subgroup-v1', data: 'C, 4, 0.1\nD, 5, 0.2', view: 'cumulative', title: 'Imported' };

function harness() {
  const previous = { data: 'A, 0.1, 0.2, G1\nB, 0.3, 0.1, G2', view: 'subgroup', title: 'Existing' };
  const h = { state: previous, snapshots: 0, renders: 0, warnings: [] };
  const ctx = vm.createContext({
    FileReader: class { readAsText(file) { this.result = file.text; this.onload(); } },
    Toast: { show: (message, level) => h.warnings.push({ message, level }) },
    window: { alm: { resetUndo: { snapshot: () => h.snapshots++ } } },
    writeState: state => { h.state = JSON.parse(JSON.stringify(state)); },
    render: () => h.renders++,
  });
  vm.runInContext(html.slice(start, end), ctx);
  h.import = state => ctx.onImportJson({ name: 'state.json', text: JSON.stringify(state) });
  return h;
}

for (const [name, state] of [
  ['foreign schema and unsupported view', { ...saved, _schema: 'other-app-v1', view: 'forest', title: 'Foreign' }],
  ['foreign schema with a supported view', { ...saved, _schema: 'other-app-v1' }],
  ['unsupported view with the correct schema', { ...saved, view: 'forest' }],
  ['missing schema', { ...saved, _schema: undefined }],
  ['missing view', { ...saved, view: undefined }],
]) {
  test(`import refuses ${name} before changing state or undo history`, () => {
    const h = harness(), previous = h.state;
    h.import(state);
    assert.deepEqual(h.state, previous);
    assert.equal(h.snapshots, 0);
    assert.equal(h.renders, 0);
    assert.equal(h.warnings.length, 1);
    assert.match(h.warnings[0].message, /not a saved state.*nothing was imported/);
    assert.equal(h.warnings[0].level, 'warn');
  });
}

for (const view of ['cumulative', 'subgroup']) {
  test(`a saved ${view} state still imports`, () => {
    const h = harness();
    h.import({ ...saved, view });
    assert.deepEqual(h.state, { data: saved.data, view, title: saved.title });
    assert.equal(h.snapshots, 1);
    assert.equal(h.renders, 1);
    assert.equal(h.warnings.length, 0);
  });
}
