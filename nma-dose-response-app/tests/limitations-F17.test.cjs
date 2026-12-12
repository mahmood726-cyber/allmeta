const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F17: a sole selected model has the same target as its model average',async()=>{
 const p=await page(),a=p.ctx.__p61;p.document.getElementById('modelSelect').value='log_linear';p.document.getElementById('parseCsv').click();
 console.log('sample target/average',JSON.stringify(a.state.lastStats.map(x=>({t:x.treatment,target:x.target,average:x.targetAvg}))));
 for(const x of a.state.lastStats)assert.ok(Math.abs(x.target-x.targetAvg)<1e-12);
});
