import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const KEY = 'ma-comparisons-v1';
const study = (id, treatments) => ({ id, arms: treatments.map(treatment => ({ treatment, events: 1, n: 10 })) });
const NET = [study('S1', ['A', 'B']), study('S2', ['B', 'C'])];
function page(studies = NET) {
  return loadPage('cinema/index.html', {
    shared: ['shared/ma-comparisons-v1.js', 'shared/nma-multiarm-v1.js', 'nma/displays-panel.js', 'cinema/cinema-data.js'],
    pick: s => /DEFAULT_ROWS/.test(s),
    storage: studies === null ? {} : { [KEY]: JSON.stringify({ _schema: KEY, effectMeasure: 'OR', studies }) },
    globals: { MutationObserver: class { observe() {} disconnect() {} } },
  });
}
const run = (p, js) => vm.runInContext(js, p.ctx);
const json = (p, js = 'ROWS') => JSON.parse(run(p, `JSON.stringify(${js})`));

test('the page explains explicit import and wires the shared reader and notification', () => {
  const p = page();
  assert.match(p.html, /does not receive the network from the other pages automatically/);
  for (const src of ['ma-comparisons-v1.js', 'toast.js']) assert.ok(p.html.includes(`src="../shared/${src}"`));
  assert.match(p.html, /id="btn-bus-load"/);
  assert.match(p.html, /id="bus-status"[^>]*role="status"/);
});

test('replaces untouched demos with every pair, all six domains unresolved and no estimates', () => {
  const p = page(); p.fire('btn-bus-load');
  assert.deepEqual(json(p, 'ROWS.map(r => r.comparison)'), ['A vs B', 'A vs C', 'B vs C']);
  for (const r of json(p)) {
    for (const d of ['within', 'reporting', 'indirect', 'imprecision', 'hetero', 'incoherence']) assert.equal(r[d], 'unclear');
    assert.equal(r.estimate, undefined);
  }
  assert.deepEqual(json(p, 'ROWS.map(r => suggestedRating(r).label)'), Array(3).fill('Not fully assessed'));
  assert.match(p.el('bus-status').textContent, /3 comparisons.*2 studies and 3 treatments.*2 with direct evidence, 1 indirect only/);
  assert.match(p.el('bus-status').textContent, /ratings are not in the shared list/);
  const before = json(p); p.fire('btn-bus-load');
  assert.deepEqual(json(p), before);
  assert.match(p.el('bus-status').textContent, /0 added, 3 kept/);
});

test('keeps reversed reviewer rows, reasons, final overrides and edited demos', () => {
  const p = page();
  run(p, `ROWS[0].within = 'major';
    ROWS.push({ ...newRow('C vs B'), within: 'some', rationale: {within: 'reviewed'}, override: 'low', overrideReason: 'related concerns' });`);
  const kept = json(p, '[ROWS[0], ROWS[4]]');
  p.fire('btn-bus-load');
  assert.deepEqual(json(p, 'ROWS.slice(0,2)'), kept);
  assert.deepEqual(json(p, 'ROWS.map(r => r.comparison)'), ['A vs B', 'C vs B', 'A vs C']);
  assert.match(p.el('bus-status').textContent, /1 added, 2 kept/);
});

test('retains current data-derived assessments and network inputs exactly', () => {
  const p = page();
  const result = run(p, `assessFromData('S1,A,B,0.5,0.1\\nS2,A,B,0.4,0.1\\nS3,A,B,0.6,0.1', {model: 'common', delta: 0.2})`);
  assert.equal(result.ok, true);
  run(p, `ROWS[0].reporting = 'suspected'; ROWS[0].rationale = {reporting: 'registered trial missing'};`);
  p.el('net-data').value = 'reviewer input';
  const before = json(p, '{row: ROWS[0], network: NETWORK}');
  p.fire('btn-bus-load');
  assert.deepEqual(json(p, '{row: ROWS[0], network: NETWORK}'), before);
  assert.equal(p.el('net-data').value, 'reviewer input');
  assert.match(p.el('bus-status').textContent, /previously assessed estimates/);
});

test('case-sensitive names remain distinct and repeated multi-arm pairs count once', () => {
  const p = page([study('S1', ['A', 'a', 'B', 'A']), study('S2', ['A', 'B'])]);
  run(p, `ROWS = [newRow('B vs A')];`);
  p.fire('btn-bus-load');
  assert.deepEqual(json(p, 'ROWS.map(r => r.comparison)'), ['B vs A', 'A vs a', 'B vs a']);
  assert.match(p.el('bus-status').textContent, /3 with direct evidence, 0 indirect only.*2 added, 1 kept/);
});

test('disconnected pairs are not described as indirect evidence', () => {
  const p = page([...NET, study('S3', ['D', 'E'])]); p.fire('btn-bus-load');
  assert.equal(json(p).length, 10);
  assert.match(p.el('bus-status').textContent, /3 with direct evidence, 1 indirect only, 6 without connecting evidence/);
});

for (const [name, studies, message] of [
  ['empty', null, /Shared network bus is empty/],
  ['single treatment', [study('S1', ['A', ' A '])], /fewer than 2 distinct treatments/],
  ['ambiguous', [study('S1', ['A vs B', 'C'])], /A vs B/],
  ['blank', [study('S1', [' ', 'B'])], /blank/],
  ['malformed', [null], /each study needs/],
  ['missing arms', [{ id: 'S1' }], /each study needs/],
]) test(`${name} bus is refused with a status and toast, leaving all rows intact`, () => {
  const p = page(studies), notices = [];
  p.ctx.Toast = { show: m => notices.push(m) };
  const before = json(p); p.fire('btn-bus-load');
  assert.match(p.el('bus-status').textContent, message);
  assert.equal(notices.at(-1), p.el('bus-status').textContent);
  assert.deepEqual(json(p), before);
});
