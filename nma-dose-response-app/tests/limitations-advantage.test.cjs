const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {load}=require('./limitations-helper.cjs');
test('import diagnostic: refuse partial numeric dose and name its record before fitting',async()=>{
 const p=await load(process.env.P61_TEST_APP ? fs.readFileSync(process.env.P61_TEST_APP,'utf8') : undefined),a=p.ctx.__p61;
 const rows=a.parseCSV('study,treatment,dose,effect,se\nS1,A,1,0.2,0.1\nS2,A,10mg,0.4,0.1');
 assert.equal(rows.length,0);assert.match(a.state.validation.warnings.join(' '),/CSV row 3/);
 assert.equal(a.state.lastStats.length,0);assert.equal(Object.keys(a.state.fits).length,0);
});
