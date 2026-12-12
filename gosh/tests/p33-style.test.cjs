const {test}=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./fixtures/p33-style.json');
test('histogram borders and density widths match plot.gosh.rma calls; scaled tolerance 1e-6',()=>{
 const api=require('../parity-p33.js');assert.equal(fixture.version,'5.2.1');let max=0;
 for(const c of fixture.cases){
  const style=api.styles([c.width].flat().join(','),c.border);
  assert.deepEqual(style.border.flatMap(v=>[v,v]),c.borders);
  const drawn=style.width.flatMap(w=>w>0?[w,w]:[]);assert.equal(drawn.length,c.widths.length);
  drawn.forEach((v,i)=>{const d=Math.abs(v-c.widths[i])/Math.max(1,Math.abs(c.widths[i]));max=Math.max(max,d);assert.ok(d<=1e-6);});
 }
 for(const bad of ['','2,','NaN','1,2,3','Infinity'])assert.throws(()=>api.styles(bad,['none','none']),/Density line width.*value/);
 console.log('max relative difference',max);
});
