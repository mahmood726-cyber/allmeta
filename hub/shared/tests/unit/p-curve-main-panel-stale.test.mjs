// p-curve page, main panel (p-curve tests and p-uniform): results must not stay on screen beside changed inputs.
//
// Class: state (results that persist after inputs change). Found while checking the page against fault classes seen
// in publication-bias R packages. The three other panels of the page (p-uniform*, hybrid, snapshot) clear their
// results as soon as one of their inputs changes; the main panel kept the old tables, the old plot and the old
// export object while the p-value box, the test family or the common df had been edited, with nothing to say so.
//
// The page's inline scripts run verbatim on a small DOM stub (as p-curve/tests/engine_parity.test.cjs does).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const html = readFileSync(join(root, 'p-curve', 'index.html'), 'utf8');

function loadPage() {
  const els = {};
  const makeEl = (id) => {
    const L = {};
    return { id, value: '', innerHTML: '', textContent: '', style: {}, children: [], dataset: {},
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener(t, f) { (L[t] = L[t] || []).push(f); },
      fire(t) { (L[t] || []).forEach((f) => f({ type: t, target: this })); },
      click() { this.fire('click'); },
      setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, appendChild() {}, append() {}, replaceChildren() {},
      querySelector() { return null; }, querySelectorAll() { return []; } };
  };
  const document = { readyState: 'complete', getElementById(id) { return els[id] || (els[id] = makeEl(id)); },
    querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, createElement: () => makeEl(''), body: makeEl('body'), head: makeEl('head') };
  const ctx = vm.createContext({ document, console, Math, JSON, Number, String, Array, Object, isFinite, parseFloat, parseInt });
  vm.runInContext('var window = this;', ctx);
  document.getElementById('test').value = 'z'; document.getElementById('df').value = '100';
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
  const $ = (id) => document.getElementById(id);
  return { $, last: () => ctx._almLastPcurve(),
    analyse(text, family = 'z', df = 100) { $('src').value = text; $('test').value = family; $('df').value = String(df); $('btn-run').click(); return ctx._almLastPcurve(); },
    type(id, value, event = 'input') { $(id).value = value; $(id).fire(event); } };
}
const FIVE = '0.001 0.01 0.02 0.03 0.04';

test('editing the p-value box after an analysis removes the old results and says why', () => {
  const p = loadPage();
  const r = p.analyse(FIVE);
  assert.equal(r.k, 5); assert.match(p.$('tests-body').innerHTML, /Right-skew/); assert.match(p.$('pu-body').innerHTML, /p-uniform effect estimate/);
  p.type('src', '0.2 0.3 0.4');
  assert.equal(p.last(), null, 'the export object still describes the earlier p-values');
  assert.doesNotMatch(p.$('tests-body').innerHTML, /Right-skew/, 'the earlier p-curve tests are still shown');
  assert.doesNotMatch(p.$('pu-body').innerHTML, /p-uniform effect estimate/, 'the earlier p-uniform estimate is still shown');
  assert.match(p.$('tests-body').innerHTML, /Inputs changed/); assert.match(p.$('pu-body').innerHTML, /Inputs changed/);
  assert.equal(p.$('plot').innerHTML, '', 'the earlier plot is still shown');
  assert.doesNotMatch(p.$('input-note').innerHTML, /5 p-values/, 'the count of the earlier analysis is still shown');
});

test('changing the test family, or the common df of the t family, does the same', () => {
  let p = loadPage(); p.analyse(FIVE);
  p.type('test', 't', 'change');
  assert.equal(p.last(), null); assert.match(p.$('tests-body').innerHTML, /Inputs changed/);
  p = loadPage(); p.analyse(FIVE, 't', 30);
  p.type('df', '12');
  assert.equal(p.last(), null); assert.match(p.$('tests-body').innerHTML, /Inputs changed/);
});

test('an input event that leaves the analysed inputs as they were keeps the results', () => {
  const p = loadPage(); const r = p.analyse(FIVE);
  p.type('src', FIVE);
  assert.equal(p.last(), r);
  // the common df is not used by the z family: editing it changes nothing that is shown
  p.type('df', '12');
  assert.equal(p.last(), r); assert.match(p.$('tests-body').innerHTML, /Right-skew/);
});

test('a refusal is cleared too when its input changes, and Analyze brings results back', () => {
  const p = loadPage();
  assert.equal(p.analyse('0.2 0.3'), null); assert.match(p.$('tests-body').innerHTML, /Need at least 3/);
  p.type('src', FIVE);
  assert.doesNotMatch(p.$('tests-body').innerHTML, /Need at least 3/, 'the refusal of the earlier input is still shown');
  p.$('btn-run').click();
  assert.equal(p.last().k, 5); assert.match(p.$('tests-body').innerHTML, /Right-skew/);
});
