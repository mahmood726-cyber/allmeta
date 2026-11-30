const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F15: nonlinear PM solves its residual equation beyond the old cap',async()=>{
 const a=(await page()).ctx.__p61;
 const rows=[1,2,3].map(i=>({study:'S'+i,treatment:'A',dose:i,effect:10000,baseWeight:1}));
 const result=a.computeTau2ByTreatment(rows,{A:{model:'emax',emax:0,ed50:1,e0:0,df:1}},new Map(),{tau2Method:'pm'});
 const tau=result.tau2ByTreatment.A;console.log('tau2 / residual equation',tau,3e8/(1+tau));assert.ok(Math.abs(3e8/(1+tau)-1)<1e-12);
});
