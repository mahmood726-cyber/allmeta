const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {page}=require('./page-harness.cjs');
test('all built-in example engine outputs equal the untouched baseline exactly',()=>{
 const before=page(p=>execFileSync('git',['show','7a790ada:'+p],{encoding:'utf8'})).example();
 const after=page().example();
 assert.deepEqual(after,before);
 assert.deepEqual(after.result.smaa.map(x=>(x.pBest*100).toFixed(0)),['59','41','0']);
 assert.equal(after.result.evpi.toFixed(4),'0.0360');
 assert.deepEqual(after.result.deterministic.map(x=>x.value.toFixed(3)),['0.605','0.600','0.400']);
});
test('page loads pure modules, uses endpoints, refuses malformed rows and clears export state on edits',()=>{
 const p=page();p.example();
 p.nodes['f-criteria'].value='x,X,benefit,1,0,10';p.nodes['f-perf'].value='A,x,2\nB,x,8';
 p.nodes['btn-run'].handlers.click();assert.equal(p.context.__lastBR.deterministic[0].value,0.8);
 p.context.__lastRVerify={line:'MATCH'};
 p.nodes['f-perf'].handlers.input();
 assert.equal(p.context.__lastBR,null);assert.equal(p.context.__lastBRInput,null);assert.equal(p.context.__lastRVerify,null);
 assert.equal(p.nodes['smaa-bars'].innerHTML,'');assert.equal(p.nodes['r-out'].hidden,true);
 p.nodes['f-perf'].value+='\nLost,x,bad';p.nodes['btn-run'].handlers.click();
 assert.equal(p.context.__lastBR,null);assert.match(p.nodes.summary.innerHTML,/Performance line 3.*Lost/);
});
