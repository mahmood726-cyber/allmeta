import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
const read = f => fs.readFileSync(new URL(f, root), 'utf8');
const R = JSON.parse(fs.readFileSync(new URL('./pairwise-h005-h007-reference.json', import.meta.url), 'utf8'));
const any = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === 'then' ? undefined
    : k === Symbol.iterator ? function* () {} : any(),
  apply: () => any(), construct: () => any(), set: () => true,
});
function engine(file) {
  const c = vm.createContext({console:{log(){},warn(){},info(){},error(){},debug(){}},setTimeout(){},clearTimeout(){},setInterval(){},
    requestAnimationFrame(){},document:any(),localStorage:{getItem:()=>null,setItem(){},removeItem(){}},navigator:{userAgent:'node'},
    location:{href:'',search:'',hash:''},performance:{now:()=>0},Plotly:any(),alert(){},confirm:()=>true,
    matchMedia:()=>({matches:false,addEventListener(){}}),addEventListener(){}});
  c.window=c;c.self=c;c.globalThis=c;
  for(const f of ['upper-tail.js','ma-core.js','heterogeneity-ci.js','stats-qt.js']) vm.runInContext(read('shared/'+f),c);
  const raw=read(file), code=file.endsWith('.js')?raw:[...raw.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function estimateTau2_EB('));
  vm.runInContext(code,c);
  return {g:n=>vm.runInContext(n,c),c};
}
const near=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol,`${a} vs reference ${b}`);
for(const file of ['Pairwiseai/app.js','Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html']) {
  const {g,c}=engine(file);
  test(file+': H005 EB brackets the exact input above the old cap',()=>{
    const fit=g('estimateTau2_EB')([-100,0,100],[1,1,1]);
    assert.equal(fit.converged,true);near(fit.tau2,R.EB.tau2,1e-4);
    const p=g('calculatePooledEstimate')([-100,0,100],[1,1,1],fit);
    for(const k of ['theta','se','ci_lower','ci_upper']) near(p[k],R.EB[k],1e-4);
  });
  test(file+': H006 blank event remains missing, explicit zero remains zero',()=>{
    g("AppState.settings.dataType='binary'");
    const rows=[['missing','',100,10,100],['second',20,100,10,100],['third',30,100,10,100]];
    const table={children:rows.map(r=>({querySelectorAll:()=>r.map(value=>({value:String(value)}))}))};
    c.document={getElementById:()=>table};
    const parsed=g('getStudyData')();
    assert.equal(parsed[0].valid,R.missing.valid);assert.ok(Number.isNaN(parsed[0].events_t));
    assert.ok(parsed[1].valid&&parsed[2].valid);
    for(const value of ['0','-1','1.5','1x','Infinity']) {
      table.children[0]={querySelectorAll:()=>['check',value,'100','10','100'].map(value=>({value}))};
      assert.equal(g('getStudyData')()[0].valid,value==='0',value);
    }
  });
  test(file+': H007 stable DL coefficient, pooling and I2',()=>{
    for(const [y,v] of [[[0,10],[1e-20,1]],[[10,0],[1,1e-20]]]) {
      const fit=g('estimateTau2_DL')(y,v);near(fit.C,R.DL.C);near(fit.tau2,R.DL.tau2);
      const p=g('calculatePooledEstimate')(y,v,fit);
      for(const k of ['theta','se','ci_lower','ci_upper']) near(p[k],R.DL[k]);
      near(g('calculateI2Metafor')(fit.tau2,v),R.DL.I2);
    }
  });
  test(file+': pooling refuses invalid or unconverged tau2 instead of substituting FE',()=>{
    for(const tau of [Infinity,NaN,-1,{tau2:Infinity},{tau2:1,converged:false}])
      assert.throws(()=>g('calculatePooledEstimate')([0,10],[1e-20,1],tau),/tau|converg|fit/i);
  });
  test(file+': a cumulative first-study prefix retains its supplied effect and variance',()=>{
    // Exact one-observation form: no between-study variance can be estimated.
    const fit=g('estimateTau2_DL')([2],[4]);
    assert.equal(fit.tau2,0);assert.equal(fit.df,0);
    const p=g('calculatePooledEstimate')([2],[4],fit);
    near(p.theta,R.singleton.theta);near(p.se,R.singleton.se);
  });
  test(file+': unchanged ordinary and zero-heterogeneity closed forms',()=>{
    for(const [y,v,ref] of [[[0,2],[1,1],R.ordinary],[[0,0],[1,1],R.zero]]) for(const method of ['DL','EB']) {
      const fit=g('estimateTau2_'+method)(y,v), p=g('calculatePooledEstimate')(y,v,fit);
      near(fit.tau2,ref.tau2,method==='EB'?1e-4:1e-6);
      for(const k of ['theta','se','ci_lower','ci_upper']) near(p[k],ref[k]);
    }
  });
}
