'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./limitations-helper.cjs');
test('F01: malformed numeric/CSV records are refused with the offending record, never silently dropped', async () => {
  const p = await load();
  const api = p.ctx.__p61;
  const head = 'study,treatment,dose,effect,se\n';
  for (const row of ['S2,A,10mg,0.4,0.1', 'S2,A,-1,0.4,0.1', 'S2,A,10,NaN,0.1', 'S2,A,10,0.4,0.1,extra', 'S2,"A,10,0.4,0.1']) {
    assert.equal(api.parseCSV(head + 'S1,A,1,0.2,0.1\n' + row).length, 0, row);
    assert.match(api.state.validation.warnings.join(' '), /row 3|record 3/i);
  }
  assert.equal(api.parseCSV(head.replaceAll(',', ';') + 'S1;A;1;0.2;0.1').length, 1);
  assert.equal(api.parseCSV(head + 'S1,A,1e1,.2,0.1').length, 1);
});

test('F01b: a dose unit column with mixed units is refused, not fitted as one scale', async () => {
  const p = await load();
  const api = p.ctx.__p61;
  const head = 'study,treatment,dose,unit,effect,se\n';
  assert.equal(api.parseCSV(head + 'S1,Drug,100,mg,-1,0.2\nS2,Drug,0.1,g,-1,0.2').length, 0);
  assert.match(api.state.validation.warnings.join(' '), /more than one unit/i);
  assert.equal(api.parseCSV(head + 'S1,Drug,100,mg,-1,0.2\nS2,Drug,50,mg,-1,0.2').length, 2);
});
