// Type I error and power of stopping rules for a cumulative meta-analysis that is looked at after EVERY new trial.
//   node benchmark/beyond-r/anytime-valid/simulate.mjs  [paths=20000]
// Writes results.json and RESULTS.md next to this file. Fully seeded; the committed numbers can be regenerated.
import {createRequire} from 'node:module';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url), here=fileURLToPath(new URL('.',import.meta.url));
globalThis.AlmSequentialMA=require('../../../shared/sequential-ma.js'); const S=globalThis.AlmSequentialMA;
const A=require('../../../shared/anytime-valid.js');
const PATHS=+process.argv[2]||20000, K=30, SE=0.2, V1=1/(SE*SE), ALPHA=0.05, ZA=S._qnorm(1-ALPHA/2), ZB=S._qnorm(0.8);
function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const norm=u=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());

// Lan-DeMets O'Brien-Fleming boundaries: exact (recursive integration) on a fine equal-information grid, once.
const G=60, grid=S.computeBoundary(Array.from({length:G},(_,j)=>({t:(j+1)/G,z:0})),{alpha:ALPHA,family:'OBF'}).looks.map(l=>l.alpha_boundary);
const exactAt=(plan)=>S.computeBoundary(Array.from({length:K},(_,k)=>({t:(k+1)/plan,z:0})),{alpha:ALPHA,family:'OBF'}).looks.map(l=>l.alpha_boundary); // plan in trials
const fixedPlan={}; for(const p of [15,30,60]) fixedPlan[p]=exactAt(p);
function boundAtT(t){ // interpolate the exact grid; beyond t = 1 the final-look boundary
  if(t>=1) return grid[G-1]; const x=t*G-1; if(x<=0) return grid[0]; const i=Math.floor(x), f=x-i; return grid[i]*(1-f)+grid[i+1]*f; }

function runPath(theta,tau2,u){
  // trial i: estimate ~ N(theta, SE^2 + tau2); the analyst knows SE^2 only (common-effect pool), except rule 'anytimeTau' which fixes tau2 in advance at the truth.
  const ys=[]; for(let k=0;k<K;k++) ys.push(theta+norm(u)*Math.sqrt(SE*SE+tau2));
  const res={}; let sw=0,swy=0, swT=0, swyT=0; const first={};
  const rhoCache={}; const rho=(vp)=>rhoCache[vp]??(rhoCache[vp]=A.rhoFor(vp,ALPHA));
  const rules={
    naive:(z,k)=>Math.abs(z)>=ZA,
    ld_plan30:(z,k)=>Math.abs(z)>=fixedPlan[30][k-1],
    ld_plan15_engine:(z,k)=>Math.abs(z)>=fixedPlan[15][k-1],           // after the planned information the engine spends no alpha (boundary Infinity)
    ld_plan60:(z,k)=>Math.abs(z)>=fixedPlan[60][k-1],
    ld_plan15_continue:(z,k)=>Math.abs(z)>=(k<=15?fixedPlan[15][k-1]:grid[G-1]), // practitioner habit: keep testing against the final boundary
    ld_ris_from_observed:(z,k,est,V)=>{ const vp=Math.min(1e6,Math.max(V1*3,(ZA+ZB)**2/Math.max(est*est,1e-9))); return Math.abs(z)>=boundAtT(V/vp); }, // RIS re-estimated from the observed effect at each look
    anytime_30:(z,k,est,V)=>A.logE(est,V,rho(K*V1),0)>=Math.log(1/ALPHA),
    anytime_15:(z,k,est,V)=>A.logE(est,V,rho(15*V1),0)>=Math.log(1/ALPHA),
    anytime_60:(z,k,est,V)=>A.logE(est,V,rho(60*V1),0)>=Math.log(1/ALPHA),
  };
  for(let k=1;k<=K;k++){
    sw+=1/(SE*SE); swy+=ys[k-1]/(SE*SE); const est=swy/sw, V=sw, z=est*Math.sqrt(V);
    for(const [name,f] of Object.entries(rules)) if(first[name]===undefined&&f(z,k,est,V)) first[name]=k;
    // anytime-valid with tau2 prespecified at its true value (the only way heterogeneity is allowed)
    const vT=SE*SE+tau2; swT+=1/vT; swyT+=ys[k-1]/vT; const estT=swyT/swT;
    if(first.anytime_tau_known===undefined&&A.logE(estT,swT,rho(K/vT),0)>=Math.log(1/ALPHA)) first.anytime_tau_known=k;
  }
  // fixed-sample single test at the end (no peeking), for the power reference
  const zEnd=(swy/sw)*Math.sqrt(sw); first.fixed_end = Math.abs(zEnd)>=ZA?K:undefined;
  return first;
}
function table(theta,tau2,seed){
  const u=rng(seed), names=new Set(), cnt={}, stopSum={}, rej={};
  for(let p=0;p<PATHS;p++){ const f=runPath(theta,tau2,u); for(const n of Object.keys({...f})) names.add(n);
    for(const n of ['naive','ld_plan30','ld_plan15_engine','ld_plan60','ld_plan15_continue','ld_ris_from_observed','anytime_30','anytime_15','anytime_60','anytime_tau_known','fixed_end']){
      rej[n]=(rej[n]||0)+(f[n]!==undefined?1:0); stopSum[n]=(stopSum[n]||0)+(f[n]!==undefined?f[n]:K); } }
  const out={}; for(const n of Object.keys(rej)) out[n]={rejectProb:rej[n]/PATHS, expectedTrialsUsed:stopSum[n]/PATHS, mcse:Math.sqrt(rej[n]/PATHS*(1-rej[n]/PATHS)/PATHS)};
  return out;
}
const scen=[{id:'null, no heterogeneity',theta:0,tau2:0,seed:101},{id:'null, tau2 = 0.01 (heterogeneity present)',theta:0,tau2:0.01,seed:102},
  {id:'effect 0.10, no heterogeneity',theta:0.10,tau2:0,seed:103},{id:'effect 0.20, no heterogeneity',theta:0.20,tau2:0,seed:104}];
const results={meta:{paths:PATHS,trials:K,seTrial:SE,alpha:ALPHA,note:'peek after every trial; reject = stop at first look the rule fires; expectedTrialsUsed counts K when it never fires'},scenarios:[]};
for(const s of scen) results.scenarios.push({...s,rules:table(s.theta,s.tau2,s.seed)});
fs.writeFileSync(here+'results.json',JSON.stringify(results,null,1));
const label={naive:'Naive: z test repeated at every trial (5% each)',ld_plan30:'TSA / Lan-DeMets OBF, planned 30 trials (correct plan)',ld_plan15_engine:'TSA, plan 15 trials (too small), no alpha after RIS',ld_plan60:'TSA, plan 60 trials (too large)',
  ld_plan15_continue:'TSA, plan 15 (too small), keep testing at the final boundary',ld_ris_from_observed:'TSA, RIS re-estimated from the observed effect at each look',anytime_30:'Anytime-valid (mixture e-value), tuned for 30 trials',
  anytime_15:'Anytime-valid, tuned for 15 trials',anytime_60:'Anytime-valid, tuned for 60 trials',anytime_tau_known:'Anytime-valid, tau2 fixed in advance at its true value',fixed_end:'One fixed-sample 5% test after trial 30 (no peeking)'};
let md=`# Anytime-valid vs trial-sequential stopping: simulation\n\nGenerated by \`simulate.mjs\` (seeded, ${PATHS} paths per scenario; Monte-Carlo SE of a probability at 0.05 is about ${(Math.sqrt(0.05*0.95/PATHS)).toFixed(4)}). A new trial (SE 0.2 on the effect scale) arrives, the cumulative common-effect estimate is updated and the rule is applied after EVERY trial for up to ${K} trials; the analyst stops at the first rejection. "Reject" is the probability that the rule ever fires.\n\n`;
for(const s of results.scenarios){ md+=`## ${s.id}\n\n| Rule | P(ever reject) | Expected trials used |\n|---|---|---|\n`; for(const n of Object.keys(label)) if(s.rules[n]) md+=`| ${label[n]} | ${(s.rules[n].rejectProb*100).toFixed(2)}% | ${s.rules[n].expectedTrialsUsed.toFixed(1)} |\n`; md+='\n'; }
md+=`## How to read this (written after seeing the numbers)

- Peeking after every trial with a plain 5% test rejects a true null in about 28% of paths (30 looks). Lan-DeMets boundaries with a data-independent plan hold 5%, and the anytime-valid rule holds it too (well below it).
- TSA's guarantee needs the information plan to be fixed regardless of the data. Two common habits break it in this simulation: continuing to test at the final boundary once the planned information is exceeded, and re-estimating the required information size from the observed effect. Both give about 9% type I error at a nominal 5%. The anytime-valid rule is not affected by either (it has no plan to exceed or to re-estimate).
- The price: where TSA's plan is right and fixed, it is much more powerful than the anytime-valid rule (about 75% against 48% at effect 0.10 within 30 trials). The anytime-valid rule is the safe choice when the plan cannot be fixed in advance (living reviews, open-ended updating), not a better test when a good plan exists. Its type I error is far below 5% (1.3%): Ville's inequality is conservative at this horizon, and that conservativeness is the same thing as the lost power.
- With heterogeneity (tau2 = 0.01) a common-effect analysis is invalid for TSA (about 9%) and for any anytime-valid claim by guarantee; the anytime-valid row without tau2 is below 5% here only empirically. Fixing tau2 in advance restores the guarantee.
- Limits: equal-sized trials (SE 0.2), common-effect analysis with known variances, one effect scale, boundaries for the data-dependent-RIS rows are interpolated from an exact 60-look grid. This is a simulation, not a comparison with a published ALL-IN software result, and R's safestats package (0.9.0, saviMa) has a common-effect anytime-valid meta-analysis; it was not run here, so this checks the formula, not that package. The page's version is an extension, not something R cannot do: adding the ceiling squared to each variance gives the random-effects interval in R.
`;
fs.writeFileSync(here+'RESULTS.md',md); console.log(md);
