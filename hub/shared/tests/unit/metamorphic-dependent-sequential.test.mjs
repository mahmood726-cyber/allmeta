import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
require('../../../../shared/stats-qt.js');
const R=require('../../../../shared/rve.js');
const M=require('../../../../shared/multi-outcome-ma.js');
const P=require('../../../../shared/personalised-te.js');
const S=require('../../../../shared/sequential-ma.js');
const C=require('../../../../shared/ma-core.js');
const close=(a,b,label,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),`${label}: ${a} != ${b}`);
test('dependent and sequential engines are page script targets',()=>{
  for(const [page,file] of [['rve-meta','rve'],['multi-outcome-ma','multi-outcome-ma'],['personalised-te','personalised-te'],['sequential-ma','sequential-ma']])
    assert.ok(readFileSync(new URL(`../../../../${page}/index.html`,import.meta.url),'utf8').includes(`src="../shared/${file}.js"`));
});
const rows=Array.from({length:12},(_,i)=>({cluster:`C${Math.floor(i/2)}`,yi:[-.6,-.5,.2,.5,.8,.6,-.2,-.4,.4,.1,-.1,.3][i],vi:[.03,.05,.02,.04][i%4],X:[1]}));
for(const model of ['CORR','HIER']) for(const method of ['CR1','CR2']) {
  test(`rve-meta ${model}/${method}: order, unit and sign invariance`,()=>{
    const fit=r=>R[`fit${model}`](r,{rho:.6,method});
    const a=fit(rows);
    for(const c of [1,-1,7,.001]) {
      const b=fit([...rows].reverse().map(r=>({...r,yi:r.yi*c,vi:r.vi*c*c})));
      close(b.beta[0]/c,a.beta[0],'beta');close(b.se_robust[0]/Math.abs(c),a.se_robust[0],'robust SE');
      close(b.tau2/c**2,a.tau2,'tau2');
      close(b.df[0],a.df[0],'df');
      const sa=R.summary(a)[0],sb=R.summary(b)[0];
      close(sb.p,sa.p,'p');
    }
  });
}
const raw=[[-.5,.3],[-.2,.1],[.4,-.4],[.6,-.2],[.1,.5]];
const studies=raw.map((y,i)=>({y,se:[.15+.03*i,.21-.02*i],rho_within:.3}));
const withV=r=>r.map(s=>({...s,V:M.buildV(s.se,[[1,.3],[.3,1]])}));
for(const kind of ['bivariate','Kvariate','univariate']) {
  test(`multi-outcome-ma ${kind}: permutation, sign and joint unit invariance`,()=>{
    const fit=r=>kind==='bivariate'?M.fitBivariate(withV(r)):kind==='Kvariate'?M.fitKvariate(withV(r),2):M.fitUnivariatePerOutcome(withV(r),2);
    const a=fit(studies);
    if(kind!=='univariate')assert.equal(a.ok,true);
    for(const c of [1,-1,7,.001]) {
      const b=fit([...studies].reverse().map(s=>({...s,y:s.y.map(v=>v*c),se:s.se.map(v=>v*Math.abs(c))})));
      if(kind!=='univariate')assert.equal(b.ok,true);
      for(let i=0;i<2;i++){
        close((kind==='univariate'?b[i].mu:b.mu[i])/c,kind==='univariate'?a[i].mu:a.mu[i],'mu');
        close((kind==='univariate'?b[i].se:b.se[i])/Math.abs(c),kind==='univariate'?a[i].se:a.se[i],'SE');
      }
    }
  });
}
test('personalised-te: subgroup permutation, units, sign, zero heterogeneity and new-subgroup PI',()=>{
  const r=rows.map((s,i)=>({study:s.cluster,subgroup:`G${i%3}`,yi:s.yi,vi:s.vi}));
  const a=P.fit(r);assert.equal(a.ok,true);
  for(const c of [1,-1,7,.001]) {
    const b=P.fit([...r].reverse().map(s=>({...s,yi:s.yi*c,vi:s.vi*c*c})));
    assert.equal(b.ok,true);close(b.overall.mu/c,a.overall.mu,'overall');
    close(b.overall.se/Math.abs(c),a.overall.se,'overall SE');close(b.sigma2_between/c**2,a.sigma2_between,'between');
    for(const g of Object.keys(a.subgroups))for(const [key,f] of [['theta_shrunk',c],['se_shrunk',Math.abs(c)],['shrinkage_weight',1]])close(b.subgroups[g][key]/f,a.subgroups[g][key],key);
  }
  const half=C._qt(.975,a.n_subgroups-1)*Math.sqrt(a.sigma2_between+a.overall.se**2);
  close((a.overall.pi_hi-a.overall.pi_lo)/2,half,'new subgroup PI');
  const zero=P.fit(r.map(s=>({...s,yi:.2})));
  close(zero.sigma2_between,0,'zero between');
  for(const g of Object.values(zero.subgroups)){close(g.theta_shrunk,.2,'zero heterogeneity shrinkage');close(g.shrinkage_weight,0,'weight');}
});
for(const family of ['OBF','POCOCK','LINEAR']) {
  test(`sequential-ma ${family}: look order, units, two-sided sign and prefix invariance`,()=>{
    const r=[{y_cum:.1,se_cum:.3,n_cum:100},{y_cum:.2,se_cum:.2,n_cum:250},{y_cum:.35,se_cum:.15,n_cum:500}];
    const fit=(r,ris=500,mode='n_cum')=>S.computeBoundary(S.looksFromRows(r,{ris,fractionMode:mode}),{family,alpha:.05,sided:2});
    const a=fit(r);
    for(const c of [1,-1,7,.001]) {
      const b=fit([...r].reverse().map(s=>({...s,y_cum:s.y_cum*c,se_cum:s.se_cum*Math.abs(c)})));
      for(let i=0;i<r.length;i++) {close(b.looks[i].z/Math.sign(c),a.looks[i].z,'Z');close(b.looks[i].alpha_boundary,a.looks[i].alpha_boundary,'boundary');assert.equal(b.looks[i].decision,a.looks[i].decision);}
      const wa=fit(r,50,'weight_cum'),wb=fit(r.map(s=>({...s,y_cum:s.y_cum*c,se_cum:s.se_cum*Math.abs(c)})),50/c**2,'weight_cum');
      wa.looks.forEach((s,i)=>close(wb.looks[i].alpha_boundary,s.alpha_boundary,'rescaled RIS'));
    }
    const prefix=fit(r.slice(0,2));
    prefix.looks.forEach((s,i)=>close(s.alpha_boundary,a.looks[i].alpha_boundary,'earlier boundaries unchanged'));
  });
}
