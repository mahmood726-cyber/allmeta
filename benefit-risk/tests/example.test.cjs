const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {page}=require('./page-harness.cjs');
test('built-in example: inputs and weights equal the untouched baseline; the default scale spans the 95% intervals',()=>{
 const before=page(p=>execFileSync('git',['show','7a790ada:'+p],{encoding:'utf8'})).example();
 const after=page().example();
 assert.deepEqual(after.input,before.input);
 for(const k of ['weightsNorm','iterations','seed'])assert.deepEqual(after.result[k],before.result[k]);
 assert.deepEqual(after.result.smaa.map(x=>(x.pBest*100).toFixed(0)),['88','12','0']);
 assert.deepEqual(after.result.smaa.map(x=>x.id),['Tirzepatide','Semaglutide','Liraglutide']);
 assert.equal(after.result.evpi.toFixed(4),'0.0054');
 assert.deepEqual(after.result.deterministic.map(x=>x.value.toFixed(3)),['0.657','0.553','0.327']);
 assert.deepEqual(after.result.ranges.map(x=>[x.worst.toFixed(3),x.best.toFixed(3)]),[['4.420','19.172'],['27.920','14.080']]);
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
