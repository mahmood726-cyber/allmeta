import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

test('headers after comments remain accepted; an unreadable row clears the whole previous fit', () => {
  const p = loadPage('everything-model/index.html', { shared: ['shared/everything-model.js'] });
  const good = '\n# synthetic\nstudy,time,outcome,yi,vi\nS1,1,p,0.2,0.01\nS2,1,p,0.3,0.02\nS3,1,p,0.4,0.03';
  p.el('f-bias-scale').value = '0'; p.el('src').value = good; p.fire('btn-run');
  assert.ok(p.ctx.__almLastEverything());
  p.el('src').value = good + '\nS4,1,p,0.2junk,0.01'; p.fire('btn-run');
  assert.equal(p.ctx.__almLastEverything(), null);
  assert.equal(p.el('qs:#mu tbody').innerHTML, '');
  assert.match(p.el('meta').textContent, /Input refused.*line 7/);
});
