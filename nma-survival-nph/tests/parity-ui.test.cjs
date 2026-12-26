const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {page}=require('./page-harness.cjs');
const htmlPath=path.resolve(__dirname,'../index.html'), jsPath=path.resolve(__dirname,'../parity-b1.js');
const html=fs.readFileSync(htmlPath,'utf8');
function launch() {
  const p=page();p.ctx.document.body=p.makeNode('body');
  vm.runInContext(fs.readFileSync(jsPath,'utf8'),p.ctx);
  p.panel=p.ctx.AlmNphParity.mount(p.ctx.document);return p;
}
function fire(node,event) {for(const f of node.listeners[event]||[])f();}
function snapshot(p) {return JSON.stringify({output:p.nodes.out,note:p.nodes.note,result:p.ctx.__almNphLast});}
test('default output remains byte-identical with optional module mounted across all existing options',()=>{
  const baseline=page({'nma-survival-nph/index.html':html.replace(/<!-- P49 optional diagnostics start -->.*?<!-- P49 optional diagnostics end -->\r?\n/,'')});
  const current=launch();
  assert.equal(current.panel.details.open,undefined);
  assert.equal(current.panel.section['aria-label'],'Optional interval diagnostics');
  assert.equal(current.panel.output.textContent,'');
  for(const model of ['fe','re'])for(const method of ['DL','REML','ML'])for(const ccTo of ['all','only0'])for(const cc of ['0','0.5']) {
    for(const p of [baseline,current]){p.nodes.model.value=model;p.nodes['tau-method'].value=method;p.nodes['cc-to'].value=ccTo;p.nodes.cc.value=cc;p.nodes.run.click();}
    assert.equal(snapshot(current),snapshot(baseline));
  }
});
test('ADVANTAGE: editing input removes stale diagnostics; failed refit cannot retain them',()=>{
  const oracle=require('./fixtures/parity-stale-reference.json');
  assert.equal(oracle.storedAfterEdit,2);assert.equal(oracle.recomputedAfterEdit,1);
  const p=launch();p.panel.button.click();assert.match(p.panel.output.textContent,/Connected components: 1/);
  p.nodes.data.value='invalid';fire(p.nodes.data,'input');
  assert.equal(p.panel.output.textContent,'Inputs changed. Calculate diagnostics again.');
  p.panel.button.click();assert.match(p.panel.output.textContent,/No current analysis/);
  assert.doesNotMatch(p.panel.output.textContent,/P-score|Connected components/);
});
test('opt-in renders disconnected membership and distance despite global fit refusal',()=>{
  const p=launch();p.nodes.data.value='s1,A,1,20,100\ns1,B,1,10,100\ns2,C,1,30,100\ns2,D,1,20,100';
  p.panel.button.click();assert.match(p.panel.output.textContent,/Connected components: 2/);
  assert.match(p.panel.output.textContent,/Unreachable/);assert.match(p.panel.output.textContent,/Disconnected network/);
});
test('rendered user labels are text, with no HTML interpolation',()=>{
  const p=launch();p.nodes.data.value=p.nodes.data.value.replaceAll(' A,',' <img src=x onerror=alert(1)>,');
  p.panel.button.click();assert.match(p.panel.output.textContent,/<img src=x onerror=alert\(1\)>/);
  const visit=n=>{assert.equal(n.innerHTML,'');n.children.forEach(visit);};visit(p.panel.section);
});
test('ranking direction invalidates results and REML is explicitly unsupported for optional rankings',()=>{
  const p=launch();p.panel.button.click();p.panel.direction.value='undesirable';fire(p.panel.direction,'change');
  assert.equal(p.panel.output.textContent,'Direction changed. Calculate diagnostics again.');
  p.panel.button.click();assert.match(p.panel.output.textContent,/larger hazards preferred/);
  p.nodes.model.value='re';p.nodes['tau-method'].value='REML';p.panel.button.click();
  assert.match(p.panel.output.textContent,/P-scores support common effect or DL only/);
});
