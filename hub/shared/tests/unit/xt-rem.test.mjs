import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/xt-rem.js');
const near=(a,b,t,msg)=>assert.ok(Math.abs(a-b)<=t,msg+': '+a+' vs '+b);
// seeded generator (mulberry32) so the made-up data are the same on every run
function rng(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function gpdSample(r,n,xi,beta){const o=[];for(let i=0;i<n;i++){const u=r();o.push(Math.abs(xi)<1e-12?-beta*Math.log(1-u):beta/xi*(Math.pow(1-u,-xi)-1));}return o;}
function madeUp(seed,K,nExtreme){
  const r=rng(seed),norm=()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r()),st=[];
  for(let i=0;i<K;i++){const n=Math.round(100+900*r());let p=m.invlogit(-3.3+0.4*norm());if(i<nExtreme)p=0.09+0.08*r()+0.02;
    let ev=0;for(let j=0;j<n;j++)if(r()<p)ev++;st.push({r:ev,n});}
  return st;
}
// brute-force: dense coarse-to-fine 2-D grid search, independent of the library's profile + golden-section code
function grid2(f,x0,x1,y0,y1){let bx=x0,by=y0,bv=-Infinity;
  for(let pass=0;pass<6;pass++){const nx=60,ny=60;let cx=bx,cy=by,cv=-Infinity;
    for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++){const x=x0+(x1-x0)*i/nx,y=y0+(y1-y0)*j/ny,v=f(x,y);if(v>cv){cv=v;cx=x;cy=y;}}
    bx=cx;by=cy;bv=cv;const wx=(x1-x0)/nx*2,wy=(y1-y0)/ny*2;x0=Math.max(x0,bx-wx);x1=bx+wx;y0=Math.max(y0,by-wy);y1=by+wy;}
  return {x:bx,y:by,v:bv};}

test('REM part: ML (mu, tau2) matches a brute-force grid on made-up data',()=>{
  const st=madeUp(11,14,0);const rows=st.map(s=>m.studyLogit(s.r,s.n,0.5));
  const th=rows.map(x=>x.theta),s2=rows.map(x=>x.s2),f=m.remML(th,s2);
  const ll=(mu,t2)=>{let l=0;for(let i=0;i<th.length;i++)l+=-0.5*(Math.log(2*Math.PI*(s2[i]+t2))+(th[i]-mu)**2/(s2[i]+t2));return l;};
  const g=grid2(ll,f.mu-0.5,f.mu+0.5,0,1.5);
  near(f.logLik,g.v,1e-6,'max log-lik'); assert.ok(f.logLik>=g.v-1e-9);
  near(f.mu,g.x,0.02,'mu'); near(f.tau2,g.y,0.02,'tau2');
});
test('REM part: tau2 = 0 gives the inverse-variance weighted mean; equal variances give the plain mean',()=>{
  const th=[-3.1,-3.2,-3.15,-3.18],s2=[0.05,0.08,0.06,0.1];
  const f=m.remML(th,s2);assert.equal(f.tau2,0);
  const w=s2.map(v=>1/v);near(f.mu,th.reduce((a,x,i)=>a+x*w[i],0)/w.reduce((a,b)=>a+b,0),1e-12,'mu');
  const th2=[-3,-2,-4,-3.5,-2.5],f2=m.remML(th2,th2.map(()=>0.01));near(f2.mu,th2.reduce((a,b)=>a+b)/5,1e-9,'equal-variance mu');
});
test('GPD: MLE matches a brute-force grid and satisfies the profile identity xi = mean log(1 + (xi/beta) y)',()=>{
  const r=rng(5),y=gpdSample(r,40,0.3,0.05),f=m.gpdFit(y);
  const g=grid2((xi,lb)=>m.gpdLogLik(y,xi,Math.exp(lb)),-0.45,1.5,Math.log(0.005),Math.log(0.5));
  assert.ok(f.logLik>=g.v-1e-9,'library optimum at least as high as grid: '+f.logLik+' vs '+g.v);
  near(f.logLik,g.v,1e-5,'max log-lik'); near(f.xi,g.x,0.03,'xi'); near(f.beta,Math.exp(g.y),0.003,'beta');
  const th=f.xi/f.beta;near(f.xi,y.reduce((a,v)=>a+Math.log(1+th*v),0)/y.length,1e-5,'Grimshaw identity');
});
test('GPD: exponential case (xi = 0) has beta = mean excess, and the quantile reduces to -beta log(1-q)',()=>{
  near(m.gpdLogLik([1,2,3],0,2),-3*Math.log(2)-3,1e-12,'loglik');
  near(m.gpdQuantile(0.09,0,0.01,0.99),0.09-0.01*Math.log(0.01),1e-12,'q0');
  near(m.gpdQuantile(0.09,1e-7,0.01,0.99),m.gpdQuantile(0.09,0,0.01,0.99),1e-6,'continuity at 0');
});
test('GPD: large-sample recovery of the generating parameters (seeded)',()=>{
  const f=m.gpdFit(gpdSample(rng(9),4000,0.3,0.05));near(f.xi,0.3,0.05,'xi');near(f.beta,0.05,0.004,'beta');
});
test('combined fit: separable likelihood, parts equal separate fits, lnL is their sum, AIC = 2k - 2lnL',()=>{
  const st=madeUp(3,30,6),r=m.xtRem(st,{threshold:0.09}),bulk=st.filter(s=>s.r/s.n<=0.09),tail=st.filter(s=>s.r/s.n>0.09);
  assert.equal(r.nTail,tail.length);assert.equal(r.nBulk,bulk.length);
  const rows=bulk.map(s=>m.studyLogit(s.r,s.n,0.5)),rem=m.remML(rows.map(x=>x.theta),rows.map(x=>x.s2));
  near(r.rem.mu,rem.mu,1e-12,'mu');near(r.rem.tau2,rem.tau2,1e-12,'tau2');
  const g=m.gpdFit(tail.map(s=>s.r/s.n-0.09));near(r.gpd.xi,g.xi,1e-12,'xi');near(r.gpd.beta,g.beta,1e-12,'beta');
  near(r.logLik,rem.logLik+g.logLik,1e-10,'lnL');near(r.aic,8-2*r.logLik,1e-10,'AIC');
  near(r.rem.aggregate,m.invlogit(rem.mu),1e-12,'aggregate');
  // perturbing any parameter lowers the joint log-likelihood
  const y=tail.map(s=>s.r/s.n-0.09);for(const [dx,db] of [[0.05,0],[-0.05,0],[0,0.002],[0,-0.002]]){if(g.xi+dx<-0.5)continue;assert.ok(m.gpdLogLik(y,g.xi+dx,g.beta+db)<g.logLik,'perturbation '+dx+','+db+' at xi='+g.xi);}
});
test('common-scale lnL adds the Jacobian log(p(1-p)) of each exceedance',()=>{
  const r=m.xtRem(madeUp(3,30,6),{threshold:0.09});
  const j=r.tailStudies.reduce((a,s)=>a+Math.log(s.p*(1-s.p)),0);near(r.logLikCommonScale-r.logLik,j,1e-10,'jacobian');
});
test('99th percentile formula: a printed (xi, beta, u) triple from the paper gives the printed 12.3% (arithmetic check only)',()=>{
  // arXiv:2603.24263 Section 5.2/5.3 print xi = -0.14, beta = 0.0096, u = 0.09 and a 99th percentile of 12.3%.
  near(m.gpdQuantile(0.09,-0.14,0.0096,0.99),0.123,0.0005,'q99');
});
test('no exceedances: REM part only, no GPD; zero-event studies get the continuity correction',()=>{
  const r=m.xtRem([{r:0,n:100},{r:2,n:100},{r:3,n:120},{r:1,n:80}],{threshold:0.5});
  assert.equal(r.nTail,0);assert.equal(r.gpd,null);near(r.logLik,r.rem.logLik,1e-12,'lnL');
  const s=m.studyLogit(0,100,0.5);near(s.theta,Math.log(0.5/100.5),1e-12,'theta');near(s.s2,2+1/100.5,1e-12,'s2');
});
test('one exceedance: GPD not estimated, stated in the output',()=>{
  const r=m.xtRem([{r:3,n:100},{r:4,n:100},{r:2,n:90},{r:25,n:100}],{threshold:0.1});
  assert.equal(r.nTail,1);assert.ok(Number.isNaN(r.gpd.xi));assert.match(r.gpd.note,/not identifiable/);assert.equal(r.k,2);
});
test('dynamic threshold (eq 15) returns a converged partition or reports that it did not',()=>{
  const r=m.xtRem(madeUp(21,25,3),{threshold:{dynamic:0.9}});
  assert.ok(r.dynamic&&typeof r.dynamic.converged==='boolean');assert.ok(r.u>0&&r.u<1);
});
test('Wald quantities are finite for a well-determined tail (40 exceedances)',()=>{
  const st=madeUp(8,60,40),r=m.xtRem(st,{threshold:0.09});
  if(r.gpd.atLowerBound)return; assert.ok(Number.isFinite(r.gpd.seXi)&&r.gpd.seXi>0);
  const q=r.gpd.quantiles[0.99];assert.ok(q.ci[0]<=q.est&&q.est<=q.ci[1]);
});
test('refuses bad input',()=>{
  assert.throws(()=>m.xtRem([{r:1,n:10}]),RangeError);
  assert.throws(()=>m.xtRem([{r:11,n:10},{r:1,n:10}]),RangeError);
  assert.throws(()=>m.xtRem([{r:1,n:10},{r:2,n:10}],{threshold:1.5}),RangeError);
  assert.throws(()=>m.xtRem([{r:1,n:10},{r:2,n:10}],{level:95}),RangeError);
  assert.throws(()=>m.xtRem([{r:1,n:10},{r:2,n:10}],{threshold:0.01}),RangeError); // nothing left for the REM part
});
test('study-level data for Table 4 are not printed in the paper: reproduction skipped unless a local file is supplied',(t)=>{
  const p=process.env.XTREM_TABLE4_JSON; if(!p){t.skip('set XTREM_TABLE4_JSON to a local [{r,n},...] file of the 16 pneumonitis studies');return;}
  const st=JSON.parse(require('node:fs').readFileSync(p,'utf8')),r=m.xtRem(st,{threshold:0.09});
  console.log('aggregate',r.rem.aggregate,'q99',r.gpd&&r.gpd.quantiles[0.99].est);
});
// Pure random-effects data, no extreme tail: the AIC used to choose between the models must not always choose XT-REM.
function pureREM(rand,k){const N=()=>Math.sqrt(-2*Math.log(rand()))*Math.cos(2*Math.PI*rand()),a=[];for(let i=0;i<k;i++){const n=100+Math.floor(rand()*900),p=1/(1+Math.exp(3.5-0.7*N()));let r=0;for(let j=0;j<n;j++)if(rand()<p)r++;a.push({r,n});}return a;}
test('pure random-effects data: the paper AIC always prefers XT-REM, the normalised one does not',()=>{
  const g=rng(77);let paper=0,norm=0,n=0;
  for(let i=0;i<60;i++){const st=pureREM(g,40),P=st.map(s=>s.r/s.n).sort((a,b)=>a-b),u=(P[33]+P[34])/2;if(!(P[34]>P[33]))continue;const r=m.xtRem(st,{threshold:u});n++;
    if(r.aicCommonScale<r.remAll.aic)paper++;if(r.aicNormalised<r.remAll.aic)norm++;}
  assert.ok(n>40);assert.equal(paper,n,'common-scale AIC');assert.ok(norm<=0.3*n,'normalised AIC chose XT-REM in '+norm+' of '+n);
});
test('normalised log-likelihood is the sum of study densities that each integrate to 1',()=>{
  const st=madeUp(3,30,6),r=m.xtRem(st,{threshold:0.09}),lu=m.logit(0.09),zeta=r.nTail/(r.nTail+r.nBulk);
  const phi=(x,v)=>Math.exp(-((x-r.rem.mu)**2)/(2*v))/Math.sqrt(2*Math.PI*v);
  const below=(v)=>{let a=0;const h=1e-3;for(let x=lu-h/2;x>-20;x-=h)a+=phi(x,v)*h;return a;}; // P(theta <= logit u), by adding up
  const dens=(x,v,c)=>{if(x<=lu)return (1-zeta)*phi(x,v)/c;const p=m.invlogit(x);return zeta*Math.exp(m.gpdLogLik([p-0.09],r.gpd.xi,r.gpd.beta))*p*(1-p);};
  const v0=r.rem.tau2+0.05,c0=below(v0);let total=0;for(let x=-20+5e-4;x<12;x+=1e-3)total+=dens(x,v0,c0)*1e-3;near(total,1,3e-3,'total');
  let ll=0;for(const q of st){const z=m.studyLogit(q.r,q.n,0.5),v=r.rem.tau2+z.s2;ll+=Math.log(dens(z.theta,v,below(v)));}
  near(r.logLikNormalised,ll,1e-3,'sum');near(r.aicNormalised,10-2*r.logLikNormalised,1e-9,'AIC with five parameters');
});
test('dynamic threshold: the tail is fitted at the threshold that the final random-effects fit implies',()=>{
  const r=m.xtRem(madeUp(21,25,3),{threshold:{dynamic:0.9}});assert.ok(r.dynamic.converged);
  near(r.u,m.invlogit(r.rem.mu+1.2815515655446004*Math.sqrt(r.rem.tau2)),1e-9,'u');
});
