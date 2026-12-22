import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('multilevel-ma/index.html');
const parser = html.slice(html.indexOf('    var STRICT_NUM'), html.indexOf('    function fmt('));
// Synthetic input from the review, used only to exercise input validation.
const valid = 'A, 0.5, 0.2\nA, 0.7, 0.2\nB, 0.1, 0.3\nB, 0.4, 0.3\nC, 0.9, 0.25\nC, 0.2, 0.25';

function harness() {
  const elements = new Map();
  class Element {
    constructor(tag) {
      this.tag = tag; this.dataset = {}; this.children = []; this.listeners = {};
      this.value = ''; this.textContent = ''; this.disabled = false; this.hidden = false;
    }
    setAttribute(key, value) {
      if (key === 'id') elements.set(value, this);
      if (key === 'value') this.value = value;
      if (key === 'disabled' || key === 'hidden') this[key] = true;
    }
    append(...children) {
      this.children.push(...children);
      if (this.tag === 'select' && !this.value) this.value = children[0].value;
    }
    replaceChildren() { this.children = []; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    click() { if (!this.disabled) this.listeners.click(); }
  }
  const get = id => elements.get(id);
  elements.set('src', new Element('textarea'));
  elements.set('alm-mldiag', new Element('section'));
  const context = vm.createContext({
    document: { readyState: 'complete', getElementById: get, createElement: tag => new Element(tag) },
    setTimeout: fn => fn(), setInterval() {},
  });
  context.window = context;
  vm.runInContext(parser + '\nwindow.__almMlmaParse = parse;', context);
  vm.runInContext(read('multilevel-ma/che-engine.js'), context);
  vm.runInContext(read('multilevel-ma/diag-panel.js'), context);
  return { get, panel: context.AlmCHE.diagPanel };
}

for (const [field, token] of [[2, '0.2junk'], [1, '0.7junk'], [1, '0.7e'], [2, '0.2e+'], [1, '0x10'], [2, '0.2 5']]) {
  test(`influence panel drops malformed ${field === 1 ? 'effect' : 'SE'} token ${token} with a named note, never fitting it`, () => {
    const { get, panel } = harness();
    get('src').value = valid;
    get('mldiag-run').click();
    assert.equal(panel.last().fit.k, 6);
    assert.equal(get('mldiag-body').children.length, 3);
    assert.equal(get('mldiag-csv').disabled, false);
    assert.ok(get('mldiag-rcode').textContent);

    const lines = valid.split('\n'), parts = lines[1].split(',');
    parts[field] = token; lines[1] = parts.join(',');
    // Programmatic changes need not emit an input event before Calculate.
    get('src').value = lines.join('\n');
    get('mldiag-run').click();
    // The page parser (#763) refuses a token that is not wholly a number, so main drops this row and says so;
    // the panel does the same and names the row, and never fits the malformed value itself.
    assert.match(get('mldiag-status').textContent, /^Calculated: 3 studies left out in turn .*k = 5 effect sizes/);
    assert.match(get('mldiag-warn').textContent, /^Row 2 is not read by the main analysis and is not used here either\./);
    assert.equal(panel.last().fit.k, 5);
  });
}

test('influence panel accepts complete signed decimal and exponent tokens', () => {
  const { get, panel } = harness();
  get('src').value = valid.replace('0.7, 0.2', ' +.7e+0 , 2.E-1 ');
  get('mldiag-run').click();
  assert.match(get('mldiag-status').textContent, /^Calculated:/);
  assert.equal(panel.last().fit.k, 6);
  assert.equal(get('mldiag-body').children.length, 3);
  assert.equal(get('mldiag-csv').disabled, false);
});
