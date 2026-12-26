// Design page: export then import keeps newline-separated synonyms, and a file that is not a protocol
// changes nothing. The real page script is run in node (helpers/page-vm.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/page-vm.mjs';

function page() {
  const toasts = [];
  const p = loadPage('design/index.html', { globals: {
    Toast: { show: m => toasts.push(m) },
    FileReader: function () { this.readAsText = f => { this.result = f.text; this.onload(); }; },
  } });
  p.load = text => { p.el('file-import').files = [{ text }]; p.fire('file-import', 'change'); };
  p.toasts = toasts;
  return p;
}

test('export then import keeps each synonym on its own', () => {
  const p = page();
  p.el('p-int').value = 'dapagliflozin\nempagliflozin';
  p.el('p-pop').value = 'heart failure\r\n\r\nadults';
  const before = p.ctx.__almDesign.buildBoolean();
  assert.match(before, /\(dapagliflozin OR empagliflozin\)/);
  const file = JSON.stringify(p.ctx.__almDesign.buildProject());
  p.el('p-int').value = ''; p.el('p-pop').value = '';
  p.load(file);
  assert.equal(p.ctx.__almDesign.buildBoolean(), before);
});

for (const [name, file] of [['another tool\'s JSON', '{"result":1}'], ['an array', '[1,2]'], ['an empty object', '{}'], ['pico that is not an object', '{"pico":"x"}']]) {
  test('importing ' + name + ' leaves the form as it was', () => {
    const p = page();
    p.el('f-title').value = 'My review'; p.el('p-int').value = 'aspirin';
    p.load(file);
    assert.equal(p.el('f-title').value, 'My review');
    assert.equal(p.el('p-int').value, 'aspirin');
    assert.match(p.toasts.at(-1), /Could not import/);
  });
}
