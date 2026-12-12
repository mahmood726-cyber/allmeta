// Cross-family review finding: editing the contrast data reset the user's chosen Inactive treatment to the automatic
// choice whenever the set of labels changed. The user's explicit choice must survive edits while that label exists;
// with no explicit choice the automatic selection is unchanged (so loads and the validated corpus behave as before).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../component-nma/index.html', import.meta.url), 'utf8');
function page() {
  const s = html.indexOf('    // Cycle 7.1'), e = html.indexOf('  </script>', s);
  assert.ok(s >= 0 && e > s, 'script extraction markers');
  const els = new Map();
  const el = () => {
    const listeners = {};
    return { value: '', innerHTML: '', textContent: '', checked: false, hidden: false, children: [],
      setAttribute() {}, addEventListener(t, f) { (listeners[t] ||= []).push(f); },
      fire(t) { for (const f of listeners[t] || []) f.call(this, { type: t }); },
      replaceChildren() { this.children = []; }, appendChild(c) { this.children.push(c); } };
  };
  const document = { getElementById: id => { if (!els.has(id)) els.set(id, el()); return els.get(id); }, createElement: el };
  const window = {};
  vm.runInContext(html.slice(s, e), vm.createContext({ document, window }));
  const $ = id => document.getElementById(id);
  return {
    $, window,
    options: () => $('inactive').children.map(o => o.value),
    edit(text) { $('src').value = text; $('src').fire('input'); $('btn-run').fire('click'); },
    choose(v) { $('inactive').value = v; $('inactive').fire('change'); },
  };
}
const DATA = 'drug | placebo | -0.3 | 0.1\nexercise | placebo | -0.2 | 0.11\ndrug+exercise | placebo | -0.45 | 0.12';

test('automatic choice without user input is unchanged (placebo detected)', () => {
  const p = page(); p.edit(DATA);
  assert.equal(p.$('inactive').value, 'placebo');
});

test('user choice survives a data edit that changes the label set', () => {
  const p = page(); p.edit(DATA);
  p.choose('');                                   // None: all components active
  assert.equal(p.$('inactive').value, '');
  p.edit(DATA + '\neducation | placebo | -0.1 | 0.13');   // new label -> options rebuilt
  assert.ok(p.options().includes('education'));
  assert.equal(p.$('inactive').value, '', 'explicit None kept after the edit');
  assert.equal(p.$('inactive-note').hidden, true, 'no automatic-detection note over a user choice');
  const r = p.window._almLastCnma();
  assert.ok(r && r.inactive === '' && r.comps.includes('placebo'), 'fit used the kept choice');
});

test('user choice of a component survives edits; falls back to automatic only when the label is gone', () => {
  const p = page(); p.edit(DATA);
  p.choose('exercise');
  p.edit(DATA + '\neducation | placebo | -0.1 | 0.13');
  assert.equal(p.$('inactive').value, 'exercise');
  p.edit('drug | placebo | -0.3 | 0.1\ndrug | placebo | -0.25 | 0.12');  // exercise no longer present
  assert.equal(p.$('inactive').value, 'placebo');
});
