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
