import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

test('headers remain accepted; a bad published or ghost row clears the complete assessment', () => {
  const p = loadPage('registry-pubbias/index.html', { shared: ['shared/ma-core.js', 'shared/egger.js', 'shared/registry-pubbias-v1.js'] });
  const pub = '\n# synthetic\nStudy,Est,SE\nA,-0.2,0.1\nB,-0.3,0.2\nC,-0.4,0.15';
  p.el('f-pub').value = pub; p.el('f-ghost').value = ''; p.fire('btn-run');
  assert.equal(p.ctx.__lastRPB.published.k, 3);
  p.el('f-ghost').value = '\nG,0.2junk,0.1'; p.fire('btn-run');
  assert.equal(p.ctx.__lastRPB, null);
  assert.match(text(p.el('result').innerHTML), /Input refused.*ghost line 2/);
  p.el('f-ghost').value = ''; p.el('f-pub').value = pub + '\nD,NA,0.1'; p.fire('btn-run');
  assert.equal(p.ctx.__lastRPB, null);
  assert.match(text(p.el('result').innerHTML), /Input refused.*published line 7/);
});
