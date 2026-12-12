const {test}=require('node:test'), assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {page}=require('./page-harness.cjs');
test('all built-in example numeric cells, heterogeneity and estimates unchanged across exposed options',()=>{
  const sources={};
  for(const f of ['nma-survival-nph/index.html','shared/nma-survival-nph.js']) sources[f]=execFileSync('git',['show','HEAD:'+f],{encoding:'utf8'});
  const old=page(sources), current=page();
  function cells(n){return [n.tag==='td'?n.textContent:'',...n.children.flatMap(cells)].filter(Boolean);}
  function numerical(p){
    const r=JSON.parse(JSON.stringify(p.ctx.__almNphLast.res));delete r.globalRef;
    return {r,cells:cells(p.nodes.out)};
  }
  for(const model of ['fe','re']) for(const method of ['DL','REML','ML']) for(const ccTo of ['all','only0']) for(const cc of ['0','0.5']) {
    for(const p of [old,current]) {p.nodes.model.value=model;p.nodes['tau-method'].value=method;p.nodes['cc-to'].value=ccTo;p.nodes.cc.value=cc;p.nodes.run.click();}
    assert.deepEqual(numerical(current),numerical(old),[model,method,ccTo,cc].join('/'));
    const tau=p=>[...p.render().matchAll(/τ²=([\d.]+)/g)].map(m=>m[1]);
    // L13: the old display hid a valid zero tau; require every random interval's fitted tau, including zero.
    const result=current.ctx.__almNphLast.res;
    const expected=model==='re'?Array.from(result.intervalIds,iv=>result.intervals[iv].tau2.toFixed(4)):[];
    assert.deepEqual(tau(current),expected);
  }
});
