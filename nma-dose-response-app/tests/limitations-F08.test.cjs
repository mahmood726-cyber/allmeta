const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {load}=require('./limitations-helper.cjs');
test('F08: heuristic arm-count division is opt-in',async()=>{
 const p=await load();const html=fs.readFileSync(process.env.P61_TEST_HTML || path.join(__dirname,'../index.html'),'utf8');
 const tag=html.match(/<input[^>]*id="multiArmToggle"[^>]*>/)[0];
 p.document.getElementById('multiArmToggle').checked=/\bchecked\b/.test(tag);p.ctx.__p61.updateAnalysis();
 console.log('sample default targets',JSON.stringify(p.ctx.__p61.state.lastStats.map(x=>[x.treatment,x.target,x.piLow,x.piHigh])));
 assert.ok(!/\bchecked\b/.test(tag));
});
