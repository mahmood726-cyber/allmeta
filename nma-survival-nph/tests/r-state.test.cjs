const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {page}=require('./page-harness.cjs');
function mounted(protocol='http:') {
  const p=page(), {ctx,nodes,makeNode}=p;
  ctx.location.protocol=protocol;
  ctx.document.querySelector=()=>({parentNode:{insertBefore(){}}});
  ctx.document.createElement=tag=>{
    const n=makeNode(tag);
    if(tag==='section') Object.defineProperty(n,'innerHTML',{set(){
      for(const id of ['rv-download','rv-run','rv-status','rv-out']) nodes[id]=makeNode();
    }});
    return n;
  };
  ctx.document.readyState='complete';
  vm.runInContext(fs.readFileSync('nma-survival-nph/r-verify.js','utf8'),ctx);
  return p;
}
test('actual WebR handler discards completion, progress and failure after every editable control and a refit',async()=>{
  for(const target of ['data','model','cc','cc-to','tau-method','reference','run','export-json']) {
    const {ctx,nodes}=mounted();let complete, progress;
    ctx.AlmWebR={runR:opts=>{progress=opts.onStatus;return new Promise(r=>complete=r);}};
    const running=nodes['rv-run'].listeners.click[0]();
    assert.equal(nodes['rv-run'].disabled,true);
    const event=['run','export-json'].includes(target)?'click':'input';
    // Invoke the invalidation listener; the real fit listener is separately exercised below.
    nodes[target].listeners[event].at(-1)();
    const status=nodes['rv-status'].textContent;
    progress('stale progress');complete({ok:true,stdout:'MATCH 4/4',versions:{R:'fixture'}});
    await running;
    assert.equal(nodes['rv-status'].textContent,status,target);
    assert.equal(nodes['rv-out'].hidden,true,target);assert.equal(nodes['rv-out'].textContent,'',target);
    assert.equal(nodes['rv-run'].disabled,false);
  }
  const {ctx,nodes}=mounted();let reject;
  ctx.AlmWebR={runR:()=>new Promise((r,j)=>reject=j)};
  const running=nodes['rv-run'].listeners.click[0]();nodes.run.click();
  reject(new Error('old failure'));await running;
  assert.doesNotMatch(nodes['rv-status'].textContent,/old failure/);
});
test('current WebR completion remains visible; file URLs stay disabled after edits',async()=>{
  const {ctx,nodes}=mounted();ctx.AlmWebR={runR:async()=>({ok:true,stdout:'MATCH 4/4',versions:{R:'fixture'}})};
  await nodes['rv-run'].listeners.click[0]();assert.match(nodes['rv-status'].textContent,/MATCH 4\/4/);
  assert.equal(nodes['rv-out'].hidden,false);
  const local=mounted('file:');assert.equal(local.nodes['rv-run'].disabled,true);
  local.nodes.data.listeners.input[0]();assert.match(local.nodes['rv-status'].textContent,/HTTP/);
});
