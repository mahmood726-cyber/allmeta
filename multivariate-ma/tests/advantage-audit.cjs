'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('input audit export preserves each rejected record with original text, name, line and reason',()=>{
  const {w}=page();
  const raw='# synthetic parser probe\nA,1,2,3,4,0\nMissing,,,,,\nExtra,1,2,3,4,0,999\nB,2,2,4,4,0';
  w.AlmMvPage.load(raw,'cov','A','B');
  const out=w.AlmMvPlusUI.resultsJSON();
  assert.equal(out.rawInput,raw);
  assert.equal(out.analysis.status,'ok');
  assert.deepEqual(clone(out.input.omitted).map(r=>[r.line,r.label]),[[3,'Missing'],[4,'Extra']]);
  assert.match(out.input.omitted[0].reason,/missing or non-numeric/);
  assert.match(out.input.omitted[1].reason,/exactly 6/);
  assert.equal(out.input.rows.length,2);
});
