import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

test('a row with no observed outcome refuses the whole run by physical line', () => {
  const p = loadPage('multi-outcome-nma/index.html');
  p.el('src').value = '# synthetic\n\nS0,A,B,NA,NA,NA,NA\nS1,A,B,0.2,0.1,NA,NA\nS2,A,C,0.3,0.1,0.1,0.2';
  p.fire('btn-run');
  assert.match(text(p.el('meta').innerHTML), /Line 3: no observed outcome/);
});
