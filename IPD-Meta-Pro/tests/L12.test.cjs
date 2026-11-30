'use strict';
const {test}=require('node:test'); const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L12 continuous one-stage refuses missing numbers and unsupported treatments with row evidence',()=>{
 const p=page(); const base=rows().map((r,i)=>({...r,event:3+r.treatment+(i%7)*0.4}));
 p.sandbox.d=base; assert.ok(!p.run('runOneStageIPD(d,"event","treatment","study",[])').error);
 for(const [field,value] of [['event',null],['event',' '],['event',false],['cov',''],['cov',null],['treatment',2],['treatment',''],['study',' ']]) {
  p.sandbox.d=base.map(r=>({...r}));p.sandbox.d[4][field]=value;
  const o=p.run('runOneStageIPD(d,"event","treatment","study",["cov"])');
  assert.ok(o.error,'accepted '+field+'='+String(value));assert.match(o.error,/row 5\b/);assert.ok(o.error.includes(field));
 }
 p.sandbox.d=base.map(r=>({...r,treatment:0}));assert.match(p.run('runOneStageIPD(d,"event","treatment","study",[])').error,/both treatment arms/i);
});
