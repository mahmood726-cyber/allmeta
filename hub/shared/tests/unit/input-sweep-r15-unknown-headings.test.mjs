import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

// Headings that name none of the page's number columns ('foo,bar' over numbers) used to reach the page as rows it cannot read,
// replacing the loaded studies. The widget must keep the old data and name the headings it found and the ones it expected.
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
  ctx.alm.csvUpload({ target, columns: [{ name: 'study', type: 'string' }, { name: 'yi', required: true, type: 'float' }, { name: 'sei', required: true, type: 'float' }],
    onParse: r => calls.push(r), ...extra });
  return { calls, warn: el('warn'), paste(t) { el('ta').value = t; el('parse').l.click(); }, file(t) { content = t; el('file').files = [{}]; el('file').l.change(); } };
}
const bad = 'foo,bar\n1,2\n3,4\n5,6\n';

for (const [name, run] of [['paste', w => w.paste(bad)], ['file', w => w.file(bad)]]) {
  test(`${name} with unknown headings: page not called, headings and expected names in the message`, () => {
    const w = widget(); run(w);
    assert.equal(w.calls.length, 0);
    assert.match(w.warn.textContent, /"foo", "bar"/);
    assert.match(w.warn.textContent, /"yi", "sei"/);
    assert.match(w.warn.textContent, /kept/);
  });
  test(`${name} with unknown headings: a page with handlesNoRows still gets the call`, () => {
    const w = widget({ handlesNoRows: true }); run(w);
    assert.equal(w.calls.length, 1);
  });
}
test('known headings load as before', () => {
  const w = widget(); w.paste('study,yi,sei\nA,0.3,0.1\n');
  assert.equal(w.calls.length, 1); assert.equal(w.calls[0].rows.length, 1);
});
test('a synonym for a required column still loads (mapped, with its warning)', () => {
  const w = widget(); w.paste('study,yi,se\nA,0.3,0.1\n');
  assert.equal(w.calls.length, 1);
});
test('a known study heading with unknown number headings: the message asks only for the number columns', () => {
  const w = widget(); w.paste('study,foo,bar\nA,1,2\n');
  assert.equal(w.calls.length, 0);
  assert.match(w.warn.textContent, /names a number column this page needs: "yi", "sei"\./);
});
