import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

test('Egger refuses the complete input, clears stale results, and recovers after correction', () => {
  const p = loadPage('reporting-bias/index.html', { shared: ['shared/ma-core.js', 'shared/egger.js'], doc: { getElementsByName: () => [] } });
  const good = '-0.42,0.18\n-0.31,0.20\n-0.55,0.25\n-0.18,0.15\n-0.62,0.30';
  const run = value => { p.el('eff').value = value; p.fire('eff', 'input'); };
  run(good);
  assert.equal(p.ctx.__egger.k, 5);
  const intercept = p.ctx.__egger.intercept;
  for (const bad of ['0.4oops,0.1', '0,4,0,1', '0.2,-0.1', 'NA,0.2', '0.2,0.1,"open']) {
    run(good + '\n# synthetic\n\n' + bad);
    assert.equal(p.ctx.__egger, null);
    assert.equal(p.el('egger-out').innerHTML, '');
    assert.match(p.el('egger-leftout').textContent, /Input refused, nothing was computed.*line 8/);
  }
  run(good);
  assert.equal(p.ctx.__egger.intercept, intercept);
  assert.equal(p.el('egger-leftout').textContent, '');
});
