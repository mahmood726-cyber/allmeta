const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {page}=require('./page-harness.cjs'),ref=require('./fixtures/parity-b3-reference.json');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const source=fs.readFileSync(path.join(__dirname,'../parity-b3.js'),'utf8');
function launch(){const p=page();p.ctx.document.body=p.makeNode('body');vm.runInContext(source,p.ctx);p.panel=p.ctx.AlmNphParityB3.mount(p.ctx.document);return p;}
const snap=p=>JSON.stringify({out:p.nodes.out,note:p.nodes.note,state:p.ctx.__almNphLast});
test('batch 3 default output unchanged using current HTML minus only its loader',()=>{
  assert.equal((html.match(/src="parity-b3.js"/g)||[]).length,1);
  const base=page({'nma-survival-nph/index.html':html.replace(/<!-- P49 optional pairwise start -->.*?<!-- P49 optional pairwise end -->\r?\n/,'')});
  const p=launch();assert.equal(p.panel.details.open,undefined);assert.equal(p.panel.output.textContent,'');
  assert.equal(p.panel.section['aria-label'],'Optional pairwise log-HR analysis');assert.equal(snap(p),snap(base));
  for(const model of ['fe','re'])for(const method of ['DL','REML','ML'])for(const cc of ['0','0.5'])for(const ccTo of ['all','only0']){
    for(const x of [base,p]){x.nodes.model.value=model;x.nodes['tau-method'].value=method;x.nodes.cc.value=cc;x.nodes['cc-to'].value=ccTo;x.nodes.run.click();}
    assert.equal(snap(p),snap(base));
  }
});
test('all three explicit actions retain metadata and hostile labels as text without changing default fit',()=>{
  const p=launch(),before=snap(p),rows=ref.cases[0].rows.map(r=>({...r,study:'<img onerror=alert(1)>',source:'<script>bad</script>'}));
  p.panel.input.value=JSON.stringify(rows);
  for(const action of ['button','cumulativeButton','influenceButton']){
    p.panel[action].click();assert.match(p.panel.output.textContent,/<img onerror/);assert.match(p.panel.output.textContent,/<script>bad/);
    assert.equal(snap(p),before);
    function check(n){assert.equal(n.innerHTML,'');n.children.forEach(check);}check(p.panel.section);
  }
  assert.match(p.panel.output.textContent,/Leave-one-study-out/);
  p.panel.cumulativeButton.click();assert.match(p.panel.output.textContent,/Cumulative/);
});
test('ADVANTAGE: edited inputs immediately invalidate all optional results unlike R snapshot objects',()=>{
  assert.notEqual(ref.stale.stored,ref.stale.fresh);
  for(const action of ['button','cumulativeButton','influenceButton'])for(const event of ['input','change']){
    const p=launch();p.panel.input.value=JSON.stringify(ref.cases[0].rows);p.panel[action].click();assert.match(p.panel.output.textContent,/Pairwise log-HR/);
    p.panel.input.value='invalid';p.panel.input.listeners[event].forEach(f=>f());
    assert.equal(p.panel.output.textContent,'Inputs changed. Calculate pairwise again.');assert.equal(p.panel.output.children.length,0);
    p.panel[action].click();assert.match(p.panel.output.textContent,/Invalid JSON/);assert.doesNotMatch(p.panel.output.textContent,/Pairwise log-HR/);
  }
});
test('cumulative refusal names the missing order and clears old results',()=>{
  const p=launch(),rows=ref.cases[0].rows.map(r=>({...r}));delete rows[1].order;
  p.panel.input.value=JSON.stringify(rows);p.panel.cumulativeButton.click();
  assert.match(p.panel.output.textContent,/Row 2.*order.*undefined/);assert.equal(p.panel.output.children.length,0);
});
