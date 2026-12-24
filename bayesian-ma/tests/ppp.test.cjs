// Predictive p-values (bayesmeta::pppvalue): engine checks, fixed-data checks against the real
// bayesmeta 3.5 replicates (tests/fixtures/ppp-bayesmeta-reference.json, produced by running
// pppvalue() itself in webR, see tests/ppp-bayesmeta-reference.R), tail rule, refusals.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const BF=require('../bayes-full.js');
const P=require('../ppp.js');
const F=require('./fixtures/ppp-bayesmeta-reference.json');
const studies=F.y.map((est,i)=>({est,se:F.se[i]}));
const TP={type:'halfnormal',scale:.5};
const muPriorOf=c=>c.muPrior?{type:'normal',mean:c.muPrior[0],sd:c.muPrior[1]}:{type:'flat'};
const optsOf=c=>({parameter:c.parameter,statistic:c.statistic,value:c.value,tauPrior:TP,muPrior:muPriorOf(c)});
const regionOf=c=>c.statistic==='q'?'upper.tail':c.statistic==='cdf'?(c.alternative==='two.sided'?'two.tailed':c.alternative==='less'?'upper.tail':'lower.tail'):(c.alternative==='two.sided'?'two.tailed':c.alternative==='less'?'lower.tail':'upper.tail');

test('the statistics agree with the exact full-Bayesian fit of the same page',()=>{
  const r=BF.fit(studies,{tauPrior:TP});
  const close=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b);
  close(P.statisticOf(studies,F.y,{parameter:'mu',statistic:'median',tauPrior:TP}),r.mu.median,1e-8);
  close(P.statisticOf(studies,F.y,{parameter:'mu',statistic:'mean',tauPrior:TP}),r.mu.mean,1e-8);
  close(P.statisticOf(studies,F.y,{parameter:'mu',statistic:'t',value:.5,tauPrior:TP}),(r.mu.mean-.5)/r.mu.sd,1e-6);
  close(P.statisticOf(studies,F.y,{parameter:'tau',statistic:'median',tauPrior:TP}),r.tau.median,1e-4);
  close(P.statisticOf(studies,F.y,{parameter:'tau',statistic:'mean',tauPrior:TP}),r.tau.mean,1e-8);
  close(P.statisticOf(studies,F.y,{parameter:'mu',statistic:'cdf',value:.1,tauPrior:TP}),r.muCdf(.1),1e-8);
  close(P.statisticOf(studies,F.y,{parameter:'tau',statistic:'cdf',value:.4,tauPrior:TP}),r.tauCdf(.4),1e-4);
});

test('observed statistic, statistic of every R replicate data set, and tail rule match bayesmeta pppvalue()',()=>{
  assert.equal(F.cases.length,8);
  for(const c of F.cases){
    const o=optsOf(c);
    // bayesmeta evaluates its posteriors on a grid (its own documentation: error ~4e-3 for mu, SD);
    // 2e-3 is the largest departure seen and is attributed to bayesmeta, see the R-fault note below.
    const obs=P.statisticOf(studies,F.y,o);
    assert.ok(Math.abs(obs-c.observed)<=2e-3*Math.max(1,Math.abs(c.observed)),c.id+' observed '+obs+' vs R '+c.observed);
    let worst=0;
    c.y.forEach((yy,i)=>{const v=P.statisticOf(studies,yy,o);worst=Math.max(worst,Math.abs(v-c.stat[i])/Math.max(1,Math.abs(c.stat[i])));});
    assert.ok(worst<=2.5e-3,c.id+' worst replicate statistic difference '+worst);
    // the tail rule, applied to R's own replicate statistics and R's observed value, is exact
    const t=P.tailsOf(c.stat,c.observed,regionOf(c));
    assert.deepEqual(t.tail.map(String),c.tails.map(String),c.id+' tails');
    assert.equal(t.p,c.p,c.id+' p');
  }
});

test('simulated (mu, tau) and statistics agree with the real bayesmeta in distribution',()=>{
  const N=1500;
  for(const c of F.cases){
    const r=P.pppvalue(studies,{...optsOf(c),alternative:c.alternative,prior:c.prior,n:N,seed:7});
    const sd=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length;return Math.sqrt(a.reduce((x,y)=>x+(y-m)*(y-m),0)/(a.length-1));};
    const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
    // two-sample z on the mean of the simulated statistic (R has only 60 replicates, so its SE dominates)
    for(const key of ['statistic','tau','mu']){
      const ours=r.replicates[key],theirs=c[key==='statistic'?'stat':key];
      const se=Math.sqrt(sd(ours)**2/ours.length+sd(theirs)**2/theirs.length)||1e-9;
      const z=(mean(ours)-mean(theirs))/se;
      assert.ok(Math.abs(z)<4,c.id+' '+key+' z='+z.toFixed(2));
    }
    // Two-tailed ranks double a single tail count; propagate that factor in both MCSEs.
    const mcvar=(p,n)=>regionOf(c)==='two.tailed'?4*(p/2)*(1-p/2)/n:p*(1-p)/n;
    const se=Math.sqrt(mcvar(r.p,N)+mcvar(c.p,c.n))||1e-9;
    assert.ok(Math.abs(r.p-c.p)/se<4,c.id+' p '+r.p+' vs R '+c.p);
  }
});

test('a fixed seed reproduces the p-value, another seed changes it only within Monte Carlo error',()=>{
  const a=P.pppvalue(studies,{tauPrior:TP,n:500,seed:3}),b=P.pppvalue(studies,{tauPrior:TP,n:500,seed:3}),c=P.pppvalue(studies,{tauPrior:TP,n:500,seed:4});
  assert.equal(a.p,b.p); assert.deepEqual(a.replicates.statistic,b.replicates.statistic);
  assert.notDeepEqual(a.replicates.statistic,c.replicates.statistic);
  assert.ok(Math.abs(a.p-c.p)<0.15);
});

test('closed-form checks: with a point null at the posterior median the two-sided p is large, far away it is zero',()=>{
  const med=BF.fit(studies,{tauPrior:TP}).mu.median;
  assert.ok(P.pppvalue(studies,{tauPrior:TP,value:med,n:2000,seed:1}).p>0.5);
  assert.equal(P.pppvalue(studies,{tauPrior:TP,value:25,n:300,seed:1}).p,0);
});

test('tail rule: one-sided, two-tailed and ties',()=>{
  assert.equal(P.tailsOf([1,2,3,4,5],3,'upper.tail').p,0.6);
  assert.equal(P.tailsOf([1,2,3,4,5],3,'lower.tail').p,0.6);
  assert.equal(P.tailsOf([1,2,3,4,5],5,'two.tailed').p,0.4);   // upper tail {5}; mirrored lower tail {1}
  assert.deepEqual(P.tailsOf([1,2,3,4,5],5,'two.tailed').tail,['lower','no','no','no','upper']);
  assert.equal(P.tailsOf([2,2,2,2],2,'two.tailed').p,1);
  assert.throws(()=>P.tailsOf([1,NaN,3],2,'upper.tail'),/finite/); // invalid replicates must not become valid p-values
});

test('inputs that cannot be analysed are refused with a reason',()=>{
  const bad=(o,re)=>assert.throws(()=>P.pppvalue(studies,{tauPrior:TP,n:10,...o}),re);
  bad({parameter:'theta'},/parameter must be/);
  bad({alternative:'both'},/alternative/);
  bad({statistic:'mode'},/statistic must be/);
  bad({value:'x'},/finite/);
  bad({parameter:'tau',value:-1},/non-negative/);
  bad({n:0},/n must be/);
  bad({prior:true},/proper priors/);                       // flat effect prior
  bad({prior:true,muPrior:{type:'normal',mean:0,sd:1},tauPrior:{type:'jeffreys'}},/proper priors/);
  bad({parameter:'tau',value:0,statistic:'cdf'},/not meaningful/);
  assert.throws(()=>P.pppvalue([{est:1,se:0}],{n:10}),/SE must be positive/);
  assert.throws(()=>P.pppvalue([{est:NaN,se:1}],{n:10}),/finite/);
  // a mean that does not exist under a heavy-tailed tau prior and a flat effect prior is refused, not guessed
  assert.throws(()=>P.pppvalue([{est:.1,se:.2},{est:.4,se:.2}],{tauPrior:{type:'jeffreys'},statistic:'mean',n:10}),/does not exist/);
});

// Posterior CDF of tau under a bounded (uniform) prior: independent exact integration (flat effect prior), as in base R.
function exactTauCdf(y,s,upper,t){
  const k=y.length,lp=tt=>{let A=0,B=0;for(let i=0;i<k;i++){const w=1/(s[i]**2+tt*tt);A+=w;B+=w*y[i];}const m=B/A;let l=0;for(let i=0;i<k;i++){const V=s[i]**2+tt*tt;l-=.5*(Math.log(V)+(y[i]-m)**2/V);}return l-.5*Math.log(A);};
  const N=40000,h=upper/N;let mx=-Infinity;for(let i=0;i<=N;i++)mx=Math.max(mx,lp(i*h));
  let tot=0,part=0;for(let i=0;i<N;i++){const tm=(i+.5)*h,g=Math.exp(lp(tm)-mx);tot+=g;if(tm<t)part+=g;}
  return part/tot;
}
test('posterior CDF of tau under a uniform(0, 0.5) prior matches exact integration, never negative, monotone',()=>{
  const sets=[[[.1,.3,.5,.2],[.25,.2,.3,.2].map((x,i)=>[.2,.25,.2,.3][i])],[[0,2,-2],[.1,.1,.1]]];
  const tp={type:'uniform',upper:.5};
  for(const [y,s] of sets){
    const st=y.map((est,i)=>({est,se:s[i]}));
    let prev=-1;
    for(const t of [0.01,.05,.1,.2,.3,.4,.45,.49]){
      const v=P.statisticOf(st,y,{parameter:'tau',statistic:'cdf',value:t,tauPrior:tp});
      assert.ok(v>=0&&v<=1,'cdf '+v+' at '+t);
      assert.ok(v>=prev-1e-12,'monotone at '+t);prev=v;
      assert.ok(Math.abs(v-exactTauCdf(y,s,.5,t))<=2e-4,y+' tau '+t+': page '+v+' exact '+exactTauCdf(y,s,.5,t));
    }
  }
  // pc2 references from base R integration: 0.1628, 0.6010, 0.9219 for the first set
  const y=[.1,.3,.5,.2],st=y.map((est,i)=>({est,se:[.2,.25,.2,.3][i]}));
  [[.05,.1628],[.2,.6010],[.4,.9219]].forEach(([t,r])=>assert.ok(Math.abs(P.statisticOf(st,y,{parameter:'tau',statistic:'cdf',value:t,tauPrior:tp})-r)<6e-5));
  // half-normal: no negative probabilities in the tails
  const y2=[0,2,-2],st2=y2.map(est=>({est,se:.1}));
  for(const t of [.001,.01,.1,.5,2]) assert.ok(P.statisticOf(st2,y2,{parameter:'tau',statistic:'cdf',value:t,tauPrior:{type:'halfnormal',scale:.5}})>=0);
});

test('bounded (uniform) tau priors: tau and mu moments, mu CDF and mu median match the exact full-Bayesian fit; pc2 exact references',()=>{
  const sets=[[[.1,.3,.5,.2],[.2,.25,.2,.3]],[[0,2,-2],[.1,.1,.1]]];
  for(const [y,s] of sets) for(const up of [.05,.5,5]){
    const st=y.map((est,i)=>({est,se:s[i]})),tp={type:'uniform',upper:up},f=BF.fit(st,{tauPrior:tp});
    const S=(par,stat,value)=>P.statisticOf(st,y,{parameter:par,statistic:stat,value,tauPrior:tp});
    const near=(a,b,tol,w)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),w+': page '+a+' exact '+b+' (y='+y+', upper '+up+')');
    near(S('tau','mean'),f.tau.mean,2e-7,'tau mean');
    near(S('tau','t',.01),(f.tau.mean-.01)/f.tau.sd,2e-6,'tau t');
    near(S('mu','mean'),f.mu.mean,1e-7,'mu mean');
    near(S('mu','median'),f.mu.median,1e-7,'mu median');
    near(S('mu','t',.1),(f.mu.mean-.1)/f.mu.sd,2e-6,'mu t');
    near(S('mu','cdf',.1),f.muCdf(.1),1e-7,'mu cdf');
    near(S('tau','median'),f.tau.median,2e-5,'tau median');
  }
  const y=[.1,.3,.5,.2],st=y.map((est,i)=>({est,se:[.2,.25,.2,.3][i]}));
  const S=(par,stat,value,up)=>P.statisticOf(st,y,{parameter:par,statistic:stat,value,tauPrior:{type:'uniform',upper:up}});
  assert.ok(Math.abs(S('tau','mean',0,.5)-0.183546)<2e-6);
  assert.ok(Math.abs(S('mu','cdf',.1,.5)-0.115614)<2e-6);
  const y2=[0,2,-2],st2=y2.map(est=>({est,se:.1}));
  assert.ok(Math.abs(P.statisticOf(st2,y2,{parameter:'tau',statistic:'t',value:.04,tauPrior:{type:'uniform',upper:.05}})-24.39)<0.01);
  assert.ok(Math.abs(P.statisticOf(st2,y2,{parameter:'tau',statistic:'mean',tauPrior:{type:'uniform',upper:5}})-2.77918)<2e-5);
});

test('half-normal(0.5) tau CDF and median come from the exact quadrature (effects 0,2,-2, SE 0.1)', () => {
  const P = require('../ppp.js'), BF = require('../bayes-full.js');
  const y = [0, 2, -2], st = y.map(e => ({ est: e, se: 0.1 })), tp = { type: 'halfnormal', scale: 0.5 };
  const f = BF.fit(st, { tauPrior: tp });
  for (const t of [0.3, 0.6, 1.5]) {
    const a = P.statisticOf(st, y, { parameter: 'tau', statistic: 'cdf', value: t, tauPrior: tp });
    assert.ok(Math.abs(a - f.tauCdf(t)) < 3e-5, 'cdf at ' + t);
  }
  const m = P.statisticOf(st, y, { parameter: 'tau', statistic: 'median', tauPrior: tp });
  assert.ok(Math.abs(m - f.tau.median) < 1e-4);
});
