const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const fixture=require('./fixtures/p32-density.json');
test('Gaussian density and adjust match R 4.6 / metafor 5.2-1 at 1e-6 relative',()=>{
 const api=require('../parity-p32.js');let max=0;
 assert.equal(fixture.version,'5.2.1');
 for(const c of fixture.cases){
  const d=api.density(c.values,c.adjust);
  for(const key of ['x','y']) for(let i=0;i<512;i++){
   const error=Math.abs(d[key][i]-c[key][i])/Math.max(1e-12,Math.abs(c[key][i]));max=Math.max(max,error);
   assert.ok(error<=1e-6,`${key}[${i}] ${error}`);
  }
  assert.ok(Math.abs(d.bw/c.bw-1)<=1e-6);
 }
 console.log('max relative difference',max);
});
test('advantage: invalid density data names the exact row and value',()=>{
 const api=require('../parity-p32.js');
 assert.throws(()=>api.density([1,2,NaN]),/row 3.*NaN/);
 assert.throws(()=>api.density([1,Infinity,2]),/row 2.*Infinity/);
 for(const adjust of [0,-1,NaN,Infinity]) assert.throws(()=>api.density([1,2],adjust),/adjust.*value/);
});
