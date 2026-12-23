// Parts 1 to 3 of PROTOCOL.md. Run derive.R first.
//   node benchmark/beyond-r/living-anytime/run.mjs [paths=10000]
import {createRequire} from 'node:module';
import fs from 'node:fs';
const require=createRequire(import.meta.url), here=new URL('.',import.meta.url);
globalThis.AlmSequentialMA=require('../../../shared/sequential-ma.js'); globalThis.AlmAnytime=require('../../../shared/anytime-valid.js');
const M=globalThis.AlmMaCore=require('../../../shared/ma-core.js'), L=require('../../../shared/living-anytime.js');
const Z=globalThis.AlmSequentialMA._qnorm(0.975), PATHS=+process.argv[2]||10000, PRIMARY={logratio:0.5,smd:0.5,z:0.25};
const Q=[]; const tq=df=>Q[df]??(Q[df]=M._qt(0.975,df));
const side=(lo,hi)=>lo>0?1:hi<0?-1:0;
function hk(ys,vs){ const k=ys.length,t=M.tau2REML(ys,vs),t2=typeof t==='number'?t:t.tau2; let sw=0,sy=0; for(let i=0;i<k;i++){const w=1/(vs[i]+t2);sw+=w;sy+=w*ys[i];}
  const est=sy/sw; let q=0; for(let i=0;i<k;i++) q+=(ys[i]-est)**2/(vs[i]+t2); const se=Math.sqrt(Math.max(1,q/(k-1))/sw), h=tq(k-1)*se; return {lo:est-h,hi:est+h,est,sw,t2}; }

// Part 1
const D=JSON.parse(fs.readFileSync(new URL('datasets.json',here),'utf8')), names=Object.keys(D.eligible), table=[]; let maxDiff=0,compared=0,boundary=0; const noFit=[];
for(const n of names){ const e=D.eligible[n], rows=e.rows.map(r=>({label:r.label,date:r.date,y:r.yi,v:r.vi})), k=rows.length, final=side(e.metafor.finalLo,e.metafor.finalHi);
  const rec={dataset:n,scale:e.scale,k,final};
  const judge=(seq,first)=>{ if(!first) return null; const s=seq[first-1], rev=seq.slice(first).findIndex(x=>x!==s); return {at:first,label:rows[first-1].label,date:rows[first-1].date,reversedAt:rev<0?null:first+1+rev,unsupported:final!==s,notUpheld:rev>=0||final!==s}; };
  for(const [name,mult] of [['any',1],['any0',0],['any2',2]]){ const r=L.replay(rows,{tauCeiling:PRIMARY[e.scale]*mult,plannedStudies:10}); rec[name]=judge(r.looks.map(l=>side(l.any.lo,l.any.hi)),r.anytimeAlertAt);
    if(name==='any'){ const c=r.looks.map(l=>l.conv?l.conv.side:0); rec.conv=judge(c,r.conventionalAlertAt); rec.tauAll=Math.sqrt(e.metafor.tau2); rec.aboveCeiling=rec.tauAll>PRIMARY[e.scale]; rec.tiedDates=r.tiedDates;
      r.looks.forEach((l,i)=>{ if(!l.conv) return; if(!Number.isFinite(e.metafor.cumulLo[i])){ noFit.push(n+' at study '+(i+1)); return; } const scale=l.conv.se; const d=Math.max(Math.abs(l.conv.lo-e.metafor.cumulLo[i]),Math.abs(l.conv.hi-e.metafor.cumulHi[i]))/scale; compared++; maxDiff=Math.max(maxDiff,d); if(side(e.metafor.cumulLo[i],e.metafor.cumulHi[i])!==l.conv.side) boundary++; }); } }
  const h=rows.map((_,i)=>{ if(i<1) return 0; const s=rows.slice(0,i+1),x=hk(s.map(r=>r.y),s.map(r=>r.v)); return side(x.lo,x.hi); }); rec.convHK=judge(h,h.findIndex(x=>x)+1||null);
  table.push(rec); }
const N=table.length, count=f=>table.filter(f).length, S={};
for(const r of ['conv','convHK','any','any0','any2']) S[r]={alerted:count(t=>t[r]),reversed:count(t=>t[r]&&t[r].reversedAt),unsupported:count(t=>t[r]&&t[r].unsupported),notUpheld:count(t=>t[r]&&t[r].notUpheld),missed:count(t=>t.final!==0&&!t[r])};
const both=table.filter(t=>t.conv&&t.any), delay=both.map(t=>t.any.at-t.conv.at).sort((a,b)=>a-b);

// Part 2
function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const norm=u=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u()), K=20, A=globalThis.AlmAnytime;
function sim(theta,tau,seed){ const u=rng(seed), c={conv:0,convHK:0,any:0,any0:0,single:0}, at={conv:0,convHK:0,any:0,any0:0};
  for(let p=0;p<PATHS;p++){ const ys=[],vs=[],first={}; for(let k=1;k<=K;k++){ const se=0.1+0.4*u(); vs.push(se*se); ys.push(theta+norm(u)*Math.sqrt(se*se+tau*tau));
      if(k<2) continue; const f=hk(ys,vs); if(!first.conv&&Math.abs(f.est)*Math.sqrt(f.sw)>Z) first.conv=k; const h=f.lo>0||f.hi<0; if(!first.convHK&&h) first.convHK=k; if(k===K&&h) c.single++; }
    const rows=ys.map((y,i)=>({y,v:vs[i]})); for(const [n,ce] of [['any',0.5],['any0',0]]){ const s=A.sequence(A.cumulative(rows,ce*ce),{plannedInfo:10/(vs[0]+ce*ce)}); if(s.firstReject!==null) first[n]=s.firstReject+1; }
    for(const n of Object.keys(at)) if(first[n]){c[n]++;at[n]+=first[n];} }
  const o={theta,tau,seed}; for(const n of Object.keys(c)) o[n]={rate:c[n]/PATHS,mcse:Math.sqrt(c[n]/PATHS*(1-c[n]/PATHS)/PATHS),meanStudiesAtAlert:at[n]?at[n]/c[n]:null}; return o; }
const simulation=[[0,0,7101],[0,0.25,7102],[0,0.5,7103],[0,0.75,7104],[0.3,0.25,7105],[0.6,0.25,7106]].map(a=>sim(...a));

// Part 3: counts as stored in the rapidmeta-finerenone JAKI_AD_REVIEW.html page (see PROTOCOL.md)
const J=[['JADE MONO-1',2020,67,155,6,77],['JADE MONO-2',2020,59,155,7,78],['MEASURE-UP 1',2021,177,285,24,281],['MEASURE-UP 2',2021,147,282,13,278],['BREEZE-AD1',2020,21,125,12,249],['BREEZE-AD2',2020,17,123,11,244]]
  .map(([label,d,a,n1,c,n2])=>({label,date:''+d,y:Math.log(a*(n2-c)/(c*(n1-a))),v:1/a+1/(n1-a)+1/c+1/(n2-c)}));
const jr=L.replay(J,{tauCeiling:0.5,plannedStudies:10}), jak={looks:jr.looks.map(l=>({k:l.k,label:l.label,date:l.date,conv:l.conv&&[l.conv.lo,l.conv.hi],any:[l.any.lo,l.any.hi]})),alerts:jr.alerts,warnings:jr.warnings};

const res={versions:D.versions,datasetsInMetadat:D.datasetsInMetadat,datedCandidates:Object.keys(D.candidates).length,N,parity:{updatesCompared:compared,maxDifferenceInSE:maxDiff,differentConclusion:boundary,metaforReturnedNoFit:noFit},summary:S,
  bothAlerted:both.length,medianExtraStudies:delay.length?delay[Math.floor((delay.length-1)/2)]:null,anytimeEarlier:delay.filter(x=>x<0).length,aboveCeiling:count(t=>t.aboveCeiling),datasets:table,paths:PATHS,simulation,jak};
fs.writeFileSync(new URL('results.json',here),JSON.stringify(res,null,1)+'\n');
const pc=x=>(100*x).toFixed(1)+'%', name={conv:'Repeated conventional (REML, Wald)',convHK:'Repeated conventional (REML, Hartung-Knapp)',any:'Anytime-valid, primary ceiling',any0:'Anytime-valid, ceiling 0 (common effect)',any2:'Anytime-valid, twice the ceiling',single:'One Hartung-Knapp test after study 20'};
let md=`# Living replay: results\n\nGenerated by \`derive.R\` and \`run.mjs\`; definitions in PROTOCOL.md. R ${D.versions.R}, metafor ${D.versions.metafor}, metadat ${D.versions.metadat}.\n\n## Part 1. Real data\n\n${D.datasetsInMetadat} metadat items, ${res.datedCandidates} with dates, ${N} eligible.\n\n| Rule | Alerted | Reversed later | Not supported at the end | **Not upheld** | Missed |\n|---|---|---|---|---|---|\n`;
for(const r of Object.keys(S)) md+=`| ${name[r]} | ${S[r].alerted}/${N} | ${S[r].reversed} | ${S[r].unsupported} | **${S[r].notUpheld}/${N}** | ${S[r].missed} |\n`;
md+=`\nBoth primary rules alerted in ${both.length} datasets; the anytime-valid alert came a median of ${res.medianExtraStudies} studies later. REML tau from all studies is above the ceiling in ${res.aboveCeiling} of ${N}. The page's conventional interval matches metafor \`cumul()\` at ${compared} updates (largest difference ${maxDiff.toExponential(1)} standard errors; ${boundary} different conclusions). metafor's default REML iteration returned no fit at ${noFit.length} more (${noFit.join(', ')}); with a smaller step (stepadj = 0.5) it gives the page's value.\n\n| Dataset | k | First conventional alert | Upheld? | First anytime-valid alert | Upheld? | Final interval excludes no effect |\n|---|---|---|---|---|---|---|\n`;
const w=a=>a?`study ${a.at} (${a.date})`:'none', up=a=>!a?'':a.notUpheld?'no'+(a.reversedAt?`, reversed at study ${a.reversedAt}`:''):'yes';
for(const t of table) md+=`| ${t.dataset} | ${t.k} | ${w(t.conv)} | ${up(t.conv)} | ${w(t.any)} | ${up(t.any)} | ${t.final?'yes':'no'}${t.aboveCeiling?' (tau above ceiling)':''} |\n`;
md+=`\n### Excluded dated datasets\n\n`; for(const [n,r] of Object.entries(D.excluded)) md+=`- ${n}: ${r}\n`;
md+=`\n## Part 2. Simulation (${PATHS} paths, 20 studies, looked at after each)\n\n| True mean | True tau | `+['conv','convHK','any','any0','single'].map(n=>name[n]).join(' | ')+' |\n|---|---|---|---|---|---|---|\n';
for(const s of simulation) md+=`| ${s.theta} | ${s.tau} | `+['conv','convHK','any','any0','single'].map(n=>pc(s[n].rate)+(s.theta&&s[n].meanStudiesAtAlert?` (at study ${s[n].meanStudiesAtAlert.toFixed(1)})`:'')).join(' | ')+' |\n';
md+=`\nMean 0: false-alert rate. Mean above 0: power. Largest Monte Carlo standard error ${(100*Math.max(...simulation.flatMap(s=>['conv','convHK','any','any0','single'].map(n=>s[n].mcse)))).toFixed(2)} points.\n`;
const g=(i,r)=>pc(simulation[i][r].rate);
md+=`
## Reading this (written after seeing the numbers)

- **The case for the anytime-valid rule is the simulation, not the real data.** With no true effect and tau 0.25, re-testing after every study gives a false alert in ${g(1,'conv')} of reviews (Hartung-Knapp ${g(1,'convHK')}); the anytime-valid rule ${g(1,'any')}. With tau at the ceiling: ${g(2,'conv')}, ${g(2,'convHK')} and ${g(2,'any')}.
- On real data the gain is small: ${S.conv.notUpheld} against ${S.any.notUpheld} not-upheld first alerts in ${N} datasets. **Per alert it is no better** (${S.conv.notUpheld} of ${S.conv.alerted} against ${S.any.notUpheld} of ${S.any.alerted}), and it never alerted in ${S.any.missed} datasets where the final analysis excludes no effect.
- **The price is power.** At a true mean of 0.3 the rule alerts in ${g(4,'any')} of reviews within 20 studies; a single Hartung-Knapp test at the end finds ${g(4,'single')}. At 0.6 it alerts in ${g(5,'any')}, after ${simulation[5].any.meanStudiesAtAlert.toFixed(1)} studies on average against ${simulation[5].conv.meanStudiesAtAlert.toFixed(1)}.
- **The ceiling carries the guarantee.** Above it (tau 0.75, ceiling 0.5) false alerts rise to ${g(3,'any')}. With ceiling 0, the common-effect rule, they reach ${g(1,'any0')} at tau 0.25.
- R: common-effect anytime-valid meta-analysis exists (safestats 0.9.0, \`saviMa\`), as do trial-sequential boundaries (RTSA 0.2.2). A heterogeneity ceiling and a record of conclusions that reverse were not found in the safestats 0.9.0 manual, metafor 5.2.1 or meta 8.5.0. An R user can get the same interval by passing \`vi + ceiling^2\` to a common-effect routine; the page's R script does this in base R.
- Publication year stands in for the date a review would have seen the study. A not-upheld alert is not a proven false alert, and an upheld one is not proven true.
`;
fs.writeFileSync(new URL('RESULTS.md',here),md); console.log(md); console.log(JSON.stringify(jak,null,0));
