'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {page, rows} = require('./lane-harness.cjs');
test('L07 main fitter refuses each non-numeric event, naming row and column', () => {
  const p = page();
  assert.ok(p.analyse(rows()).results);
  for (const type of ['binary','survival']) for (const bad of [null,undefined,'', '1',true,2,NaN,Infinity]) {
    const d=rows(); d[4].event=bad;
    const o=p.analyse(d,type);
    assert.equal(o.results,null, type+' accepted '+String(bad));
    assert.equal(o.running,false);
    assert.ok(o.notes.some(n=>/row 5\b/i.test(n[0]) && /event/.test(n[0])), JSON.stringify(o.notes));
  }
});
