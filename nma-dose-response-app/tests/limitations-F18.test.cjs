const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F18: AICc is unavailable when n <= k + 1',async()=>{
 const a=(await page()).ctx.__p61;console.log('sample Auto summaries',JSON.stringify(a.state.lastStats.map(x=>[x.treatment,x.model,x.aicc,x.target])));const s=a.computeWeightedStats([{dose:1,value:1,weight:1},{dose:2,value:3,weight:1}],()=>0,2);
 console.log('two-row AIC/AICc',s.aic,s.aicc);assert.ok(Number.isNaN(s.aicc));
});
