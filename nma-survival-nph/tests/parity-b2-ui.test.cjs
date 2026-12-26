const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {page}=require('./page-harness.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function launch(){
  const p=page();p.ctx.document.body=p.makeNode('body');p.ctx.document.createElementNS=(_,tag)=>p.makeNode(tag);
  for(const f of ['parity-b1.js','parity-b2.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',f),'utf8'),p.ctx);
  p.panel=p.ctx.AlmNphParityB2.mount(p.ctx.document);return p;
}
const fire=(n,event)=>(n.listeners[event]||[]).forEach(f=>f());
const snapshot=p=>JSON.stringify({out:p.nodes.out,note:p.nodes.note,state:p.ctx.__almNphLast});
test('batch 2 default output byte-identical after removing only its loader block',()=>{
  assert.equal((html.match(/src="parity-b2.js"/g)||[]).length,1);
  const base=page({'nma-survival-nph/index.html':html.replace(/<!-- P49 optional views start -->.*?<!-- P49 optional views end -->\r?\n/,'')});
  const p=launch();assert.equal(p.panel.details.open,undefined);assert.equal(p.panel.output.textContent,'');
  assert.equal(p.panel.section['aria-label'],'Optional interval views');assert.equal(snapshot(p),snapshot(base));
  for(const model of ['fe','re'])for(const method of ['DL','REML','ML'])for(const cc of ['0','0.5'])for(const ccTo of ['all','only0']){
    for(const x of [base,p]){x.nodes.model.value=model;x.nodes['tau-method'].value=method;x.nodes.cc.value=cc;x.nodes['cc-to'].value=ccTo;x.nodes.run.click();}
    assert.equal(snapshot(p),snapshot(base));
  }
});
test('opt-in renders graph/league/forest and keeps hostile labels as text',()=>{
  const p=launch();p.nodes.data.value=p.nodes.data.value.replaceAll(' A,',' <img src=x onerror=1>,');p.panel.button.click();
  assert.match(p.panel.output.textContent,/All-comparison log-HR/);assert.match(p.panel.output.textContent,/Interval forest/);
  assert.match(p.panel.output.textContent,/<img src=x onerror=1>/);
  const nodes=[];function visit(n){nodes.push(n);assert.equal(n.innerHTML,'');n.children.forEach(visit);}visit(p.panel.section);
  assert.equal(nodes.filter(n=>n.tag==='svg').length,4);
  assert.ok(nodes.filter(n=>n.tag==='svg').every(n=>n.role==='img'&&n['aria-label']));
  assert.ok(nodes.filter(n=>n.tag==='line').every(n=>Number.isFinite(+n.x1)&&Number.isFinite(+n.x2)));
});
test('ADVANTAGE: input edits immediately invalidate graph/league/forest unlike stored R objects',()=>{
  const oracle=require('./fixtures/parity-b2-stale.json');assert.equal(oracle.stored,2);assert.equal(oracle.fresh,1);
  for(const id of ['data','model','tau-method','cc','cc-to','reference'])for(const event of ['input','change']){
    const p=launch();p.panel.button.click();assert.match(p.panel.output.textContent,/All-comparison/);
    fire(p.nodes[id],event);assert.equal(p.panel.output.textContent,'Inputs changed. Calculate interval views again.');
    assert.equal(p.panel.output.children.length,0);
  }
  const p=launch();p.panel.button.click();p.nodes.data.value='invalid';fire(p.nodes.data,'input');p.panel.button.click();
  assert.match(p.panel.output.textContent,/No current analysis/);assert.doesNotMatch(p.panel.output.textContent,/All-comparison|Interval forest/);
});
test('disconnected graph remains visible, no false league or forest; REML forest uses current fit',()=>{
  const p=launch();p.nodes.data.value='s,A,1,10,100\ns,B,1,20,100\nt,C,1,10,100\nt,D,1,20,100';p.panel.button.click();
  assert.match(p.panel.output.textContent,/Distinct studies/);assert.match(p.panel.output.textContent,/Disconnected/);assert.match(p.panel.output.textContent,/Forest unavailable/);
  const q=launch();q.nodes.model.value='re';q.nodes['tau-method'].value='REML';q.panel.button.click();
  assert.match(q.panel.output.textContent,/League table supports common effect or DL only/);assert.match(q.panel.output.textContent,/Interval forest/);
});
