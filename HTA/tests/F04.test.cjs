const {test}=require('node:test'); const assert=require('node:assert/strict');
const {harness,project}=require('./lane-harness.cjs');
test('newborn age survives context evaluation',()=>{
 const {MarkovEngine}=harness(); const e=new MarkovEngine();
 assert.equal(e.buildContext({}, {}, e.getSettings(project({starting_age:0})),0).age,0);
 assert.equal(e.buildContext({}, {}, e.getSettings(project({starting_age:0})),2).age,2);
});
