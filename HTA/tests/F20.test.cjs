const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('JSON exports preserve EVPI and DSA and can reload the project',async()=>{
 const {HTAApp}=harness(); const app=Object.create(HTAApp.prototype); let text,loaded;
 Object.assign(app,{project:project(),evpiResults:{evpiPerPatient:2},dsaResults:{tornado:[]},
  downloadFile(x){text=x;},showLoading(){},hideLoading(){},showToast(){},async loadProject(x){loaded=x;}});
 app.exportJSON(); const data=JSON.parse(text);
 assert.deepEqual(data.evpi,app.evpiResults); assert.deepEqual(data.dsa,app.dsaResults);
 await app.loadFile({name:'hta-results.json',text:async()=>text});
 // Compare JSON data across VM realms; prototypes are not part of a JSON export.
 assert.equal(JSON.stringify(loaded),JSON.stringify(app.project));
});
