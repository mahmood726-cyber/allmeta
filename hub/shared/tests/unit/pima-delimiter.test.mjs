import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const P = require('../../../../shared/pima.js');
const K = require('../../../../prediction-interval-ma/page-kit.js');
const S = require('../../../../shared/proportion-beyond.js');
const html = readFileSync(new URL('../../../../prediction-interval-ma/index.html', import.meta.url), 'utf8');

// Run the real page controller, parser, engine and rendering, as in the other page tests.
function page(data) {
  const nodes = new Map();
  const get = id => {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', checked: false, innerHTML: '', listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; }
    });
    return nodes.get(id);
  };
  for (const [id, value] of Object.entries({ 'f-method': 'HTS', 'f-level': '0.95',
    'f-B': '200', 'f-seed': '3141592', 'f-sampling': 'table', 'f-tail': 'above' })) get(id).value = value;
  const window = { AlmPima: P, AlmPageKit: K, AlmProportionBeyond: S, alm: { analysisLifecycle: fn => fn } };
  const context = vm.createContext({ window, document: { getElementById: get, addEventListener() {} }, setTimeout: fn => fn() });
  for (const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script[1], context);
  assert.ok(window.__almPima, 'built-in example establishes a previous result');
  get('f-data').value = data;
  get('btn-run').listeners.click();
  return { window, get };
}

const cases = [
  ['CSV with unquoted semicolons in labels',
    'study,y,se\nSmith; 2020,0.1,0.1\nJones; 2021,0.2,0.2\nLee; 2022,0.3,0.15',
    ['Smith; 2020', 'Jones; 2021', 'Lee; 2022']],
  ['CSV with quoted labels, reordered aliases and variances',
    'variance,author,estimate\n0.01,"A; one, two",0.1\n0.04,"B; three, four",0.2\n0.0225,"C; five, six",0.3',
    ['A; one, two', 'B; three, four', 'C; five, six']],
  ['semicolon data with tabs in labels and decimal commas',
    'study;y;se\nA\tone;0,1;0,1\nB\ttwo;0,2;0,2\nC\tthree;0,3;0,15',
    ['A\tone', 'B\ttwo', 'C\tthree']],
  ['tab data with semicolons and commas in labels',
    'study\ty\tse\nA; one, two\t0,1\t0,1\nB; three, four\t0,2\t0,2\nC; five, six\t0,3\t0,15',
    ['A; one, two', 'B; three, four', 'C; five, six']]
];

for (const [name, data, labels] of cases) test(name, () => {
  const { window, get } = page(data);
  const state = window.__almPima;
  assert.ok(state, get('input-issues').innerHTML);
  assert.deepEqual(Array.from(state.studies, s => s.label), labels);
  assert.deepEqual(Array.from(state.studies, s => s.y), [0.1, 0.2, 0.3]);
  assert.deepEqual(Array.from(state.studies, s => s.se), [0.1, 0.2, 0.15]);
  const expected = P.pima([0.1, 0.2, 0.3], [0.1, 0.2, 0.15], { method: 'HTS' });
  for (const field of ['muhat', 'lpi', 'upi']) assert.equal(state.results.HTS[field], expected[field]);
  for (const label of labels) assert.ok(get('studies').innerHTML.includes(K.esc(label)));
  assert.match(get('plot').innerHTML, /<svg/);
});

test('inconsistent CSV row width is reported without reinterpreting label punctuation', () => {
  const { window, get } = page('study,y,se\nA; one,0.1,0.1\nB; two,0.2\nC; three,0.3,0.15');
  assert.equal(window.__almPima, null);
  assert.match(get('input-issues').innerHTML, /line 3: 2 fields, expected 3/);
  assert.doesNotMatch(get('plot').innerHTML, /<svg/);
  assert.equal(get('btn-csv').disabled, true);
});
