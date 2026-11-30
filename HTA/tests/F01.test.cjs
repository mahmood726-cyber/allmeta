const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('both execution paths revalidate and refuse errors before invoking engines',async()=>{
 const {HTAApp}=harness();
 for(const method of ['runBaseCase','runPSA']) {
  let checks=0,ran=0; const app=Object.create(HTAApp.prototype);
  Object.assign(app,{project:project(),validator:{_validateProjectObject(){checks++; return {valid:false,errors:[{message:'bad'}]};}},
   engines:{markov_cohort:{runAllStrategies(){ran++; return {strategies:{}};}}},
   populateValidation(){},showToast(){},showLoading(){},hideLoading(){},log(){},displayResults(){}});
  try {await app[method]();} catch(e) { /* Old PSA reaches document before validation. */ }
  assert.equal(checks,1); assert.equal(ran,0);
 }
});
