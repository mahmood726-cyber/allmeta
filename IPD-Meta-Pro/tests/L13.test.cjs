'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {page,rows}=require('./lane-harness.cjs');
test('L13 binary one-stage refuses bad outcomes, treatment and blank covariates explicitly',()=>{
 const p=page();p.sandbox.d=rows();assert.ok(!p.run('OneStageGLMM.fitBinary(d,"event","treatment","study",[])').error);
 for(const [field,value] of [['event',null],['event',2],['cov',''],['cov',null],['treatment',2],['treatment',null],['study',' ']]) {
  p.sandbox.d=rows();p.sandbox.d[4][field]=value;
  const o=p.run('OneStageGLMM.fitBinary(d,"event","treatment","study",["cov"])');
  assert.ok(o.error,'accepted '+field+'='+String(value));assert.match(o.error,/row 5\b/);assert.ok(o.error.includes(field));
 }
 p.sandbox.d=rows().map(r=>({...r,treatment:0}));assert.match(p.run('OneStageGLMM.fitBinary(d,"event","treatment","study",[])').error,/both treatment arms/i);
 p.sandbox.d=rows().map(r=>({...r,study:'A'}));assert.match(p.run('OneStageGLMM.fitBinary(d,"event","treatment","study",[])').error,/2 studies/);
});
