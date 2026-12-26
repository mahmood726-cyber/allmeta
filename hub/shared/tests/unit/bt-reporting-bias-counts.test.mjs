// Reporting-bias page: impossible (negative) study counts are refused, and a "low risk" suggestion says
// when it rests on few or "No information" answers. The real page script is run in node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

function page() {
  return loadPage('reporting-bias/index.html', { shared: ['shared/ma-core.js', 'shared/egger.js'], doc: { getElementsByName: () => [] } });
}
const set = (p, ident, incl, miss) => {
  p.el('n-ident').value = String(ident); p.el('n-incl').value = String(incl); p.el('n-miss').value = String(miss);
  p.fire('n-ident', 'input');
};

test('a negative count gives no linkage rate', () => {
  for (const c of [[0, 14, -10], [-1, 14, 5], [22, -3, 5]]) {
    const p = page();
    set(p, ...c);
    const out = text(p.el('denom-out').innerHTML);
    assert.match(out, /must not be negative/);
    assert.doesNotMatch(out, /%/);
    assert.equal(p.ctx.__denom, null);
  }
});

test('valid counts are computed as before', () => {
  const p = page();
  set(p, 22, 14, 5);
  assert.match(text(p.el('denom-out').innerHTML), /63\.6% linkage rate \(included ÷ denominator 22\)/);
});

function answer(values) {
  // the radios are found by name: give the page one stub radio per question before it binds
  const els = {};
  const p = loadPageWithRadios(els);
  // clear the example outcomes and effects so that only the answers drive the suggestion
  for (const id of ['o-proto', 'o-pub', 'eff']) { p.el(id).value = ''; p.fire(id, 'input'); }
  p.el('n-miss').value = '0'; p.el('n-ident').value = '14'; p.el('n-incl').value = '14'; p.fire('n-ident', 'input');
  for (const [k, v] of Object.entries(values)) { els[k].value = v; els[k].__on(); }
  return p.el('overall-sug').textContent;
}
function loadPageWithRadios(els) {
  // the page finds its radios by name: one stub radio per question
  const radio = name => {
    let fn;
    els[name] = { value: '', addEventListener: (t, f) => { fn = f; }, __on: () => fn() };
    return [els[name]];
  };
  return loadPage('reporting-bias/index.html', { shared: ['shared/ma-core.js', 'shared/egger.js'], doc: { getElementsByName: radio } });
}
const KEYS = ['w1', 'w2', 'w3', 'w4', 'a1', 'a2', 'a3', 'a4'];

test('one "No information" answer: low is still suggested, and said to rest on 1 of 8', () => {
  const s = answer({ w1: 'ni' });
  assert.match(s, /Low risk of bias/);
  assert.match(s, /only 1 of 8 questions answered, 1 of them No information/);
});

test('all eight "No information"', () => {
  assert.match(answer(Object.fromEntries(KEYS.map(k => [k, 'ni']))), /8 of 8 answers are No information/);
});

test('all eight answered "no": no caveat', () => {
  assert.equal(answer(Object.fromEntries(KEYS.map(k => [k, 'no']))), 'suggested: Low risk of bias');
});
