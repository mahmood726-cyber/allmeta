// Full Bayesian panel: page contracts (partial input, level label) and the tau mode at zero.
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../input-checks.js');
const BF=require('../bayes-full.js');

test('a posterior of tau that peaks at 0 reports mode exactly 0, not a rounding ripple such as 2e-9',()=>{
  const cases=[
    ['halfcauchy',[.1,.12,.11],[.1,.1,.1]],   // was 2.15e-9
    ['halfnormal',[0,0,0],[.1,.2,.3]],        // was 1.91e-9
    ['halfcauchy',[0,0,0],[.1,.2,.3]]
  ];
  for(const [type,y,se] of cases){
    const r=BF.fit(y.map((est,i)=>({est,se:se[i]})),{tauPrior:{type,scale:.5}});
    assert.equal(r.tau.mode,0,type+' y='+y+': mode '+r.tau.mode);
    assert.deepEqual(r.tau.modes,[0]);
    assert.equal(r.tau.slower,0);
  }
  // a genuine interior mode is kept
  assert.ok(BF.fit([{est:-1,se:.2},{est:1,se:.2},{est:.2,se:.2}],{}).tau.mode>.1);
});

test('the credible level in the column headings is the level used (99.5% is not shown as 100%)',()=>{
  const s=[{est:.1,se:.2},{est:.3,se:.2}];
  for(const [level,label] of [[.95,'95%'],[.995,'99.5%'],[.999,'99.9%'],[.9999,'99.99%'],[.9,'90%']]){
    const html=BF.renderHTML(BF.fit(s,{level}),[]);
    assert.ok(html.includes('>'+label+' equal-tailed CrI<'),level+' -> '+(html.match(/>([^<]*) equal-tailed/)||[])[1]);
    assert.ok(html.includes('>'+label+' shortest CrI<'));
  }
});

test('a refused study row stops the fit, as on the rest of the page (no partial fit)',()=>{
  const nodes=new Map();
  const node=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',events:{},innerHTML:'',textContent:'',setAttribute(){},addEventListener(k,f){this.events[k]=f;}});return nodes.get(id);};
  BF.mount({createElement:()=>node('section'),getElementById:node,addEventListener(){},body:{appendChild(){}}});
  const v={'f-data':'A, -0.6, 0.3\nB, 0.1, 0.45\nC, 0.9, 0..1','bf-prior':'halfnormal','bf-scale':'0.5','bf-level':'0.95'};
  for(const [id,x] of Object.entries(v))node(id).value=x;
  node('bf-flat').checked=true;
  node('bf-run').events.click();
  assert.equal(node('bf-result').innerHTML,'');
  assert.match(node('bf-result').textContent,/Line 3 \(C\): invalid numeric token/);
  assert.equal(BF.last,null);
});

test('importing a JSON file clears the previous full Bayesian result',()=>{
  const nodes=new Map(),events={};
  const node=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',events:{},innerHTML:'',textContent:'',setAttribute(){},addEventListener(k,f){this.events[k]=f;}});return nodes.get(id);};
  BF.mount({createElement:()=>node('section'),getElementById:node,addEventListener:(k,f)=>{events[k]=f;},body:{appendChild(){}}});
  node('bf-result').textContent='old result';
  if(events.change)events.change({target:{id:'file-import'}});
  assert.match(node('bf-result').textContent,/Inputs changed/);
});

// base R 4.6.0: integrate() over tau with y ~ N(0.5, diag(se^2 + tau^2) + 0.4^2 J), uniroot() for quantiles, optimize() for the shortest mu interval
test('an 80% level and a normal effect prior with a nonzero mean match R (every fixture case uses 95%)',()=>{
  const r=BF.fit([{est:.1,se:.2},{est:.9,se:.3},{est:.4,se:.2}],{tauPrior:{type:'halfnormal',scale:.5},muPrior:{type:'normal',mean:.5,sd:.4},level:.8});
  const R=[['tau lower',r.tau.lower,0.0669689102086],['tau upper',r.tau.upper,0.617313783504],['tau shortest lower',r.tau.slower,0],
    ['mu lower',r.mu.lower,0.190034627345],['mu median',r.mu.median,0.425329058235],['mu upper',r.mu.upper,0.690939204065],
    ['mu shortest lower',r.mu.slower,0.175849918],['mu shortest upper',r.mu.supper,0.675171310],
    ['logml',r.logml,-1.96183008332],['log BF mu',r.log_bf_mu0,-1.04801729162],['log BF tau',r.log_bf_tau0,-0.0930965825327],
    // the shortest 80% tau interval starts at 0, so it ends at the 80% quantile
    ['tau mass below shortest upper',r.tauCdf(r.tau.supper),0.8]];
  for(const [what,a,b] of R)assert.ok(Math.abs(a-b)<1e-7,what+': JS '+a+' vs R '+b);
});
