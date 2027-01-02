// Offline adversarial harness. Inputs/expected answers come from independent
// NumPy and installed R, never from the production module. No network calls.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
const require=createRequire(import.meta.url);
const CSP=require('../../shared/nma-contrast-projection.js');
const here=path.dirname(fileURLToPath(import.meta.url));
const scratch=path.resolve(here,'../../.codex-scratch/csp-independent-v2');
const read=name=>JSON.parse(fs.readFileSync(path.join(here,name),'utf8'));
const fresh=read('review-reference.json');
const old=read('reference.json');
const definitions=read('review-definitions.json');
const report={fixtures:[],numerics:[],sweep:{},netmeta:{},gamma:{},seed:fresh.seed};
const near=(a,b,tol=1e-9)=>{if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>tol*Math.max(1,Math.abs(b)))throw Error(`${a} != ${b}`);};
const freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
function check(c) {
  near(c.wDirect+c.wIndirect,1,1e-10);
  near(c.CDirect+c.CIndirect,c.est,1e-10);
  near(c.direct.reduce((s,x)=>s+x.weight*x.delta,0),c.CDirect);
  near(c.paths.reduce((s,x)=>s+x.weight*x.delta,0),c.CIndirect);
  near(c.varCDirect+c.varCIndirect+2*c.covCDirectCIndirect,c.variance);
  for(const s of c.studyContributions) {
    const d=c.direct.filter(x=>x.study===s.study).reduce((z,x)=>z+x.weight*x.delta,0);
    const i=c.paths.reduce((z,p)=>z+p.weight*p.segments.filter(x=>x.study===s.study).reduce((v,x)=>v+x.delta,0),0);
    near(d+i,s.contribution);
  }
}
for(const f of fresh.fixtures) {
  const r={name:f.name,targets:0,maxError:0};
  try {
    freeze(f.rows);freeze(f.options);
    const fit=CSP.fit(f.rows,f.options);
    for(const [i,k] of ['net','het','inc'].entries()) {
      near(fit.Q[k].Q,f.expected.Q[i]);
      if(fit.Q[k].df!==f.expected.df[i])throw Error('df');
    }
    for(const e of f.expected.targets) {
      const c=fit.contrast(e.a,e.b);
      for(const k of ['est','variance','wDirect']) {near(c[k],e[k]);r.maxError=Math.max(r.maxError,Math.abs(c[k]-e[k]));}
      c.coefficients.forEach((v,i)=>{near(v,e.coefficients[i]);r.maxError=Math.max(r.maxError,Math.abs(v-e.coefficients[i]));});
      check(c);r.targets++;
      if(JSON.stringify(c)!==JSON.stringify(fit.contrast(e.a,e.b)))throw Error('repeat nondeterminism');
    }
    r.pass=true;
  } catch(e) {r.error=e.message;}
  report.fixtures.push(r);
}
function numeric(name,fn,refusal=false) {try{report.numerics.push({name,pass:!refusal,...fn()});}catch(e){report.numerics.push({name,pass:refusal&&/ill-conditioned/i.test(e.message),expectedRefusal:refusal,error:e.message});}}
const base=fresh.fixtures[3];
for(const scale of [1e-6,1e6]) for(const outcomes of [false,true]) for(const explicit of [false,true]) {
  numeric(`scale=${scale}, outcomes=${outcomes}, explicit=${explicit}`,()=>{
    const rows=base.rows.map(r=>({...r,se:r.se*scale,est:r.est*(outcomes?scale:1)}));
    const opts=explicit?{covariances:Object.fromEntries(Object.entries(base.options.covariances).map(([k,C])=>[k,C.map(r=>r.map(v=>v*scale**2))]))}:{};
    const f=CSP.fit(rows,opts);
    for(const e of base.expected.targets){const c=f.contrast(e.a,e.b);near(c.est/(outcomes?scale:1),e.est);near(c.variance/scale**2,e.variance);near(c.wDirect,e.wDirect);}
    return {};
  });
}
for(const delta of [1e-4,1e-6,1e-8,1e-10,1e-12,1e-14,0]) numeric(`correlation=1-${delta}`,()=>{
  const rows=[{study:'corr',t1:'A',t2:'B',est:.4,se:1},{study:'corr',t1:'A',t2:'C',est:1.2,se:1},{study:'bc',t1:'B',t2:'C',est:-.3,se:.7}];
  const fit=CSP.fit(rows,{covariances:{corr:[[1,1-delta],[1-delta,1]]}});
  const c=fit.contrast('B','C');
  const v=2*delta, w=.49/(.49+v), est=w*.8+(1-w)*(-.3), variance=v*.49/(.49+v);
  near(c.est,est,1e-8);near(c.variance,variance,1e-8);check(c);
  return {estimateError:Math.abs(c.est-est),varianceError:Math.abs(c.variance-variance)};
},delta<=1e-8);
numeric('mixed SE 1e-6 and 1e6, T=2',()=>{
  const c=CSP.fit([{study:'tiny',t1:'X',t2:'Y',est:.7,se:1e-6},{study:'huge',t1:'X',t2:'Y',est:4,se:1e6}]).contrast('X','Y');
  near(c.est,.7);near(c.variance/1e-12,1);return {};
});
numeric('prototype study IDs + deep freeze',()=>{
  const rows=structuredClone(fresh.fixtures[0].rows);
  const ids=[...new Set(rows.map(r=>r.study))],names=['__proto__','constructor','toString'];
  const cov=Object.fromEntries(Object.entries(fresh.fixtures[0].options.covariances).map(([k,v])=>[names[ids.indexOf(k)],v]));
  rows.forEach(r=>{r.study=names[ids.indexOf(r.study)];});
  freeze(rows);freeze(cov);const fit=CSP.fit(rows,{covariances:cov});check(fit.contrast('A','C'));return {};
});
const signature=(c,map=t=>t)=>JSON.stringify(c.paths.map(p=>p.segments.map(e=>[map(e.from),map(e.to),e.study])).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
for(const f of JSON.parse(fs.readFileSync(path.join(scratch,'sweep.json'),'utf8'))) {
  const kind=f.name.split('_')[0], r=report.sweep[kind]??={networks:0,targets:0,success:0,circulation:0,otherErrors:{},networksWithCirculation:0,maxDirectChange:0,pathChanges:0,compared:0};
  r.networks++;
  let circ=false,fit,rev;
  try {
    fit=CSP.fit(f.rows,f.options);
    const labels=fit.treatments, mapping=Object.fromEntries(labels.map((t,i)=>[t,labels.at(-1-i)]));
    rev=CSP.fit(f.rows.map(x=>({...x,t1:mapping[x.t1],t2:mapping[x.t2]})),f.options);
    for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++) {
      r.targets++;
      try {
        const c=fit.contrast(labels[i],labels[j]);check(c);r.success++;
        const alt=rev.contrast(mapping[labels[i]],mapping[labels[j]]);check(alt);r.compared++;
        r.maxDirectChange=Math.max(r.maxDirectChange,Math.abs(c.wDirect-alt.wDirect));
        if(signature(c)!==signature(alt,t=>mapping[t]))r.pathChanges++;
      } catch(e) {
        if(/residual circulation/.test(e.message)){r.circulation++;circ=true;if(!r.example)r.example={name:f.name,a:labels[i],b:labels[j]};}
        else r.otherErrors[e.message]=(r.otherErrors[e.message]??0)+1;
      }
    }
  } catch(e) {r.otherErrors[e.message]=(r.otherErrors[e.message]??0)+1;}
  if(circ)r.networksWithCirculation++;
}
function csv(name) {
  const [head,...lines]=fs.readFileSync(path.join(scratch,name),'utf8').trim().split(/\r?\n/).map(s=>s.replaceAll('"','').split(','));
  return lines.map(v=>Object.fromEntries(head.map((k,i)=>[k,v[i]])));
}
{
  const all=csv('netmeta-output.csv');let differences=[];let maxError=0,maxRatioError=0;
  for(const r of all) {
    const isOld=r.fixture.startsWith('old_'),f=isOld?old.fixtures.find(f=>f.name===r.fixture.slice(4)):fresh.fixtures.find(f=>f.name===r.fixture);
    const opts=isOld?{covariances:f.covariances}:f.options;
    const fit=CSP.fit(f.rows,opts),c=fit.contrast(r.a,r.b);
    if(isOld)near(c.wDirect,definitions[f.name].find(x=>x.a===r.a&&x.b===r.b).wDirect,1e-8);
    const v=+(opts.model==='re'?r.reVariance:r.variance),e=+(opts.model==='re'?r.reEst:r.est);
    maxError=Math.max(maxError,Math.abs(c.est-e),Math.abs(c.variance-v));near(c.est,e,1e-8);near(c.variance,v,1e-8);
    // FE prop is checked against a separate FE fit, even for the RE fixture.
    const fe=opts.model==='re'?CSP.fit(f.rows,{covariances:opts.covariances}).contrast(r.a,r.b):c;
    const precision=f.rows.filter(x=>[r.a,r.b].includes(x.t1)&&[r.a,r.b].includes(x.t2)).reduce((s,x)=>s+1/x.se**2,0);
    maxRatioError=Math.max(maxRatioError,Math.abs(+r.prop-(+r.variance)*precision));near(+r.prop,(+r.variance)*precision);
    if(isOld&&Math.abs(fe.wDirect-(+r.prop))>1e-8)differences.push({fixture:r.fixture.slice(4),a:r.a,b:r.b,canonical:fe.wDirect,netsplit:+r.prop});
  }
  report.netmeta={targets:all.length,maxError,maxRatioError,oldDifferences:differences};
}
{
  const values=csv('gamma.csv');let maxAbsolute=0,maxRelative=0,worst;
  for(const r of values) {
    const actual=CSP.chiSquareUpper(+r.q,+r.df),expected=+r.p,err=Math.abs(actual-expected);
    maxAbsolute=Math.max(maxAbsolute,err);
    if(expected>=1e-300&&err/expected>maxRelative){maxRelative=err/expected;worst={df:+r.df,q:+r.q,actual,expected};}
  }
  report.gamma={points:values.length,maxAbsolute,maxRelative,worst,df0:CSP.chiSquareUpper(7,0)};
}
numeric('50 treatments, 200 studies, new multiarm network',()=>{
  const rows=[];
  for(let k=0;k<200;k++) {
    const arms=k<49?[0,k+1]:[k%50,(k+7)%50,(k+19)%50];
    for(let i=0;i<arms.length;i++)for(let j=i+1;j<arms.length;j++)rows.push({study:`perf${k}`,t1:`T${arms[i]}`,t2:`T${arms[j]}`,est:Math.sin(arms[j]+k)-Math.sin(arms[i]+k),se:Math.sqrt(1+(arms[i]%4+arms[j]%4)/5)});
  }
  const start=performance.now(),fit=CSP.fit(rows);const fitMs=performance.now()-start;
  let targets=0;
  for(let i=0;i<50;i++)for(let j=i+1;j<50;j++){check(fit.contrast(fit.treatments[i],fit.treatments[j]));targets++;}
  return {fitMs,totalMs:performance.now()-start,targets,rows:rows.length};
});
fs.writeFileSync(path.join(scratch,process.argv[2]??'results.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
if(report.fixtures.some(r=>!r.pass)||report.numerics.some(r=>!r.pass)||Object.values(report.sweep).some(r=>Object.keys(r.otherErrors).length)||report.netmeta.oldDifferences.length!==12||report.gamma.maxAbsolute>1e-10||report.gamma.maxRelative>1e-10)process.exitCode=1;
