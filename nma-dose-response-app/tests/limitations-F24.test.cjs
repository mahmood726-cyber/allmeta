const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F24: relative bootstrap samples require the selected reference',async()=>{
 const p=await page(),a=p.ctx.__p61,d=p.document;
 d.getElementById('modelSelect').value='log_linear';
 d.getElementById('csvInput').value=require('node:vm').runInContext('exampleData.diabetes.csv',p.ctx);
 d.getElementById('parseCsv').click();d.getElementById('referenceSelect').value='Rosiglitazone';a.updateAnalysis();assert.ok(a.state.fits.Rosiglitazone);
 d.getElementById('bootstrapSeed').value='12345';d.getElementById('bootstrapIter').value='50';p.ctx.setTimeout=fn=>{queueMicrotask(fn);return 0;};
 await a.runBootstrap();const counts=a.state.bootstrapResult.targetCounts;console.log('bootstrap target counts',JSON.stringify(counts));assert.ok(counts.Metformin<=counts.Rosiglitazone);
});
