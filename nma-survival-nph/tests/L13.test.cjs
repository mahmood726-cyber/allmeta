const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../../shared/nma-survival-nph.js');
const {page}=require('./page-harness.cjs');
const row=(study,treatment)=>({study,treatment,interval:'1',events:20,ptime:100});
test('random interval headings display zero tau for every estimator',()=>{
  for(const method of ['DL','REML','ML']) {
    const p=page(); p.nodes.model.value='re';p.nodes['tau-method'].value=method;p.nodes.run.click();
    const headings=p.nodes.out.children.filter(n=>n.tag==='h3').map(n=>n.textContent);
    for(const iv of ['1','2']) assert.ok(headings.includes(`Interval ${iv} — vs A (${method}, τ²=0.0000)`),headings.join('\n'));
  }
});
test('random fits disclose absent residual information, but estimable zero and fixed fits do not',()=>{
  for(const method of ['DL','REML','ML']) {
    const rows=[row('s','A'),row('s','B')];
    assert.deepEqual(S.fit(rows,{model:'re',method}).warnings,['interval 1: heterogeneity not estimable without residual information; τ² set to 0 (common-effect estimates), as netmeta']);
    assert.deepEqual(S.fit(rows,{model:'fe',method}).warnings,[]);
    assert.deepEqual(S.fit([...rows,row('t','A'),row('t','B')],{model:'re',method}).warnings,[]);
    const p=page();p.nodes.data.value='s,A,1,20,100\ns,B,1,20,100';p.nodes.model.value='re';p.nodes['tau-method'].value=method;p.nodes.run.click();
    assert.equal(p.nodes.note.hidden,false);
    assert.equal(p.nodes.note.textContent,'interval 1: heterogeneity not estimable without residual information; τ² set to 0 (common-effect estimates), as netmeta');
  }
});
