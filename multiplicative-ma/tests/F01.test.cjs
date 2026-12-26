const { test } = require('node:test');
const assert = require('node:assert/strict');
const { page } = require('./held-page.cjs');
test('F01: report every omitted line when enough valid rows remain', () => {
  const { el, ctx } = page();
  const table = el('out').innerHTML;
  assert.doesNotMatch(el('interp').innerHTML, /Left out/);
  el('data').value += '\ninvalid, 0.2\n0.4, 0';
  ctx.run();
  console.log(el('interp').innerHTML);
  assert.ok(el('interp').innerHTML.endsWith(' Left out (not effect, SE[, label]): line 9, line 10; 8 rows fitted.'));
  assert.equal(el('out').innerHTML, table, 'refused rows must not affect the fitted table');
});
