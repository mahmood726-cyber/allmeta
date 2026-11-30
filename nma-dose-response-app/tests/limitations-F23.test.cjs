const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F23: stale intervals clear before recomputing summaries and cache keys retain IDs',async()=>{
 const p=await page(),a=p.ctx.__p61,s=a.state;
 s.bootstrapResult={targetCI:Object.fromEntries(s.treatments.map(t=>[t,{low:-123,high:456}]))};s.bootstrapKey='stale';a.updateAnalysis();
 console.log('target CIs after invalidation',JSON.stringify(s.lastStats.map(x=>[x.treatment,x.targetLow,x.targetHigh,x.targetCI])));
 assert.ok(!JSON.stringify(s.lastStats).includes('-123'));
 assert.notEqual(a.computeDataSignature([{study:'S',treatment:'A',dose:1,effect:1,weight:1}]),a.computeDataSignature([{study:'T',treatment:'A',dose:1,effect:1,weight:1}]));
});
