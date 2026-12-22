'use strict';
// A moderator table typed with decimal commas and no header row ("Trial 1, 0,5") has two comma-separated values per
// row, so it is read as two moderators (0 and 5). That cannot be told apart from two real moderators, so the fit goes
// ahead, but the panel must say how the rows were read (two moderators, x1 and x2) and that a comma always separates
// values. With a header row naming one moderator the same rows are refused by the count, and no warning is needed
// when the header names every moderator.
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function panel() {
  const { w, d } = require('./page-harness.cjs').page();
  d.querySelectorAll = () => [];
  const ctx = vm.createContext({ window: w, document: d, Blob, console });
  for (const f of ['metareg.js', 'metareg-ui.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), ctx);
  return { w, d };
}
const ROWS = ['Trial 1, 0,5', 'Trial 2, 1,25', 'Trial 3, 2,5', 'Trial 4, 0,75', 'Trial 5, 3,1'];

test('decimal commas without a header: the fit says the rows were read as two moderators', () => {
  const { w, d } = panel();
  d.getElementById('mr-data').value = ROWS.join('\n');
  d.getElementById('mr-method').value = 'FIXED';
  d.getElementById('mr-run').click();
  const r = w._almLastMvMetareg();
  assert.ok(r, d.getElementById('mr-status').textContent);
  assert.equal(r.q - 1, 2);
  const warn = d.getElementById('mr-warn').textContent;
  assert.match(warn, /read as 2 moderators \(x1, x2\)/);
  assert.match(warn, /decimal point/);
});

test('a header row that names every moderator needs no such warning; one name for two values is refused', () => {
  const { w, d } = panel();
  d.getElementById('mr-method').value = 'FIXED';
  d.getElementById('mr-data').value = 'label, a, b\n' + ROWS.join('\n');
  d.getElementById('mr-run').click();
  assert.ok(w._almLastMvMetareg(), d.getElementById('mr-status').textContent);
  assert.doesNotMatch(d.getElementById('mr-warn').textContent, /read as/);
  d.getElementById('mr-data').value = 'label, dose\n' + ROWS.join('\n');
  d.getElementById('mr-run').click();
  assert.equal(w._almLastMvMetareg(), null);
  assert.match(d.getElementById('mr-status').textContent, /line 2: has 2 moderator value\(s\); earlier lines have 1/);
  // one unnamed moderator: nothing to warn about
  d.getElementById('mr-data').value = ROWS.map((r) => r.replace(/,(\d+)$/, '.$1')).join('\n');
  d.getElementById('mr-run').click();
  assert.ok(w._almLastMvMetareg(), d.getElementById('mr-status').textContent);
  assert.doesNotMatch(d.getElementById('mr-warn').textContent, /read as/);
});
