const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {page}=require('./page-harness.cjs'),ref=require('./fixtures/parity-b4-reference.json');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const source=fs.readFileSync(path.join(__dirname,'../parity-b4.js'),'utf8');
function launch(){const p=page();p.ctx.document.body=p.makeNode('body');vm.runInContext(fs.readFileSync(path.join(__dirname,'../parity-b1.js'),'utf8'),p.ctx);vm.runInContext(source,p.ctx);p.panel=p.ctx.AlmNphParityB4.mount(p.ctx.document);return p;}
const snap=p=>JSON.stringify({out:p.nodes.out,note:p.nodes.note,state:p.ctx.__almNphLast});
test('default invariant: one marked loader block, no other reference; no default output change',()=>{
 const block=/<!-- P49 optional inference start --><script src="parity-b4.js"><\/script><!-- P49 optional inference end -->\r?\n/;
 assert.equal((html.match(/parity-b4/g)||[]).length,1);assert.match(html,block);
 const baseline=html.replace(block,'');assert.doesNotMatch(baseline,/parity-b4|AlmNphParityB4/);
 const base=page({'nma-survival-nph/index.html':baseline}),p=launch();
 assert.equal(p.panel.details.open,undefined);assert.equal(p.panel.output.textContent,'');assert.equal(p.panel.section['aria-label'],'Optional interval inference');
 assert.equal(snap(p),snap(base));
 for(const model of ['fe','re'])for(const method of ['DL','REML','ML'])for(const cc of ['0','0.5'])for(const ccTo of ['all','only0']){
  for(const x of [base,p]){x.nodes.model.value=model;x.nodes['tau-method'].value=method;x.nodes.cc.value=cc;x.nodes['cc-to'].value=ccTo;x.nodes.run.click();}
  assert.equal(snap(p),snap(base));
 }
});
test('explicit inference renders all five features safely, retaining default results',()=>{
 const p=launch();p.nodes.data.value=p.nodes.data.value.replace(/\bA\b/g,'<img onerror=alert(1)>');p.nodes.run.click();const before=snap(p);
 p.panel.button.click();
 for(const text of ['Global Q','I-squared','Wald p','t intervals','Common log-HR','DL log-HR'])assert.ok(p.panel.output.textContent.includes(text),text);
 assert.equal(snap(p),before);
 function safe(n){assert.equal(n.innerHTML,'');n.children.forEach(safe);}safe(p.panel.section);
 assert.match(p.panel.output.textContent,/<img onerror/);
});
test('ADVANTAGE: input edits invalidate inference and block stale results until explicit refit',()=>{
 assert.notEqual(ref.stale.stored,ref.stale.fresh);
 for(const id of ['data','model','tau-method','cc','cc-to','reference'])for(const event of ['input','change']){
  const p=launch();p.panel.button.click();assert.match(p.panel.output.textContent,/Global Q/);
  p.nodes[id].listeners[event].forEach(f=>f());
  assert.equal(p.panel.output.children.length,0);assert.match(p.panel.output.textContent,/Inputs changed/);
  p.panel.button.click();assert.equal(p.panel.output.children.length,0);assert.match(p.panel.output.textContent,/Fit the main analysis again/);
  p.nodes.run.click();p.panel.button.click();assert.match(p.panel.output.textContent,/Global Q/);
 }
 const p=launch();p.panel.button.click();p.nodes.data.value='bad';p.nodes.run.click();p.panel.button.click();
 assert.equal(p.panel.output.children.length,0);assert.match(p.panel.output.textContent,/No current fit/);
});
