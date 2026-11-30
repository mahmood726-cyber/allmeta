const test=require('node:test');
const assert=require('node:assert/strict');
const ui=require('../presentation.js');
const fs=require('node:fs');const path=require('node:path');
test('bar geometry is block-level and clamps percentages; label text is escaped',()=>{
 const h=ui.bar('<A>',0.25,'25%');assert.match(h,/display:block/);assert.match(h,/width:25.0%/);assert.match(h,/&lt;A&gt;/);
 assert.match(ui.bar('A',2,'100%'),/width:100.0%/);
});
test('edits invalidate output instead of calculating; layout and labels have local contracts',()=>{
 const h=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.doesNotMatch(h,/addEventListener\("input", run\)/);
 assert.match(h,/addEventListener\("input", invalidate\)/);
 assert.match(h,/for="f-criteria"/);assert.match(h,/for="f-perf"/);assert.match(h,/href="#main"/);
 assert.match(h,/minmax\(0,1fr\)/);
 assert.deepEqual(ui.emptyAnalysis(),{__lastBR:null,__lastBRInput:null,__lastRVerify:null});
});
