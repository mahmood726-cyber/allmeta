// cross-network: after an edit the table and the export kept the results of the previous inputs, with nothing saying so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const page = () => loadPage('cross-network/index.html', { shared: ['shared/ma-core.js', 'shared/cross-network-synthesis.js'], pick: s => /AlmCrossNetwork\.fit/.test(s) });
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
  p.fire('src', 'input');
  assert.match(table(p), /-0\.3000/);
  assert.equal(p.ctx.__almLastCrossNetwork().contrasts.A_vs_B.mu_anchor, -0.3);
});
