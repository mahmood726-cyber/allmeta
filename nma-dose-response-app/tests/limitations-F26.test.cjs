const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./limitations-helper.cjs');
test('F26: settings preserve the exact bootstrap seed including blank and zero', async () => {
 const p=await load(), api=p.ctx.__p61, field=p.document.getElementById('bootstrapSeed');
 for (const seed of ['12345','0','']) {
   field.value=seed;
   const snapshot=api.getSettingsSnapshot();
   assert.equal(snapshot.bootstrapSeed,seed);
   field.value='999'; api.applySettings(snapshot); assert.equal(field.value,seed);
 }
});
test('F26: JSON records the realized resampling seed and nonestimable treatments', async () => {
 const p=await load(), api=p.ctx.__p61, d=p.document;
 d.getElementById('modelSelect').value='log_linear'; d.getElementById('parseCsv').click();
 d.getElementById('bootstrapSeed').value='12345'; d.getElementById('bootstrapIter').value='50';
 p.ctx.setTimeout = fn => { queueMicrotask(fn); return 0; };
 await api.runBootstrap();
 assert.equal(api.state.bootstrapResult.seed,12345);
 let output; p.ctx.Blob=function(parts) { output=JSON.parse(parts[0]); };
 api.state.tau2NotEstimable=['A']; api.exportJson();
 assert.equal(output.bootstrap.seed,12345);
 assert.deepEqual(output.diagnostics.tau2NotEstimable,['A']);
});
