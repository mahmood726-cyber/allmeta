const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F03: SD aliases and nonpositive SE must not become precision weights',async()=>{
 const p=await page(),a=p.ctx.__p61;
 for(const csv of ['study,treatment,dose,effect,se\nS,A,1,.2,0','study,treatment,dose,effect,sd\nS,A,1,.2,.1','study,treatment,dose,effect,sigma\nS,A,1,.2,.1','study,treatment,dose,effect,se\nS,A,1,.2,-.1','study,treatment,dose,effect,se\nS,A,1,.2,','study,treatment,dose,effect\nS,A,1,.2','study,treatment,dose,effect,se\nS,A,1,.2,1e-200']){
 const rows=a.parseCSV(csv);console.log('parsed rows / weights',JSON.stringify(rows.map(x=>[x.study,x.baseWeight])));assert.equal(rows.length,0);
 }
 // Positive SE remains precision-weighted; the zero-SE fixture is excluded, not reweighted.
 assert.equal(a.parseCSV('study,treatment,dose,effect,se\nS,A,1,.2,.1')[0].baseWeight,1/(.1*.1));
 assert.equal(require('node:vm').runInContext('exampleData.survival',p.ctx),undefined);
});
// Bus anchors (CI 30 Nov, nma-dose-response-bus.spec.mjs): the ma-comparisons-v1 reader writes each study's reference arm as
// effect 0 with an empty SE. F03 must not refuse those (bus import stopped working); they keep their pre-F03 weight 1.
// A non-zero effect with an empty SE is still refused.
test('F03: a bus reference anchor (effect 0, empty SE) is accepted; a non-zero effect with an empty SE is not',async()=>{
 const p=await page(),a=p.ctx.__p61;
 const rows=a.parseCSV('study,treatment,dose,effect,se\nS1,control,0,0,\nS1,drugLo,10,0.538997,0.331842\nS1,drugHi,20,1.185624,0.320787');
 assert.equal(rows.length,3);
 assert.equal(rows[0].baseWeight,1);
 assert.equal(rows[1].baseWeight,1/(0.331842*0.331842));
 assert.equal(a.parseCSV('study,treatment,dose,effect,se\nS1,control,0,0,0.1\nS1,drugLo,10,0.5,').length,0);
});
