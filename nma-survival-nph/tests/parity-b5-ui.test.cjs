const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {page}=require('./page-harness.cjs'),ref=require('./fixtures/parity-b5-prediction.json');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const source=fs.readFileSync(path.join(__dirname,'../parity-b5.js'),'utf8');
function launch(code=source){const p=page();p.ctx.document.body=p.makeNode('body');vm.runInContext(fs.readFileSync(path.join(__dirname,'../parity-b1.js'),'utf8'),p.ctx);vm.runInContext(code,p.ctx);p.panel=p.ctx.AlmNphParityB5.mount(p.ctx.document);return p;}
const snap=p=>JSON.stringify({out:p.nodes.out,note:p.nodes.note,state:p.ctx.__almNphLast});
test('default invariant: one marked script block and no other module references; existing outputs identical',()=>{
 const block=/<!-- P49 optional limits start --><script src="parity-b5.js"><\/script><!-- P49 optional limits end -->\r?\n/;
 assert.equal((html.match(/parity-b5/g)||[]).length,1);assert.match(html,block);
 const baseline=html.replace(block,'');assert.doesNotMatch(baseline,/parity-b5|AlmNphParityB5/);
 const base=page({'nma-survival-nph/index.html':baseline}),p=launch();
 assert.equal(p.panel.details.open,undefined);assert.equal(p.panel.output.textContent,'');assert.equal(p.panel.section['aria-label'],'Optional prediction and confidence limits');
 assert.equal(snap(p),snap(base));
 for(const model of ['fe','re'])for(const method of ['DL','REML','ML'])for(const cc of ['0','0.5'])for(const ccTo of ['all','only0']){
 for(const x of [base,p]){x.nodes.model.value=model;x.nodes['tau-method'].value=method;x.nodes.cc.value=cc;x.nodes['cc-to'].value=ccTo;x.nodes.run.click();}assert.equal(snap(p),snap(base));}
});
test('explicit prediction panel safely renders labels without altering main output',()=>{
 const p=launch();p.nodes.data.value=p.nodes.data.value.replace(/\bA\b/g,'<img onerror=alert(1)>');p.nodes.run.click();const before=snap(p);p.panel.button.click();
 assert.match(p.panel.output.textContent,/Prediction lower/);assert.match(p.panel.output.textContent,/<img onerror/);assert.equal(snap(p),before);
 function safe(n){assert.equal(n.innerHTML,'');n.children.forEach(safe);}safe(p.panel.section);
});
test('ADVANTAGE: stale R object stays unchanged but panel invalidates all changed inputs',()=>{
 assert.notEqual(ref.stale.stored,ref.stale.fresh);
 for(const id of ['data','model','tau-method','cc','cc-to','reference'])for(const event of ['input','change']){
 const p=launch();p.panel.button.click();p.nodes[id].listeners[event].forEach(f=>f());
 assert.equal(p.panel.output.children.length,0);p.panel.button.click();assert.match(p.panel.output.textContent,/Fit the main analysis again/);
 p.nodes.run.click();p.panel.button.click();assert.match(p.panel.output.textContent,/Prediction lower/);}
 const p=launch();p.nodes.data.value='bad';p.nodes.run.click();p.panel.button.click();assert.match(p.panel.output.textContent,/No current fit/);
});

test('level selection is explicit, clears stale output and accepts missing NA',()=>{
 const p=launch(),before=snap(p);p.panel.button.click();const original=p.panel.output.textContent;
 p.panel.level.value='0.90';p.panel.level.listeners.input.forEach(f=>f());assert.equal(p.panel.output.children.length,0);assert.match(p.panel.output.textContent,/Level changed/);
 p.panel.button.click();assert.match(p.panel.output.textContent,/90%/);assert.notEqual(p.panel.output.textContent,original);assert.equal(snap(p),before);
 p.panel.level.value='<img onerror=alert(1)>';p.panel.button.click();assert.match(p.panel.output.textContent,/Confidence level value <img/);
 p.panel.level.value='NA';p.panel.button.click();assert.match(p.panel.output.textContent,/NA: limits not estimable/);
 p.panel.level.value='';p.panel.button.click();assert.match(p.panel.output.textContent,/must be numeric/);
});
