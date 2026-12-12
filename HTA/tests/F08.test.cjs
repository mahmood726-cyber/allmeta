const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('PSA refuses unsupported model types and ambiguous strategy sets',async()=>{
 const {HTAApp}=harness();
 for(const mode of ['extra','wrong-type']) {
  const p=project();
  const app=Object.create(HTAApp.prototype);let message='';
  if(mode==='extra') p.strategies.extra={}; else p.model.type='des';
  Object.assign(app,{project:p,validator:{_validateProjectObject:()=>({valid:true})},showToast(m){message=m;}});
  try {await app.runPSA();} catch(e) {}
  assert.match(message,/one comparator and one intervention/);
 }
});
