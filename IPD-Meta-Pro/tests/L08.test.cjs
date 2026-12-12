'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L08 missing study or arm refuses the entire fit with row/field evidence',()=>{
 const p=page();
 for(const field of ['study','treatment']) for(const value of [null,undefined,'','  ']) {
  const d=rows();d[4][field]=value; const o=p.analyse(d);
  assert.equal(o.results,null,field+' accepted '+String(value));
  assert.ok(o.notes.some(n=>/row 5\b/.test(n[0])&&n[0].includes(field)),JSON.stringify(o.notes));
 }
 assert.ok(p.analyse(rows()).results);
});
