'use strict';
// A p-value reported as a bound ("p < .001") is not an exact p-value: p-curve needs exact ones.
// The page keeps its reading (the number after the sign is used, as before) but must say so, naming each one.
//   node --test p-curve/tests/p-bounds.test.cjs
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');

function page() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const els = {};
  const makeEl = id => { const l = {}; return { id, value: '', innerHTML: '', textContent: '', style: {}, children: [],
    addEventListener(t, f) { (l[t] = l[t] || []).push(f); }, click() { (l.click || []).forEach(f => f({ type: 'click' })); },
    setAttribute() {}, getAttribute() { return null; }, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } }; };
  const document = { readyState: 'complete', getElementById: id => els[id] || (els[id] = makeEl(id)),
    querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {},
    createElement: () => makeEl(''), body: makeEl('body'), head: makeEl('head') };
  const ctx = vm.createContext({ document, console, Math, JSON, Number, String, Array, Object, isFinite, parseFloat, parseInt });
  vm.runInContext('var window = this;', ctx);
  document.getElementById('test').value = 'z'; document.getElementById('df').value = '100';
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
  return text => { els.src.value = text; els['btn-run'].click(); return { r: ctx._almLastPcurve(), note: els['input-note'].innerHTML }; };
}
const run = page();

for (const [text, used, named] of [
  ['p < .001\np = .02\np = .03\np = .04', [0.001, 0.02, 0.03, 0.04], ['&lt; .001']],
  ['0.01\n0.02\n< 0.001\n<= 0.004\n0.03', [0.01, 0.02, 0.001, 0.004, 0.03], ['&lt; 0.001', '&lt;= 0.004']],
  ['0.01 0.02 \u2264 .005 0.03', [0.01, 0.02, 0.005, 0.03], ['\u2264 .005']],
  // a lower bound is no more exact than an upper one: "p > .01" was used as .01 with nothing said
  ['0.02 0.03 p > .01 p >= .004', [0.02, 0.03, 0.01, 0.004], ['&gt; .01', '&gt;= .004']],
]) test(`a bound is used as before and named: ${JSON.stringify(text)}`, () => {
  const { r, note } = run(text);
  assert.ok(r, note);
  assert.deepStrictEqual(Array.from(r.p_values_used || ["(missing)"]), used);
  assert.match(note, /not (an )?exact p-values?/);
  for (const n of named) assert.ok(note.includes('<code>' + n + '</code>'), note);
  assert.deepStrictEqual(Array.from(r.p_bounds || ["(missing)"]), named.map(n => n.replace('&lt;', '<').replace('&gt;', '>')));
});

test('exact p-values, and "p = .02", get no such warning', () => {
  for (const text of ['0.001 0.02 0.03 0.04', 'p = .001\np = .02\np = .03']) {
    const { r, note } = run(text);
    assert.ok(r);
    assert.doesNotMatch(note, /not (an )?exact p-values?/);
    assert.deepStrictEqual(Array.from(r.p_bounds || ["(missing)"]), []);
  }
});

test('"p > .05" is not a significant p-value and is not counted as a bound used', () => {
  const { r, note } = run('0.01 0.02 0.03 p > .05');
  assert.deepStrictEqual(Array.from(r.p_values_used || ["(missing)"]), [0.01, 0.02, 0.03]);
  assert.doesNotMatch(note, /not (an )?exact p-values?/);
});
