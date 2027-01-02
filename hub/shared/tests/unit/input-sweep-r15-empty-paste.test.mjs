import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// Clicking "Parse pasted text" while the paste box is empty used to hand the page an empty table:
// the study rows the user had already loaded were wiped and no message said why.
function widget() {
  const listeners = {}, el = name => (listeners[name] = listeners[name] || { l: {}, value: '', textContent: '', style: {},
    addEventListener(t, f) { this.l[t] = f; }, querySelector() { return el('x' + Math.random()); } });
  const target = {
    set innerHTML(v) {},
    querySelector(sel) {
      if (sel === 'input[type="file"]') return el('file');
      if (sel === 'textarea') return el('ta');
      if (sel === '[data-section="warnings"]') return el('warn');
      if (sel === '[data-action="parse-paste"]') return el('parse');
      return el(sel);
    },
  };
  const document = { head: { appendChild() {} }, createElement: () => ({ style: {}, setAttribute() {} }), getElementById: () => null, querySelector: () => null };
  const ctx = { console, document, FileReader: function () {}, TextDecoder };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../../csv-upload.js', import.meta.url), 'utf8'), ctx);
  const calls = [];
  ctx.alm.csvUpload({ target, columns: [{ name: 'yi', required: true, type: 'float' }], onParse: r => calls.push(r) });
  return { calls, ta: el('ta'), parse: el('parse'), warn: el('warn') };
}

test('an empty paste box does not replace the loaded data, and says so', () => {
  const w = widget();
  w.ta.value = '   \n ';
  w.parse.l.click();
  assert.equal(w.calls.length, 0, 'the page must not be handed an empty table');
  assert.match(w.warn.textContent, /empty/i);
  assert.match(w.warn.textContent, /left (as it was|unchanged|alone)/i);
});

test('a non-empty paste still parses', () => {
  const w = widget();
  w.ta.value = 'yi\n0.3\n0.2';
  w.parse.l.click();
  assert.equal(w.calls.length, 1);
  assert.equal(w.calls[0].rows.length, 2);
});
