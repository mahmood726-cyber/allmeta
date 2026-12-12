const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('project replacement clears all analyses and charts',async()=>{
 const {HTAApp}=harness();const app=Object.create(HTAApp.prototype);let destroyed=0;
 Object.assign(app,{results:{old:true},psaResults:{old:true},evpiResults:{old:true},dsaResults:{old:true},
  charts:{trace:{destroy(){destroyed++;}}},validator:{_validateProjectObject:()=>({valid:true})},
  showLoading(){},hideLoading(){},showMainContent(){},populateUI(){},showToast(){}});
 await app.loadProject(project());
 for(const name of ['results','psaResults','evpiResults','dsaResults']) assert.equal(app[name],null);
 assert.equal(destroyed,1);
});
