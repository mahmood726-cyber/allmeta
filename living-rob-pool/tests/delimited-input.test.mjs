import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

test('whole-cell numbers and physical lines: refuse before pooling and clear all cached results', () => {
  const p = loadPage('living-rob-pool/index.html', { shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'] });
  const good = 'yi,vi,published_date,rob_history\n0,1,2023-01-01,\n2,1,2023-01-01,';
  p.el('src').value = good; p.el('f-snaps').value = '2023-02-01'; p.fire('btn-run');
  assert.ok(p.ctx.__almLastLivingRoB());
  for (const bad of ['0.2junk,1,2023-01-01,', '1,0.2junk,2023-01-01,', 'N/A,1,2023-01-01,', '1,1,2023-01-01,broken']) {
    p.el('src').value = '# synthetic\n\n' + good + '\n' + bad; p.fire('btn-run');
    assert.match(text(p.el('qs:#series tbody').innerHTML), /Input refused, nothing was computed\. Line 6:/);
    assert.equal(p.ctx.__almLastLivingRoB, null);
    assert.equal(p.ctx.__almLastSensitivity(), null);
    assert.equal(p.el('plot-host').innerHTML, '');
  }
});
