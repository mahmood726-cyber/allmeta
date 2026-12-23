// Reads raw-r-output.txt + page-fits.json + corpus.json -> results.json, RESULTS.md. Pure bookkeeping, no fitting.
const fs=require('fs'),path=require('path'),dir=__dirname;
const corpus=JSON.parse(fs.readFileSync(path.join(dir,'corpus.json'))),page=JSON.parse(fs.readFileSync(path.join(dir,'page-fits.json')));
const lines=fs.readFileSync(path.join(dir,'raw-r-output.txt'),'utf8').split('\n').filter(Boolean);
const byId={};for(const l of lines){const p=l.split('|');if(p[2]==='OK')byId[p[1]]={n:+p[3],conv:p[4],niter:+p[5],llR:+p[6],llPage:+p[7],llOracle:+p[8],psiR:[+p[9],+p[10],+p[11]],psiO:[+p[12],+p[13],+p[14]],warn:p.slice(15).join('|')};else byId[p[1]]={err:p.slice(3).join('|')};}
const TOL=1e-4; // REML log-likelihood units: a candidate is "worse" when the oracle beats it by more than this
const rows=corpus.map((c,i)=>{const r=byId[c.id]||{missing:true},pf=page[i];
  const o={id:c.id,real:!!c.real,k:c.k,truth:c.truth||null};
  if(r.missing||r.err){o.rErr=r.err||'no output';} else {Object.assign(o,{rConverged:r.conv==='TRUE',rNiter:r.niter,rWarn:r.warn,llR:r.llR,llPage:r.llPage,llOracle:r.llOracle,
    rGap:r.llOracle-r.llR,pageGap:Number.isFinite(r.llPage)?r.llOracle-r.llPage:null,psiR:r.psiR,psiOracle:r.psiO});
    o.rWorse=o.rGap>TOL; o.pageWorse=o.pageGap!==null&&o.pageGap>TOL; o.rWarned=!!r.warn&&!/very few primary studies/i.test(r.warn)||false; o.rNotConverged=!o.rConverged;}
  o.pageErr=pf.ok?null:pf.err; o.pageConverged=pf.ok?pf.converged:null; o.pageNiter=pf.ok?pf.niter:null; return o;});
// effect of the optimum on the pooled estimate: GLS beta at R's Psi vs at the oracle's Psi (same data, same corrections)
// pp is the between-study covariance itself, (Psi11, Psi22, Psi12), as raw-r-output.txt holds it; it is not a Cholesky factor.
function beta(c,pp){const any=c.rows.some(r=>r.some(v=>v===0)),cc=any?0.5:0;let A=[[0,0],[0,0]],b=[0,0];
  for(const r of c.rows){const tp=r[0]+cc,fp=r[1]+cc,fn=r[2]+cc,tn=r[3]+cc,se=tp/(tp+fn),fr=fp/(fp+tn),y=[Math.log(se/(1-se)),Math.log(fr/(1-fr))];
    const s1=se*(1-se)/(tp+fn)*Math.pow(1/se+1/(1-se),2),s2=fr*(1-fr)/(fp+tn)*Math.pow(1/fr+1/(1-fr),2);
    const V=[[s1+pp[0],pp[2]],[pp[2],s2+pp[1]]],d=V[0][0]*V[1][1]-V[0][1]*V[1][0],W=[[V[1][1]/d,-V[0][1]/d],[-V[1][0]/d,V[0][0]/d]];
    for(let i=0;i<2;i++){b[i]+=W[i][0]*y[0]+W[i][1]*y[1];for(let j=0;j<2;j++)A[i][j]+=W[i][j];}}
  const d=A[0][0]*A[1][1]-A[0][1]*A[1][0];return [(A[1][1]*b[0]-A[0][1]*b[1])/d,(-A[1][0]*b[0]+A[0][0]*b[1])/d];}
rows.forEach((r,i)=>{if(r.psiR){const a=beta(corpus[i],r.psiR),b=beta(corpus[i],r.psiOracle);r.dLogitSens=Math.abs(a[0]-b[0]);r.dLogitFpr=Math.abs(a[1]-b[1]);}});
const ok=rows.filter(r=>!r.rErr),N=rows.length,sim=rows.filter(r=>!r.real),real=rows.filter(r=>r.real);
const cnt=(a,f)=>a.filter(f).length, sum=(a,f)=>({x:cnt(a,f),of:a.length});
// Where the oracle's optimum sits on the edge of the parameter space. The triple is (Psi11, Psi22, Psi12): [0] and [1] are variances, [2] is the covariance.
// zeroVar: a variance at zero. singular: a variance at zero, or a between-study correlation within TOL_RHO of +1 or -1.
// TOL_RHO is this wide because raw-r-output.txt holds Psi to 6 decimals, which blurs a correlation of exactly 1.
const TOL_VAR=1e-6,TOL_RHO=1e-3;
const zeroVar=p=>p[0]<TOL_VAR||p[1]<TOL_VAR,singular=p=>zeroVar(p)||1-Math.abs(p[2])/Math.sqrt(p[0]*p[1])<TOL_RHO;
const S={N,real:real.length,sim:sim.length,tolLogLik:TOL,
  rError:cnt(rows,r=>r.rErr),pageError:cnt(rows,r=>r.pageErr),
  rWorseOptimum:cnt(ok,r=>r.rWorse),pageWorseOptimum:cnt(ok,r=>r.pageWorse),
  rWorseReal:sum(real.filter(r=>!r.rErr),r=>r.rWorse),rWorseSim:sum(sim.filter(r=>!r.rErr),r=>r.rWorse),
  rNotConverged:cnt(ok,r=>r.rNotConverged),pageNotConverged:cnt(rows,r=>r.pageConverged===false),
  rWarnedBeyondFewStudies:cnt(ok,r=>r.rWarned),
  maxGapR:Math.max(0,...ok.map(r=>r.rGap)),maxGapPage:Math.max(0,...ok.filter(r=>r.pageGap!==null).map(r=>r.pageGap)),
  pageEqualsR:cnt(ok,r=>r.pageGap!==null&&Math.abs(r.llPage-r.llR)<1e-6),
  maxAbsDiffLogitSens:Math.max(0,...ok.map(r=>r.dLogitSens)),maxAbsDiffLogitFpr:Math.max(0,...ok.map(r=>r.dLogitFpr)),stuckAtZeroPsi:cnt(ok,r=>r.rWorse&&r.psiR.every(v=>Math.abs(v)<1e-9)),
  tolZeroVariance:TOL_VAR,tolSingularRho:TOL_RHO,zeroVarianceOptimum:cnt(ok,r=>zeroVar(r.psiOracle)),singularOptimum:cnt(ok,r=>singular(r.psiOracle))};
const worse=ok.filter(r=>r.rWorse||r.pageWorse).sort((a,b)=>b.rGap-a.rGap);
fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify({summary:S,rows},null,1));
let md=`# DTA optimiser benchmark: mada::reitsma vs the page's bivariate engine\n\n${N} datasets (${real.length} mada example sets + ${sim.length} seeded simulated, k=4-10, sparse cells, extreme sensitivity/FPR, tau 0.05-1.8, rho -0.95..0.95). REML, mada defaults (continuity 0.5 on all cells when any is zero).\nOracle: base-R REML profile likelihood, 34 starts each Nelder-Mead then BFGS (reltol 1e-14/1e-15). A fit is "worse" when the oracle's log-likelihood exceeds it by more than ${TOL}.\n\n| quantity | count |\n|---|---|\n`;
for(const [k,v] of Object.entries(S)) md+=`| ${k} | ${typeof v==='object'?v.x+' of '+v.of:v} |\n`;
md+=`\nzeroVarianceOptimum: the oracle's optimum has a between-study variance below ${TOL_VAR}. singularOptimum: that, or a between-study correlation within ${TOL_RHO} of +1 or -1 (the covariance matrix is singular). Both use the oracle's Psi as stored, to 6 decimals.\n`;
md+=`\n## Datasets where R or the page is worse than the oracle (${worse.length})\n\n`+(worse.length?'| id | k | R gap | page gap | R converged | R niter | max diff logit Se | max diff logit FPR |\n|---|---|---|---|---|---|---|---|\n'+worse.map(r=>`| ${r.id} | ${r.k} | ${r.rGap.toExponential(2)} | ${r.pageGap==null?'NA':r.pageGap.toExponential(2)} | ${r.rConverged} | ${r.rNiter} | ${r.dLogitSens.toExponential(1)} | ${r.dLogitFpr.toExponential(1)} |`).join('\n'):'None.')+'\n';
fs.writeFileSync(path.join(dir,'RESULTS.md'),md);console.log(JSON.stringify(S,null,1));
