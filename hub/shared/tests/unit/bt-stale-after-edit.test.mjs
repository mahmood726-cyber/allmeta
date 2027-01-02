// MCID and personalised-effects pages compute on a button press: after an edit, the earlier numbers must not
// stay on screen or in the export as if they belonged to the new input. Real page scripts run in node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

test('mcid: editing an input withdraws the table and the export', () => {
  const p = loadPage('mcid/index.html', { pick: s => s.includes('__almLastMcid') && s.includes('function run') });
  p.el('d-sd').value = '10'; p.fire('btn-run');
  assert.match(text(p.el('tbody').innerHTML), /5\.00/);
  assert.ok(p.ctx.__almLastMcid());
  p.el('d-sd').value = '30'; p.fire('d-sd', 'input');
  assert.match(text(p.el('tbody').innerHTML), /press Estimate/);
  assert.equal(p.el('plot').innerHTML, '');
  assert.equal(p.ctx.__almLastMcid(), null);
  p.fire('btn-run');
  assert.match(text(p.el('tbody').innerHTML), /15\.00/);
});

test('personalised-te: editing the rows withdraws the fit and the export', () => {
  const p = loadPage('personalised-te/index.html', {
    shared: ['shared/ma-core.js', 'shared/personalised-te.js'], pick: s => s.includes('AlmPersonalisedTE.fit'),
  });
  p.el('src').value = 'A, g, 1, 0.1\nB, g, 1.2, 0.1\nC, h, 2, 0.1\nD, h, 2.2, 0.1';
  p.el('f-predict').value = 'g';
  p.fire('btn-run');
  assert.ok(p.ctx.__almLastPersonalised());
  p.el('src').value = 'A, g, -1, 0.1\nB, g, -1.2, 0.1'; p.fire('src', 'input');
  assert.match(text(p.el('overall').innerHTML), /press Fit \+ predict/);
  assert.equal(p.el('pred').innerHTML, 'No prediction: no model was fitted.');
  assert.equal(p.ctx.__almLastPersonalised(), null);
  p.fire('btn-run');
  assert.ok(p.ctx.__almLastPersonalised());
});
