const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
const page=()=>load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined);
test('F20: unvalidated target prediction intervals are withheld',async()=>{
 const a=(await page()).ctx.__p61;console.log('sample prediction bounds',JSON.stringify(a.state.lastStats.map(x=>[x.treatment,x.piLow,x.piHigh])));
 assert.ok(a.state.lastStats.length>0);for(const x of a.state.lastStats){assert.ok(!Number.isFinite(x.piLow));assert.ok(!Number.isFinite(x.piHigh));}
});
