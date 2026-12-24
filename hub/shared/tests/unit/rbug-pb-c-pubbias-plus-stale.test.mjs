// pubbias-tests "PET-PEESE and leave-one-out" panel (pubbias-tests/plus-ui.js): results must not stay on screen, and
// the CSV must not stay downloadable, after the studies change.
//
// Fault class P14 (state: results that persist after inputs change), found while checking the page against fault
// classes seen in publication-bias R packages. Every other panel of the page (regression tests, selection models,
// fixed weights, fail-safe N, excess significance, trim-and-fill options) clears when #src or #format changes or when
// "Run analysis" is pressed. This one did not: after new studies were typed and the main table re-run, it still
// showed the PET-PEESE estimates and the leave-one-out table of the previous studies under "Leave-one-out complete",
// with the CSV of the previous studies behind its download button. Seen in Chromium on 24 Dec 2026.
// The real plus-engine.js and plus-ui.js run here on the page's own inline engine, in a recording DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const A = '0.25, 0.08\n0.18, 0.10\n0.40, 0.15\n0.30, 0.09\n0.12, 0.07\n0.55, 0.20\n0.22, 0.08\n0.32, 0.12\n0.45, 0.17\n0.28, 0.10';
const B = '0.05, 0.08\n-0.18, 0.10\n0.10, 0.15\n0.30, 0.09\n-0.12, 0.07\n0.05, 0.20\n0.22, 0.08\n-0.32, 0.12\n0.45, 0.17\n0.02, 0.10\n0.5, 0.3';

function page() {
  const p = loadPage('pubbias-tests/index.html', { shared: ['shared/ma-core.js', 'shared/selmodel.js'], pick: (s) => s.includes('window.__almPubBiasEngine = {'), globals: { performance } });
  p.el('format').value = 'te-se';
  for (const f of ['pubbias-tests/plus-engine.js', 'pubbias-tests/plus-ui.js']) vm.runInContext(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), p.ctx, { filename: f });
  return p;
}
function runOn(p, text) { p.el('src').value = text; const r = p.ctx.AlmPubbiasPlusUI.run(); assert.ok(r && r.loo.status === 'ok', 'the panel ran'); return r; }

test('the panel runs and holds its result (baseline)', () => {
  const p = page(), r = runOn(p, A);
  assert.equal(r.k, 10);
  assert.match(p.el('plus-status').textContent, /Leave-one-out complete: 10 omissions/);
  assert.equal(p.el('plus-csv').disabled, false);
  assert.ok(p.ctx.AlmPubbiasPlusUI.snapshot());
  assert.match(p.ctx.AlmPubbiasPlusUI.csv(), /^omitted,/);
});

for (const [what, change] of [
  ['new studies typed into the data box', (p) => { p.el('src').value = B; p.fire('src', 'input'); }],
  ['the input format changed', (p) => { p.el('format').value = 'binary'; p.fire('format', 'change'); }],
  ['"Run analysis" pressed on new studies', (p) => { p.el('src').value = B; p.fire('btn-run', 'click'); }],
]) test('after ' + what + ' the panel holds no result and offers no CSV', () => {
  const p = page(); runOn(p, A);
  change(p);
  assert.equal(p.ctx.AlmPubbiasPlusUI.snapshot(), null, 'the stored result of the previous studies is gone');
  assert.equal(p.ctx.AlmPubbiasPlusUI.csv(), null, 'no CSV of the previous studies');
  assert.equal(p.el('plus-csv').disabled, true);
  assert.doesNotMatch(p.el('plus-status').textContent, /complete/);
  assert.match(p.el('plus-status').textContent, /Not calculated for the current input/);
});

test('running the panel again on the new studies works, and its own refresh of the main table does not wipe the new result', () => {
  const p = page(); runOn(p, A);
  p.el('src').value = B; p.fire('src', 'input');
  // the panel presses "Run analysis" itself before computing: let that click reach the listeners, as in a browser
  const btn = p.el('btn-run'); btn.click = () => p.fire('btn-run', 'click');
  const r = runOn(p, B);
  assert.equal(r.k, 11);
  assert.match(p.el('plus-status').textContent, /Leave-one-out complete: 11 omissions/);
  assert.equal(p.el('plus-csv').disabled, false);
});
