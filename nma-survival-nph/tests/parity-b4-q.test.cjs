const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('../parity-b4.js'),ref=require('./fixtures/parity-b4-reference.json');
// Closed form: |app - R| / max(1, |R|) <= 1e-6.
test('F086 global Q, df and chi-squared test against netmeta',()=>{
 let max=0;
 for(const c of ref.cases){const a=api.summary(c.rows);for(const key of ['Q','df','pvalQ']){
  if(c[key]===null){assert.equal(a[key],null);continue;}
  const delta=Math.abs(a[key]-c[key])/Math.max(1,Math.abs(c[key]));max=Math.max(max,delta);assert.ok(delta<=1e-6,`${c.id} ${key}: ${delta}`);
 }}console.log('F086 max relative difference',max);
});
test('R accepts excluded missing/zero/negative SE, refuses infinite SE; row/value messages',()=>{
 for(const [i,value] of [-.1,0,null].entries()){
  assert.equal(ref.invalid[i].accepted,true);
  const a=api.summary([{study:'s1',t1:'A',t2:'B',est:.2,se:value},{study:'s2',t1:'A',t2:'B',est:.5,se:.3}]);
  assert.equal(a.df,0);assert.match(a.warnings[0],new RegExp('Row 1.*'+String(value).replace('.','\\.')+'.*excluded'));
 }
 assert.equal(ref.invalid[3].accepted,false);
 assert.throws(()=>api.summary([{study:'s',t1:'A',t2:'B',est:1,se:Infinity}]),/Row 1.*SE.*Infinity/);
 assert.throws(()=>api.summary([{study:'s',t1:'A',t2:'B',est:1,se:.2},{study:'t',t1:'C',t2:'D',est:1,se:.2}]),/Disconnected/);
});
