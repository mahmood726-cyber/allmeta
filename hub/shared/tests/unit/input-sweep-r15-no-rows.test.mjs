import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// A parse that yields no study rows (empty file, heading row only, blank paste) used to reach the page as an
// empty table; twelve pages then cleared the studies already loaded. The widget must say so and call nothing,
// unless the page declares handlesNoRows because it words its own refusal (limit-ma, cumulative-subgroup).
function widget(extra = {}) {
  const els = {}, el = k => (els[k] = els[k] || { l: {}, value: '', textContent: '', files: [], style: {},
    addEventListener(t, f) { this.l[t] = f; }, querySelector() { return el('x'); } });
  const target = { set innerHTML(v) {}, querySelector(sel) {
    return el(sel === 'input[type="file"]' ? 'file' : sel === 'textarea' ? 'ta' : sel === '[data-section="warnings"]' ? 'warn' : sel === '[data-action="parse-paste"]' ? 'parse' : sel); } };
  let content = '';
  function FileReader() { this.readAsArrayBuffer = () => { this.result = new TextEncoder().encode(content).buffer; this.onload(); }; this.readAsText = () => { this.result = content; this.onload(); }; }
  const document = { head: { appendChild() {} }, createElement: () => ({ style: {}, setAttribute() {} }), getElementById: () => null, querySelector: () => null };
  const ctx = { console, document, FileReader, TextDecoder, TextEncoder };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('../../csv-upload.js', import.meta.url), 'utf8'), ctx);
  const calls = [];
  ctx.alm.csvUpload({ target, columns: [{ name: 'yi', required: true, type: 'float' }, { name: 'sei', required: true, type: 'float' }], onParse: r => calls.push(r), ...extra });
  return { calls, warn: el('warn'),
    paste(t) { el('ta').value = t; el('parse').l.click(); },
    file(t) { content = t; el('file').files = [{}]; el('file').l.change(); } };
}
const kept = /studies already on the page were kept|data already on the page was left as it was/i;

for (const [name, run] of [['blank paste', w => w.paste('  \n')], ['heading-only paste', w => w.paste('yi,sei\n')], ['empty file', w => w.file('')], ['heading-only file', w => w.file('yi,sei\n')]]) {
  test(`${name}: page is not called and the message says the data was kept`, () => {
    const w = widget(); run(w);
    assert.equal(w.calls.length, 0);
    assert.match(w.warn.textContent, kept);
  });
  test(`${name}: a page with handlesNoRows still gets the call`, () => {
    const w = widget({ handlesNoRows: true }); run(w);
    assert.equal(w.calls.length, 1);
  });
}
test('rows present: unchanged', () => {
  const w = widget(); w.paste('yi,sei\n0.3,0.1\n');
  assert.equal(w.calls.length, 1); assert.equal(w.calls[0].rows.length, 1);
});
test('a refused file with data under its heading still reaches the page, which clears its old results itself', () => {
  for (const text of ['yi;sei\n0,3;0,1\n0,2;0,1\n', 'yi,sei\n0.3,0.1,9\n']) {
    const w = widget(); w.paste(text);
    assert.match(w.warn.textContent, /CSV rejected/);
    assert.equal(w.calls.length, 1); assert.equal(w.calls[0].rows.length, 0);
  }
});
