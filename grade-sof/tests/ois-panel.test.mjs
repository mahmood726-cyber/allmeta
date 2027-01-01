// Run the actual panel controller with a small DOM adapter when browsers are unavailable.
// This checks input, copy and rendering behavior, not browser layout or accessibility.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const G = createRequire(import.meta.url)('../grade-ois.js');
const source = readFileSync(new URL('../ois-panel.js', import.meta.url), 'utf8');

function panel(outcomes = []) {
  const elements = new Map();
  class Element {
    constructor(id, value = '') {
      this.id = id; this.value = value; this.style = {}; this.hidden = false;
      this.handlers = {}; this.innerHTML = ''; this.textContent = ''; this.length = 1;
    }
    addEventListener(name, fn) { this.handlers[name] = fn; }
    add() { this.length++; }
    querySelector() { return elements.get('pre'); }
    dispatch(name) { this.handlers[name]?.call(this, {target: this}); }
  }
  const host = new Element('ois-panel');
  const wrap = new Element('outcomes-wrap');
  elements.set(host.id, host); elements.set(wrap.id, wrap);
  let markup = '';
  Object.defineProperty(host, 'innerHTML', {
    get: () => markup,
    set(html) {
      markup = html;
      for (const tag of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
        elements.set(tag[1], new Element(tag[1], tag[0].match(/\bvalue="([^"]*)"/)?.[1] || ''));
      }
      elements.get('ois-type').value = 'RR';
      elements.set('pre', new Element('pre'));
    }
  });
  const rows = outcomes.map(fields => ({querySelector(selector) {
    return {value: fields[selector.match(/data-field="([^"]+)"/)[1]] || ''};
  }}));
  vm.runInNewContext(source, {
    document: { getElementById: id => elements.get(id), querySelectorAll: () => rows },
    window: { GradeOIS: G },
    Option: function (text, value) { this.text = text; this.value = value; },
    MutationObserver: class { observe() {} }
  });
  return {
    get: id => elements.get(id),
    fill(values) {
      for (const [id, value] of Object.entries(values)) {
        const target = elements.get('ois-' + id); target.value = String(value);
        host.handlers.input({target});
      }
    },
    copy(index) { const select = elements.get('ois-row'); select.value = String(index); select.dispatch('change'); },
    output: () => elements.get('ois-out').innerHTML
  };
}

test('draft RR example shows R-checked OIS and silent shortcut without modifying outcomes', () => {
  const outcomes = [{outcome: 'Constructed outcome', certainty: 'high', participants: '700', effectType: 'RR', ciLo: '.4', ciHi: '.95'}];
  const before = JSON.stringify(outcomes);
  const p = panel(outcomes);
  p.copy(0); p.fill({p0: 20});
  assert.match(p.output(), /1,812/);
  assert.match(p.output(), /318/);
  assert.match(p.output(), /39% of the OIS/);
  assert.match(p.output(), /shortcut does not fire/);
  assert.match(p.output(), /Prompt for your judgement/);
  assert.equal(JSON.stringify(outcomes), before);
  assert.match(p.get('pre').textContent, /power\.prop\.test/);
  assert.equal(p.get('ois-r').hidden, false);
});

test('wide CI with OIS met reports uncertainty about its cause', () => {
  const p = panel(); p.fill({p0: 20, n: 4000, lo: .4, hi: 1.4});
  assert.match(p.output(), /shortcut fires/);
  assert.match(p.output(), /does not establish adequate precision/);
});

test('continuous example hides binary fields and shows R-checked normal OIS', () => {
  const p = panel(); p.fill({type: 'SMD', n: 300});
  assert.equal(p.get('ois-p0-wrap').style.display, 'none');
  assert.equal(p.get('ois-d-wrap').style.display, '');
  assert.match(p.output(), /786/);
  assert.match(p.output(), /38% of the OIS/);
  assert.equal(p.get('ois-r').hidden, true);
  p.fill({d: 0});
  assert.match(p.output(), /Cannot calculate/);
  assert.doesNotMatch(p.output(), /% of the OIS/);
});

test('invalid or cleared inputs remove results and hide the previous R script', () => {
  const p = panel(); p.fill({type: 'OR', p0: 20, n: 700, lo: .4, hi: .95});
  assert.match(p.output(), /2.5 shortcut does not fire/);
  p.fill({lo: .95, hi: .4});
  assert.match(p.output(), /lower limit below the upper/);
  assert.doesNotMatch(p.output(), /% of the OIS/);
  assert.equal(p.get('ois-r').hidden, true);
  p.fill({lo: ''});
  assert.match(p.output(), /Fill in the fields/);
});

test('outcome copy accepts grouped counts but never truncates malformed values', () => {
  const p = panel([
    {effectType: 'RR', participants: '12,400', ciLo: '.4', ciHi: '.95'},
    {effectType: 'OR', participants: '700 people', ciLo: '0,4', ciHi: '.95x'},
    {effectType: 'MD', participants: '200', ciLo: '1', ciHi: '2'}
  ]);
  p.copy(0);
  assert.equal(p.get('ois-n').value, '12400');
  assert.equal(p.get('ois-lo').value, '.4');
  p.copy(1);
  for (const id of ['ois-n', 'ois-lo', 'ois-hi']) assert.equal(p.get(id).value, '');
  p.copy(2);
  assert.match(p.output(), /nothing was copied/);
});
