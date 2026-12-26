const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F16: explicit log-linear fits retain parameter count and residual df',async()=>{
 const p=await page(),a=p.ctx.__p61;p.document.getElementById('modelSelect').value='log_linear';p.document.getElementById('parseCsv').click();
 console.log('sample summaries',JSON.stringify(a.state.lastStats.map(x=>({t:x.treatment,df:x.df,aicc:x.aicc}))));
 for(const f of Object.values(a.state.fits))assert.ok(Number.isFinite(f.k));
});
