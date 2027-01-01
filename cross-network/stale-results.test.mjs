// Port of draft #1875's regressions, kept beside the page being repaired.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../hub/shared/tests/unit/helpers/page-vm.mjs';

const page = () => loadPage('cross-network/index.html', { shared: ['shared/ma-core.js', 'shared/cross-network-synthesis.js', 'shared/autosave.js'], pick: s => /AlmCrossNetwork\.fit/.test(s) });
const table = p => text(p.el('qs:#results tbody').innerHTML);
const start = () => { const p = page(); p.el('src').value = 'A_vs_B, -0.3, 0.02, rct'; p.fire('btn-run'); assert.match(table(p), /-0\.3000/); return p; };

test('editing the evidence withdraws the table and the exported result until the next run', () => {
  const p = start();
  p.el('src').value = 'A_vs_B, 5, 0.02, rct'; p.fire('src', 'input');
  assert.doesNotMatch(table(p), /-0\.3000/);
  assert.match(table(p), /Inputs changed/);
  assert.equal(p.ctx.__almLastCrossNetwork(), null, 'export: no result');
  p.fire('btn-run');
  assert.match(table(p), /5\.0000/);
  // R 4.6.0: one RCT has SE sqrt(0.02), CI y +/- qnorm(0.975) * SE.
  assert.match(table(p), /5\.0000 \(SE 0\.141\) 4\.723, 5\.277/);
  assert.equal(p.ctx.__almLastCrossNetwork().contrasts.A_vs_B.mu_anchor, 5);
});

for (const id of ['bp-obs-mean', 'bp-obs-sd', 'bp-ipd-mean', 'bp-ipd-sd'])
  test(`editing ${id} withdraws the result too`, () => {
    const p = start();
    p.el(id).value = '0.1'; p.fire(id, 'input');
    assert.match(table(p), /Inputs changed/);
    assert.equal(p.ctx.__almLastCrossNetwork(), null);
  });

test('an input event that changes nothing keeps the result', () => {
  const p = start();
  const result = p.ctx.__almLastCrossNetwork();
  for (const id of ['src', 'bp-obs-mean', 'bp-obs-sd', 'bp-ipd-mean', 'bp-ipd-sd']) p.fire(id, 'input');
  assert.match(table(p), /-0\.3000/);
  assert.equal(p.ctx.__almLastCrossNetwork(), result);
});

test('Restore draft clears old warnings and results, and Run uses the restored contrast', () => {
  const p = start();
  p.el('src').value = 'Old, -0.5, 0.02, obs'; p.fire('btn-run');
  assert.match(p.el('warnings').innerHTML, /no RCT/);
  // Bridge the recording DOM to the actual autosave restore event dispatcher.
  p.ctx.Event = function (type) { this.type = type; };
  p.el('src').tagName = 'TEXTAREA';
  p.el('src').dispatchEvent = event => { p.fire('src', event.type); return true; };
  assert.equal(p.ctx.AlmAutosave._restore([p.el('src')], { src: 'X_vs_Y, 9, 0.02, rct' }), 1);
  assert.match(table(p), /Inputs changed/);
  assert.doesNotMatch(table(p), /Old/);
  assert.equal(p.el('warnings').innerHTML, '');
  assert.equal(p.ctx.__almLastCrossNetwork(), null);
  p.fire('btn-run');
  assert.match(table(p), /X_vs_Y 9\.0000/);
  assert.match(table(p), /9\.0000 \(SE 0\.141\) 8\.723, 9\.277/);
  assert.equal(p.ctx.__almLastCrossNetwork().contrasts.X_vs_Y.mu_anchor, 9);
});

test('reverting an edit requires another run, and an invalid run cannot revive old results', () => {
  const p = start();
  const original = p.el('src').value;
  p.el('src').value = ''; p.fire('src', 'input');
  p.el('src').value = original; p.fire('src', 'input');
  assert.match(table(p), /Inputs changed/);
  assert.equal(p.ctx.__almLastCrossNetwork(), null);
  p.el('src').value = 'A_vs_B, NA, 0.02, rct'; p.fire('btn-run');
  assert.match(table(p), /Nothing was calculated/);
  assert.equal(p.ctx.__almLastCrossNetwork(), null);
  p.el('src').value = original; p.fire('src', 'input'); p.fire('btn-run');
  assert.match(table(p), /-0\.3000/);
  assert.equal(p.ctx.__almLastCrossNetwork().contrasts.A_vs_B.mu_anchor, -0.3);
});
