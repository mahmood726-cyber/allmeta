import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const CSP = require('../../../../shared/nma-contrast-projection.js');
const ref = JSON.parse(readFileSync(new URL('../../../../validation/nma-contrast-projection/reference.json', import.meta.url), 'utf8'));
const source = readFileSync(new URL('../../../../shared/nma-contrast-projection.js', import.meta.url), 'utf8');
const near = (a, b, tol = 1e-10, msg = '') => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol, `${msg}: ${a} != ${b} (tol ${tol})`);
const vector = (a,b,tol=1e-10) => { assert.equal(a.length,b.length); a.forEach((v,i)=>near(v,b[i],tol)); };
const fixture = name => ref.fixtures.find(f=>f.name===name);
const options = f => ({covariances:f.covariances});
const pairs = f => ref.numpy[f.name].contrasts.map(c=>[c.a,c.b]);
const clone = x => JSON.parse(JSON.stringify(x));
function invariants(c,tol=1e-10) {
  near(c.wDirect+c.wIndirect,1);
  near(c.CDirect+c.CIndirect,c.est);
  near(c.direct.reduce((s,d)=>s+d.weight,0),c.wDirect);
  near(c.paths.reduce((s,p)=>s+p.weight,0),c.wIndirect);
  near(c.paths.reduce((s,p)=>s+p.weight*p.delta,0),c.CIndirect);
  near(c.studyContributions.reduce((s,d)=>s+d.contribution,0),c.est,tol);
  for(const study of c.studyContributions) {
    const direct=c.direct.filter(d=>d.study===study.study).reduce((s,d)=>s+d.weight*d.delta,0);
    const indirect=c.paths.reduce((s,p)=>s+p.weight*p.segments.filter(e=>e.study===study.study).reduce((v,e)=>v+e.delta,0),0);
    near(direct+indirect,study.contribution,tol,'canonical allocation preserves each study contribution');
  }
  near(c.varCDirect+c.varCIndirect+2*c.covCDirectCIndirect,c.variance);
  for(const p of c.paths) {
    assert.ok(p.weight>0); assert.equal(new Set(p.treatments).size,p.treatments.length);
    near(p.segments.reduce((s,e)=>s+e.delta,0),p.delta);
  }
}
function comparable(a,b,tol=1e-10) {
  for(const k of ['est','variance','wDirect','wIndirect','CDirect','CIndirect','varCDirect','varCIndirect']) near(a[k],b[k],tol,k);
  for(const k of ['thetaDirect','thetaIndirect','varDirect','varIndirect']) {
    if(a[k]===null || b[k]===null) assert.equal(a[k],b[k]); else near(a[k],b[k],tol,k);
  }
}

for(const f of ref.fixtures) {
  test(`${f.name}: both independent oracles, every target, Q and dfs`,()=>{
    const fit=CSP.fit(f.rows,options(f));
    for(const oracle of [ref.numpy[f.name],ref.r[f.name]]) {
      assert.deepEqual(fit.treatments,oracle.treatments);
      for(const [i,k] of ['net','het','inc'].entries()) {
        near(fit.Q[k].Q,oracle.Q[i],f.tolerance); assert.equal(fit.Q[k].df,oracle.df[i]);
        if(oracle.p) { if(oracle.p[i]===null) assert.equal(fit.Q[k].p,null); else near(fit.Q[k].p,oracle.p[i]); }
      }
      for(const c of oracle.contrasts) {
        const actual=fit.contrast(c.a,c.b); near(actual.est,c.est,f.tolerance); near(actual.variance,c.variance,f.tolerance);
        vector(actual.coefficients,c.coefficients,f.tolerance);
        const values=f.blocks.map(b=>actual.studyContributions.find(s=>s.study===b.id).contribution);
        vector(values,c.studyContributions,f.tolerance); invariants(actual,f.tolerance);
      }
    }
  });
  test(`${f.name}: netmeta common effect and design-aggregated signed hat contributions`,()=>{
    const net=ref.netmeta[f.name]; assert.ok(!net.error,net.error);
    const fit=CSP.fit(f.rows,options(f));
    for(const c of net.contrasts) {
      const actual=fit.contrast(c.a,c.b); near(actual.est,c.est,1e-8); near(actual.variance,c.variance,1e-8);
      const byDesign={};
      for(const [i,b] of f.blocks.entries()) {
        const st=actual.studyContributions.find(s=>s.study===b.id), key=JSON.stringify(st.design);
        byDesign[key]??={csp:0,net:0}; byDesign[key].csp+=st.contribution; byDesign[key].net+=c.studyContributions[i];
      }
      for(const d of Object.values(byDesign)) near(d.csp,d.net,1e-8);
      // Different direct-share constructions are recorded, not forced to agree.
      assert.ok(c.propDirect>=0 && c.propDirect<=1+1e-8);
    }
  });
  test(`${f.name}: inferred versus explicit covariance, every pair`,()=>{
    const a=CSP.fit(f.rows), b=CSP.fit(f.rows,options(f));
    for(const [x,y] of pairs(f)) comparable(a.contrast(x,y),b.contrast(x,y),f.tolerance);
  });
  test(`${f.name}: netsplit variance-ratio definition and netcontrib comparisons`,t=>{
    const fit=CSP.fit(f.rows,options(f)),net=ref.netmeta[f.name],key=(a,b)=>JSON.stringify([a,b].sort());
    let agree=0, differ=0;const maxima={shortestpath:0,randomwalk:0,shortestStudyDesign:0};
    for(const c of net.contrasts) {
      const g=fit.contrast(c.a,c.b), directPrecision=f.rows.filter(r=>key(r.t1,r.t2)===key(c.a,c.b)).reduce((s,r)=>s+1/(r.se*r.se),0);
      near(c.propDirect,c.variance*directPrecision,1e-8,'netsplit prop.common = variance ratio');
      if(Math.abs(g.wDirect-c.propDirect)<=1e-8)agree++;else differ++;
      const edge={},study={};
      const add=(a,b,s,w)=>{edge[key(a,b)]=(edge[key(a,b)]||0)+w;study[s]=(study[s]||0)+w;};
      g.direct.forEach(e=>add(c.a,c.b,e.study,e.weight));g.paths.forEach(p=>p.segments.forEach(e=>add(e.from,e.to,e.study,p.weight/p.segments.length)));
      near(Object.values(edge).reduce((s,v)=>s+v,0),1);
      for(const method of ['shortestpath','randomwalk']) {
        const nc=net.contributions[method];assert.ok(!nc.error,nc.error);
        const m=nc.comparison,i=m.rows.findIndex(row=>key(...row.split(':'))===key(c.a,c.b));assert.ok(i>=0);
        near(m.values[i].reduce((s,v)=>s+v,0),1,1e-8);
        m.cols.forEach((col,j)=>{maxima[method]=Math.max(maxima[method],Math.abs((edge[key(...col.split(':'))]||0)-m.values[i][j]));});
        if(nc.study) {
          const nd={},cd={};
          for(const row of nc.study.filter(row=>key(...row.comparison.split(':'))===key(c.a,c.b))) {
            const s=g.studyContributions.find(s=>s.study===row.study),k=JSON.stringify(s.design);nd[k]=(nd[k]||0)+row.contribution;
          }
          for(const s of g.studyContributions){const k=JSON.stringify(s.design);cd[k]=(cd[k]||0)+(study[s.study]||0);}
          near(Object.values(nd).reduce((s,v)=>s+v,0),1,1e-8);
          Object.keys(cd).forEach(k=>{maxima.shortestStudyDesign=Math.max(maxima.shortestStudyDesign,Math.abs(cd[k]-(nd[k]||0)));});
        } else if(method==='shortestpath')assert.match(nc.studyError,/no rows to aggregate/);
      }
      // For redundant multi-arm rows the two coefficient representations may
      // differ in a study's cycle/null space, while all node balances agree.
      for(const s of g.studyContributions)for(const treatment of s.design) {
        let balance=0;
        for(const i of s.rowIndices){const r=f.rows[i],delta=g.coefficients[i]-c.hatCoefficients[i];balance+=(r.t1===treatment?1:r.t2===treatment?-1:0)*delta;}
        near(balance,0,1e-8,'hat coefficient difference lies in study cycle space');
      }
    }
    if(f.blocks.every(b=>b.indices.length===1))assert.equal(differ,0);
    t.diagnostic(JSON.stringify({fixture:f.name,directAgreement:agree,directDifferences:differ,maxContributionDifference:maxima}));
  });
  test(`${f.name}: reduced versus full representation of every study`,()=>{
    const reduced=[],covariances={};
    for(const block of f.blocks) {
      const rows=block.indices.map(i=>f.rows[i]), arms=[...new Set(rows.flatMap(r=>[r.t1,r.t2]))].sort();
      const ix=rows.map((r,i)=>r.t1===arms[0]||r.t2===arms[0]?i:-1).filter(i=>i>=0);
      reduced.push(...ix.map(i=>rows[i])); covariances[block.id]=ix.map(i=>ix.map(j=>f.covariances[block.id][i][j]));
    }
    const a=CSP.fit(f.rows,options(f)),b=CSP.fit(reduced,{covariances});
    for(const [x,y] of pairs(f)) {
      const aa=a.contrast(x,y),bb=b.contrast(x,y); comparable(aa,bb,f.tolerance);
      for(const s of aa.studyContributions) {const t=bb.studyContributions.find(t=>t.study===s.study);near(s.contribution,t.contribution,f.tolerance);vector(s.fullCoefficients,t.fullCoefficients,f.tolerance);}
    }
    for(const k of ['net','het','inc']) {near(a.Q[k].Q,b.Q[k].Q,f.tolerance); assert.equal(a.Q[k].df,b.Q[k].df);}
  });
  test(`${f.name}: row/study order and signed t1/t2 flips`,()=>{
    const permutation=f.rows.map((_,i)=>i).reverse(), rows=permutation.map((i,j)=>j%2 ? {...f.rows[i],t1:f.rows[i].t2,t2:f.rows[i].t1,est:-f.rows[i].est}: {...f.rows[i]});
    const covariances={};
    for(const block of f.blocks) {
      const ix=permutation.map((old,j)=>({old,j})).filter(x=>block.indices.includes(x.old));
      covariances[block.id]=ix.map(x=>ix.map(y=>f.covariances[block.id][block.indices.indexOf(x.old)][block.indices.indexOf(y.old)]*(x.j%2?-1:1)*(y.j%2?-1:1)));
    }
    const a=CSP.fit(f.rows,options(f)),b=CSP.fit(rows,{covariances});
    for(const [x,y] of pairs(f)) {
      const aa=a.contrast(x,y),bb=b.contrast(x,y); comparable(aa,bb,f.tolerance);
      bb.coefficients.forEach((p,j)=>near(p*(j%2?-1:1),aa.coefficients[permutation[j]],f.tolerance));
    }
  });
  test(`${f.name}: reference, nontrivial basis, relabelling, reverse target`,()=>{
    const a=CSP.fit(f.rows,options(f)), ts=a.treatments, n=ts.length-1;
    const basis=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>i===j?1:j===i+1?.2:0));
    const b=CSP.fit(f.rows,{...options(f),ref:ts.at(-1),basis});
    const map=Object.fromEntries(ts.map((t,i)=>[t,`label_${String(ts.length-i).padStart(2,'0')}`]));
    const c=CSP.fit(f.rows.map(r=>({...r,t1:map[r.t1],t2:map[r.t2]})),options(f));
    for(const [x,y] of pairs(f)) {
      const aa=a.contrast(x,y); comparable(aa,b.contrast(x,y),f.tolerance); comparable(aa,c.contrast(map[x],map[y]),f.tolerance);
      const rev=a.contrast(y,x); near(rev.est,-aa.est,f.tolerance);near(rev.variance,aa.variance,f.tolerance);near(rev.wDirect,aa.wDirect,f.tolerance);
    }
  });
  test(`${f.name}: outcome scaling and covariance scaling`,()=>{
    const a=CSP.fit(f.rows,options(f));
    for(const scale of [0.01,-3]) {
      const covariances=Object.fromEntries(Object.entries(f.covariances).map(([k,v])=>[k,v.map(r=>r.map(x=>x*scale*scale))]));
      const b=CSP.fit(f.rows.map(r=>({...r,est:r.est*scale,se:r.se*Math.abs(scale)})),{covariances});
      for(const [x,y] of pairs(f)) {const aa=a.contrast(x,y),bb=b.contrast(x,y);near(bb.est/scale,aa.est,f.tolerance);near(bb.variance/(scale*scale),aa.variance,f.tolerance);near(bb.wDirect,aa.wDirect,f.tolerance);vector(bb.coefficients,aa.coefficients,f.tolerance);}
      near(a.Q.net.Q,b.Q.net.Q,f.tolerance);
    }
  });
}

test('paper worked example, hand-derived reduced and full coefficients and decomposition',()=>{
  // Local ABC C=[[2,1],[1,2]], C^-1=(1/3)[[2,-1],[-1,2]].
  // AB2 and AC3 add diag(1/2,1/2), so I=(1/6)[[7,-2],[-2,7]].
  // I^-1=(2/15)[[7,2],[2,7]]; I^-1*(-1,1)=(-2/3,2/3).
  // Multiply study precisions by u: reduced p=(-2/3,2/3,-1/3,1/3).
  // F=[[1,0],[0,1],[-1,1]]; F+ ' p_b=(-2/9,2/9,4/9).
  // d'u=4/3. p'y=(-2+4-2+1)/3=1/3.
  // D p_full=(0,2/3,-2/3): ABC contributes 2/3 directly on B->C.
  // Remaining flow: (1/3) B->A from AB2, then A->C from AC3.
  // Cdir=2/3; Cind=-1/3; theta_dir=1, theta_ind=-1.
  // Var(dir)=Var(AC1-AB1)=2+2-2=2; Var(ind)=2+2=4.
  // beta=(4/3,5/3); ABC residual=(-1/3,1/3), quadratic=2/9.
  // AB2 residual=2/3 and AC3=-2/3, each quadratic=2/9.
  // Qnet=2/3; each design observed once: Qhet=0. rankV=4,
  // pD=2+1+1=4, T-1=2: dfs=(2,0,2), Qinc=2/3.
  // Chi-square_2 survival is exp(-Q/2)=exp(-1/3).
  const f=fixture('paper'),fit=CSP.fit(f.rows),c=fit.contrast('B','C');
  near(c.est,1/3);near(c.variance,4/3);vector(c.coefficients,[-2/9,2/9,4/9,-1/3,1/3]);
  near(c.wDirect,2/3);near(c.wIndirect,1/3);near(c.thetaDirect,1);near(c.thetaIndirect,-1);near(c.varDirect,2);near(c.varIndirect,4);
  assert.equal(c.paths.length,1);assert.deepEqual(c.paths[0].treatments,['B','A','C']);assert.deepEqual(c.paths[0].segments.map(e=>e.study),['s2','s3']);
  vector(['net','het','inc'].map(k=>fit.Q[k].Q),[2/3,0,2/3]);assert.deepEqual(['net','het','inc'].map(k=>fit.Q[k].df),[2,0,2]);near(fit.Q.net.p,Math.exp(-1/3));assert.equal(fit.Q.het.p,null);
  const rows=f.rows.filter((_,i)=>i!==2), r=CSP.fit(rows,{covariances:{s1:[[2,1],[1,2]]}}).contrast('B','C');
  vector(r.coefficients,[-2/3,2/3,-1/3,1/3]);
});

test('T=2 equals inverse-variance pooling and Cochran Q',()=>{
  const f=fixture('two_treatment'),w=f.rows.map(r=>1/(r.se*r.se)), sw=w.reduce((a,b)=>a+b),mean=w.reduce((s,x,i)=>s+x*f.rows[i].est,0)/sw;
  const q=w.reduce((s,x,i)=>s+x*(f.rows[i].est-mean)**2,0), fit=CSP.fit(f.rows),c=fit.contrast('A','B');
  near(c.est,mean);near(c.variance,1/sw);near(fit.Q.net.Q,q);near(fit.Q.het.Q,q);near(fit.Q.inc.Q,0);assert.equal(fit.Q.inc.df,0);assert.equal(fit.Q.inc.p,null);assert.equal(c.thetaIndirect,null);
});

test('upper-tail regularised gamma matches 88 R pchisq evaluations',()=>{
  assert.equal(ref.gamma.length,88);for(const x of ref.gamma)near(CSP.chiSquareUpper(x.q,x.df),x.p,1e-10);
  assert.equal(CSP.chiSquareUpper(3,0),null);assert.ok(CSP.chiSquareUpper(100,2)>0);
});

test('conditional RE: caller tau2 and supplied V(tau2) agree; no Q p-values',()=>{
  const f=fixture('paper'),tau2=.7;
  const a=CSP.fit(f.rows,{...options(f),model:'re',tau2});
  const covariances=clone(f.covariances);
  // Incidence row inner products times tau2/2: each arm gets tau2/2.
  for(const block of f.blocks) {
    const rr=block.indices.map(i=>f.rows[i]);
    rr.forEach((r,i)=>rr.forEach((s,j)=>{covariances[block.id][i][j]+=tau2/2*((r.t1===s.t1?1:0)+(r.t2===s.t2?1:0)-(r.t1===s.t2?1:0)-(r.t2===s.t1?1:0));}));
  }
  const rows=f.rows.map(r=>({...r,se:Math.sqrt(r.se*r.se+tau2)})), b=CSP.fit(rows,{model:'re',covariances});
  comparable(a.contrast('B','C'),b.contrast('B','C'));
  for(const k of ['net','het','inc']) {assert.equal(a.Q[k].p,null);assert.match(a.Q[k].status,/Conditional/);}
  assert.match(a.warnings.join(' '),/uncertainty/);
});

test('prototype-like and punctuation labels are ordinary labels',()=>{
  const f=fixture('paper'), mapping={A:'__proto__',B:'constructor',C:'a:b|c'}, cov=Object.create(null);cov.__proto__=[[2,1, -1],[1,2,1],[-1,1,2]];
  const rows=f.rows.map(r=>({...r,study:r.study==='s1'?'__proto__':r.study,t1:mapping[r.t1],t2:mapping[r.t2]}));
  const c=CSP.fit(rows,{covariances:cov}).contrast('constructor','a:b|c');near(c.est,1/3);near(c.wDirect,2/3);
  near(CSP.fit(rows).contrast('constructor','a:b|c').est,1/3);
});

const valid=[{study:'s',t1:'A',t2:'B',est:1,se:1}];
const invalidCases=[
  ['non-array',null,{}],['empty',[],{}],['one treatment',[{...valid[0],t2:'A'}],{}],
  ['bad covariance option',valid,{covariances:7}],
  ['partial conditional covariance',fixture('paper').rows,{model:'re',covariances:{s2:[[2]]}}],
  ['NaN',[{...valid[0],est:NaN}],{}],['infinite se',[{...valid[0],se:Infinity}],{}],['zero se',[{...valid[0],se:0}],{}],['negative se',[{...valid[0],se:-1}],{}],['string estimate',[{...valid[0],est:'1'}],{}],
  ['disconnected',[...valid,{study:'s2',t1:'C',t2:'D',est:0,se:1}],{}],
  ['duplicate',[...valid,...valid],{}],['missing label',[{...valid[0],study:null}],{}],
  ['reduced covariance unidentified',[...valid,{study:'s',t1:'A',t2:'C',est:2,se:1}],{}],
  ['bad diagonal',valid,{covariances:{s:[[2]]}}],['bad dimensions',valid,{covariances:{s:[[1,0]]}}],['nonfinite covariance',valid,{covariances:{s:[[NaN]]}}],
  ['unknown reference',valid,{ref:'Z'}],['singular basis',valid,{basis:[[0]]}],['unknown model',valid,{model:'random'}],['negative tau2',valid,{model:'re',tau2:-1}],['unlabelled tau2',valid,{tau2:1}],['unspecified conditional covariance',valid,{model:'re'}],
  ['incoherent effects',fixture('paper').rows.map((r,i)=>i===2?{...r,est:9}:r),{}],
  ['nonsingular full covariance',fixture('paper').rows,{covariances:{s1:[[2,0,0],[0,2,0],[0,0,2]]}}],
  ['asymmetric covariance',fixture('paper').rows,{covariances:{s1:[[2,1,-1],[0,2,1],[-1,1,2]]}}],
  ['indefinite reduced covariance',[...valid,{study:'s',t1:'A',t2:'C',est:2,se:1}],{covariances:{s:[[1,2],[2,1]]}}],
  ['negative inferred arm variance',[{study:'s',t1:'A',t2:'B',est:1,se:1},{study:'s',t1:'A',t2:'C',est:2,se:1},{study:'s',t1:'B',t2:'C',est:1,se:2}],{}]
];
for(const [name,rows,opts] of invalidCases)test(`refusal: ${name}`,()=>assert.throws(()=>CSP.fit(rows,opts),RangeError));
test('refusal: invalid target and degrees of freedom',()=>{
  const fit=CSP.fit(valid);assert.throws(()=>fit.contrast('A','A'),RangeError);assert.throws(()=>fit.contrast('A','Z'),RangeError);
  for(const df of [-1,.5,NaN,Infinity])assert.throws(()=>CSP.chiSquareUpper(1,df),RangeError);
  assert.throws(()=>CSP.chiSquareUpper(-1,2),RangeError);
});

test('coherent SPD covariance with residual circulation: fit exists, canonical split refuses',()=>{
  const rows=[{study:'s1',t1:'A',t2:'B',est:1,se:1},{study:'s1',t1:'A',t2:'C',est:2,se:1},{study:'s2',t1:'A',t2:'B',est:3,se:1},{study:'s3',t1:'B',t2:'C',est:1,se:1}];
  const fit=CSP.fit(rows,{covariances:{s1:[[1,-.9],[-.9,1]]}});
  assert.ok(Number.isFinite(fit.thetaNMA[0][2]));
  assert.throws(()=>fit.contrast('A','C'),/residual circulation/);
});

test('UMD global/AMD/CommonJS contract without DOM; no modern syntax in source',()=>{
  // VM is a module-loader test, not a real-browser test.
  const context={};vm.runInNewContext(source,context);near(context.AlmNmaContrastProjection.fit(valid).contrast('A','B').est,1);
  let amd;const define=(deps,factory)=>{amd=factory();};define.amd=true;vm.runInNewContext(source,{define});near(amd.fit(valid).contrast('A','B').est,1);
  assert.doesNotMatch(source,/\b(?:const|let|class)\b|=>|\.fill\(/);
});

function performanceRows(t,s) {
  return Array.from({length:s},(_,i)=>{const a=i<t-1?0:i%t,b=i<t-1?i+1:(a+1+(i*7)%(t-1))%t;return {study:`s${i}`,t1:`T${a}`,t2:`T${b}`,est:Math.sin(i),se:1+(i%5)/10};});
}
for(const [t,s] of [[20,60],[50,200]])test(`performance: ${t} treatments, ${s} studies; fit and every pair`,()=>{
  // Charge the module's CPU work, excluding the deliberately exhaustive
  // reconstruction assertions and delays caused by other processes.
  const start=performance.now();let cpuStart=process.cpuUsage();
  const fit=CSP.fit(performanceRows(t,s));let elapsed=process.cpuUsage(cpuStart),cpu=elapsed.user+elapsed.system,targets=0;
  for(let i=0;i<t;i++)for(let j=i+1;j<t;j++){
    cpuStart=process.cpuUsage();const c=fit.contrast(fit.treatments[i],fit.treatments[j]);elapsed=process.cpuUsage(cpuStart);cpu+=elapsed.user+elapsed.system;
    invariants(c);targets++;
  }
  const ms=performance.now()-start;console.log(`CSP benchmark ${t}/${s}: ${targets} targets, ${(cpu/1000).toFixed(1)} ms module CPU, ${ms.toFixed(1)} ms wall including assertions`);assert.ok(cpu/1000<10000,`${cpu/1000} ms module CPU`);
});

// Independent adversarial review: new invented fixtures, dense full-space
// NumPy oracle with an orthonormal sum-zero basis and explicit design Z.
const review=JSON.parse(readFileSync(new URL('../../../../validation/nma-contrast-projection/review-reference.json',import.meta.url),'utf8'));
function deepFreeze(x) {if(x&&typeof x==='object'){Object.values(x).forEach(deepFreeze);Object.freeze(x);}return x;}
for(const f of review.fixtures)test(`review: ${f.name}, independent projection and Q`,()=>{
  deepFreeze(f.rows);deepFreeze(f.options);
  const fit=CSP.fit(f.rows,f.options),ids=Object.keys(f.options.covariances);
  assert.equal(fit.Q.rankV,f.expected.rankV);assert.equal(fit.Q.pD,f.expected.pD);
  for(const [i,k] of ['net','het','inc'].entries()) {near(fit.Q[k].Q,f.expected.Q[i]);assert.equal(fit.Q[k].df,f.expected.df[i]);}
  for(const e of f.expected.targets) {
    const c=fit.contrast(e.a,e.b);
    for(const k of ['est','variance','wDirect'])near(c[k],e[k]);
    vector(c.coefficients,e.coefficients);
    ids.forEach((id,i)=>near(c.studyContributions.find(s=>s.study===id).contribution,e.contributions[i]));
    invariants(c);assert.deepEqual(c,fit.contrast(e.a,e.b));
  }
  if(['review_tree','review_multiarm_star','review_two'].includes(f.name)){assert.equal(fit.Q.inc.df,0);assert.equal(fit.Q.inc.p,null);near(fit.Q.inc.Q,0);}
});
for(const scale of [1e-6,1e6])for(const outcomes of [false,true])for(const explicit of [false,true])test(`review: scale ${scale}, outcomes ${outcomes}, explicit ${explicit}`,()=>{
  const f=review.fixtures.find(f=>f.name==='review_repeat_design');
  const rows=f.rows.map(r=>({...r,se:r.se*scale,est:r.est*(outcomes?scale:1)}));
  const options=explicit?{covariances:Object.fromEntries(Object.entries(f.options.covariances).map(([id,C])=>[id,C.map(r=>r.map(x=>x*scale**2))]))}:{};
  const fit=CSP.fit(deepFreeze(rows),deepFreeze(options));
  for(const e of f.expected.targets) {
    const c=fit.contrast(e.a,e.b);
    near(c.est/(outcomes?scale:1),e.est);near(c.variance/scale**2,e.variance);near(c.wDirect,e.wDirect);vector(c.coefficients,e.coefficients);
    near((c.CDirect+c.CIndirect)/(outcomes?scale:1),e.est);
    near((c.varCDirect+c.varCIndirect+2*c.covCDirectCIndirect)/scale**2,e.variance);
  }
  for(const [i,k] of ['net','het','inc'].entries())near(fit.Q[k].Q*(outcomes?1:scale**2),f.expected.Q[i]);
});
for(const gap of [1e-4,1e-6,1e-8,1e-10,1e-12,1e-14,0])test(`review: near-singular reduced covariance gap ${gap}`,()=>{
  const rows=[{study:'corr',t1:'A',t2:'B',est:.4,se:1},{study:'corr',t1:'A',t2:'C',est:1.2,se:1},{study:'bc',t1:'B',t2:'C',est:-.3,se:.7}];
  const options={covariances:{corr:[[1,1-gap],[1-gap,1]]}};
  if(gap<=1e-8) {assert.throws(()=>CSP.fit(rows,options),/ill-conditioned/i);return;}
  const c=CSP.fit(rows,options).contrast('B','C');
  const v=2*gap,weight=.49/(.49+v);
  near(c.est,weight*.8+(1-weight)*(-.3),1e-8);
  near(c.variance/(v*.49/(.49+v)),1,1e-8);invariants(c,1e-9);
});
test('review: positive correlation cycle exposes GLS without invented percentages',()=>{
  const rows=[{study:'adj',t1:'A',t2:'B',est:.4,se:1},{study:'adj',t1:'A',t2:'C',est:1.1,se:2},{study:'ab',t1:'A',t2:'B',est:1.3,se:1},{study:'bc',t1:'B',t2:'C',est:-.2,se:1}];
  const fit=CSP.fit(deepFreeze(rows),deepFreeze({covariances:{adj:[[1,1.5],[1.5,4]]}}));
  assert.throws(()=>fit.contrast('A','B'),e=>{
    assert.ok(e instanceof RangeError);assert.equal(e.code,'CSP_RESIDUAL_CIRCULATION');
    assert.match(e.message,/Do not discard cycles/);
    near(e.projection.est,17.3/23);near(e.projection.variance,11/23);
    vector(e.projection.coefficients,[14/23,-2/23,11/23,2/23]);
    assert.equal(e.residualEdges.length,2);e.residualEdges.forEach(x=>near(x.weight,2/23));
    near(e.residualEdges.reduce((s,x)=>s+x.weight*x.delta,0),-1.8/23);
    assert.equal(e.projection.wDirect,undefined);return true;
  });
  // The standard RE addition preserves this non-arm-based counterexample at
  // small tau2, and becomes arm-based once all implied arm variances are >=0.
  assert.throws(()=>CSP.fit(rows,{model:'re',tau2:.2,covariances:{adj:[[1,1.5],[1.5,4]]}}).contrast('A','B'),/residual circulation/);
  invariants(CSP.fit(rows,{model:'re',tau2:1.2,covariances:{adj:[[1,1.5],[1.5,4]]}}).contrast('A','B'));
});
test('review: mixed SE scales in one multi-arm star and prototype IDs',()=>{
  const rows=[],covariances=Object.create(null);
  for(const [id,arms,scale,means] of [['__proto__',['A','B','C'],1e-6,[0,.3,-.7]],['constructor',['A','D','E'],1e6,[0,1.2,2.4]]]) {
    rows.push({study:id,t1:arms[0],t2:arms[1],est:means[1],se:Math.sqrt(2)*scale},{study:id,t1:arms[0],t2:arms[2],est:means[2],se:Math.sqrt(2)*scale});
    covariances[id]=[[2*scale**2,scale**2],[scale**2,2*scale**2]];
  }
  const c=CSP.fit(deepFreeze(rows),deepFreeze({covariances})).contrast('B','E');
  near(c.est,2.1);near(c.variance/2e12,1);near(c.wDirect,0);near(c.wIndirect,1);
});
test('review: 4805 independently rerun R chi-square tails, df 1..600',()=>{
  const rows=readFileSync(new URL('../../../../validation/nma-contrast-projection/review-gamma.csv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1);
  assert.equal(rows.length,4805);
  for(const row of rows) {
    const [df,q,p]=row.split(',').map(Number),actual=CSP.chiSquareUpper(q,df);
    near(actual,p,1e-10);
    if(p>=1e-300)near(actual/p,1,1e-10);else assert.ok(actual<1e-298);
  }
  for(const q of [0,1,1e12])assert.equal(CSP.chiSquareUpper(q,0),null);
});
test('review: rerun netmeta reproduces all 12 definitional differences',()=>{
  const independent=JSON.parse(readFileSync(new URL('../../../../validation/nma-contrast-projection/review-definitions.json',import.meta.url),'utf8'));
  const lines=readFileSync(new URL('../../../../validation/nma-contrast-projection/review-netmeta-output.csv',import.meta.url),'utf8').trim().replaceAll('"','').split(/\r?\n/);
  const [header,...data]=lines.map(s=>s.split(','));let differences=0;
  assert.equal(data.length,217);
  for(const values of data) {
    const r=Object.fromEntries(header.map((k,i)=>[k,values[i]])),isOld=r.fixture.startsWith('old_');
    const f=isOld?fixture(r.fixture.slice(4)):review.fixtures.find(f=>f.name===r.fixture),opts=isOld?options(f):f.options;
    const c=CSP.fit(f.rows,opts).contrast(r.a,r.b);
    if(isOld)near(c.wDirect,independent[f.name].find(x=>x.a===r.a&&x.b===r.b).wDirect,1e-8);
    near(c.est,+(opts.model==='re'?r.reEst:r.est),1e-8);near(c.variance,+(opts.model==='re'?r.reVariance:r.variance),1e-8);
    const precision=f.rows.filter(x=>(x.t1===r.a&&x.t2===r.b)||(x.t2===r.a&&x.t1===r.b)).reduce((s,x)=>s+1/x.se**2,0);
    near(+r.prop,(+r.variance)*precision,1e-8);
    if(isOld&&Math.abs(c.wDirect-(+r.prop))>1e-8)differences++;
  }
  assert.equal(differences,12);
});
