const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b5.js'),ref=require('./fixtures/parity-b5-level.json');
// Closed form tolerance: |app-R| / max(1,|R|) <= 1e-6.
test('F091 user-selected confidence and prediction levels match netmeta',()=>{
 let max=0;
 for(const c of ref.cases){const a=api.intervals(c.rows,c.level);assert.equal(a.level,c.normalized);
 for(const model of ['common','random','predict'])for(const k of ['lower','upper'])for(let i=0;i<c[model][k].length;i++)for(let j=0;j<c[model][k].length;j++)if(i!==j){
 const r=c[model][k][i][j],v=a[model][k][i][j];if(r===null){assert.equal(v,null);continue;}
 const d=Math.abs(v-r)/Math.max(1,Math.abs(r));max=Math.max(max,d);assert.ok(d<=1e-6,c.id+' '+c.level+' '+model+' '+k+' '+d);
 }}console.log('F091 max relative difference',max);
});
test('R level refusals name value; missing R level is accepted as unavailable limits',()=>{
 const rows=ref.cases[0].rows;
 for(const v of [-1,0,1,1.1,50,99.99,100,101,Infinity,'bad'])assert.throws(()=>api.intervals(rows,v),e=>e.message.includes('level')&&e.message.includes(String(v)));
 const a=api.intervals(rows,null);assert.equal(a.level,null);assert.ok(a.warnings.some(w=>w.includes('level')));
 for(const model of ['common','random','predict'])assert.equal(a[model].lower[0][1],null);
});
