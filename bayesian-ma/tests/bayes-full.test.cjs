// Full Bayesian (integrate over tau) mode: engine vs the independent base-R
// reference (tests/bayes-full-reference.R -> fixtures/bayes-full-reference.json)
// and the page hook. Tolerance: |JS - R| / max(1, |R|) <= 1e-6 on every summary.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
require('../input-checks.js');
const BF=require('../bayes-full.js');
const F=require('./fixtures/bayes-full-reference.json');
const TOL=1e-6;
const val=x=>x==='Infinity'?Infinity:x==='-Infinity'?-Infinity:x;
const studies=c=>c.y.map((y,i)=>({label:'S'+(i+1),est:y,se:c.se[i]}));

function diffs(c){
  const r=c.result,j=BF.fit(studies(c),{tauPrior:c.tauPrior,muPrior:c.muPrior});
  const out=[];
  // R's Infinity marks a moment that does not exist: the engine must return
  // null with a reason in notes, never a number
  const chk=(a,b,w,o,key)=>{b=val(b);if(b==null)return;
    if(!Number.isFinite(b)){out.push([w,a===null&&o&&o.notes&&/does not exist/.test(o.notes[key])?0:Infinity,a,b]);return;}
    out.push([w,Math.abs(a-b)/Math.max(1,Math.abs(b)),a,b]);};
  for(const g of ['tau','mu','pred'])for(const k of Object.keys(r[g]))chk(j[g][k],r[g][k],g+'.'+k,j[g],k);
  r.shrink.forEach((s,i)=>{for(const k of Object.keys(s))chk(j.shrink[i][k],s[k],'shrink'+(i+1)+'.'+k);});
  for(const k of ['bf_tau0','bf_mu0','logml'])chk(j[k],r[k],k);
  chk(j.tauCdf(val(r.tau.median)*1.5),r.cdf_tau1,'tau cdf');
  chk(j.muPdf(val(r.mu.median)),r.pdf_mu,'mu pdf');
  return out;
}

test('fixture covers k=2, k=3, high heterogeneity, BCG, Normand 1999 and nine tau priors x two effect priors',()=>{
  const ds=new Set(F.cases.map(c=>c.dataset)),pr=new Set(F.cases.map(c=>c.tauPrior.type));
  for(const d of ['k2','k3','highhet','app_example','bcg','normand1999'])assert.ok(ds.has(d),d);
  for(const p of Object.keys(BF.PRIORS))assert.ok(pr.has(p),p);
  assert.equal(F.cases.length,6*9*2);
});

test('engine matches the base-R integrate() reference to 1e-6 on every summary, Bayes factor and density',()=>{
  let worst=[ '',0 ],n=0;
  for(const c of F.cases){
    const id=c.dataset+' '+c.tauPrior.type+' '+c.muPrior.type;
    if(c.result.error){assert.throws(()=>BF.fit(studies(c),{tauPrior:c.tauPrior,muPrior:c.muPrior}),/improper/i,id);continue;}
    for(const [w,d,a,b] of diffs(c)){n++;
      assert.ok(d<=TOL,id+' '+w+': JS '+a+' vs R '+b+' (rel diff '+d+')');
      if(d>worst[1])worst=[id+' '+w,d];}
  }
  console.log('compared',n,'numbers; max rel diff',worst[1].toExponential(2),'at',worst[0]);
});

test('improper posteriors are refused and missing moments are null with a reason, not numbers',()=>{
  assert.throws(()=>BF.fit([{est:.1,se:.2}],{tauPrior:{type:'jeffreys'}}),/improper/i);
  // half-Cauchy, k = 2, flat mu prior: p(tau|y) ~ tau^-3, so E[tau] exists but SD(tau), SD(mu) do not
  const r=BF.fit([{est:-.6,se:.3},{est:.1,se:.45}],{tauPrior:{type:'halfcauchy',scale:.5}});
  assert.ok(Number.isFinite(r.tau.mean));assert.equal(r.tau.sd,null);assert.equal(r.mu.sd,null);
  assert.match(r.tau.notes.sd,/does not exist/);assert.match(r.mu.notes.sd,/does not exist/);
  assert.ok(r.warnings.some(w=>/SD of mu does not exist/.test(w)));
  // proper normal effect prior restores a finite SD of mu
  assert.ok(Number.isFinite(BF.fit([{est:-.6,se:.3},{est:.1,se:.45}],{tauPrior:{type:'halfcauchy',scale:.5},muPrior:{type:'normal',mean:0,sd:2}}).mu.sd));
  assert.throws(()=>BF.fit([{est:.1,se:.2},{est:.3,se:.2}],{tauPrior:{type:'halfnormal',scale:0}}),/scale = 0: must be positive/);
  assert.throws(()=>BF.fit([{est:.1,se:.2},{est:.3,se:-1}],{}),/Study 2 SE = -1: must be positive/);
  assert.throws(()=>BF.fit([{est:.1,se:.2}],{tauPrior:{type:'nope'}}),/Unknown tau prior/);
});

test('full Bayesian intervals are wider than the plug-in conjugate interval for small k (the README caveat)',()=>{
  const s=[{est:-.6,se:.3},{est:.1,se:.45},{est:-.2,se:.25}];
  const r=BF.fit(s,{tauPrior:{type:'halfnormal',scale:.5},muPrior:{type:'normal',mean:0,sd:100}});
  // plug-in at the posterior median of tau
  const t2=r.tau.median**2;let A=1e-4,B=0;for(const x of s){A+=1/(x.se**2+t2);B+=x.est/(x.se**2+t2);}
  assert.ok(r.mu.upper-r.mu.lower>2*1.959963984540054/Math.sqrt(A));
});

function panel(){
  const nodes=new Map();
  function node(id){if(!nodes.has(id)){let html='',text='';nodes.set(id,{id,value:'',checked:false,events:{},attributes:{},
    get innerHTML(){return html;},set innerHTML(v){html=v;text='';},get textContent(){return text;},set textContent(v){text=v;html='';},
    setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}});}return nodes.get(id);}
  const events={},d={createElement:()=>node('section'),getElementById:node,addEventListener:(k,f)=>events[k]=f,body:{appendChild(){}}};
  BF.mount(d);
  const defaults={'f-data':'A, -0.6, 0.3\nB, 0.1, 0.45','bf-prior':'halfnormal','bf-scale':'0.5','bf-df':'3','bf-upper':'2','bf-rate':'2','bf-meanlog':'-1','bf-sdlog':'1','bf-mu0':'0','bf-musd':'4','bf-level':'0.95'};
  for(const [id,v] of Object.entries(defaults))node(id).value=v;
  node('bf-flat').checked=true;
  return {node,events,run:()=>node('bf-run').events.click()};
}

test('UI hook: index.html loads bayes-full.js after the existing panels; panel needs an explicit run and shows tau, mu, predictive, shrinkage and Bayes factors',()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  assert.match(html,/<script src="parity-b2\.js"><\/script>\s*<script src="bayes-full\.js"><\/script>/);
  const h=panel();
  assert.equal(h.node('section').attributes['aria-label'],'Full Bayesian (integrate over tau)');
  assert.match(h.node('section').innerHTML,/Full Bayesian \(integrate over tau\)/);
  for(const p of Object.keys(BF.PRIORS))assert.match(h.node('section').innerHTML,new RegExp('<option value="'+p+'">'));
  assert.equal(h.node('bf-result').innerHTML,'');
  h.run();
  const out=h.node('bf-result').innerHTML;
  for(const s of ['Marginal posterior summaries','tau (heterogeneity SD)','mu (overall effect)','theta new (posterior predictive)','Shrinkage estimates','Bayes factors','95% shortest CrI','95% equal-tailed CrI'])assert.ok(out.includes(s),s);
  const c=F.cases.find(c=>c.dataset==='k2'&&c.tauPrior.type==='halfnormal'&&c.muPrior.type==='flat').result;
  assert.ok(out.includes(String(Number(c.mu.median.toPrecision(6)))),'mu median shown');
  assert.ok(Math.abs(BF.last.mu.median-c.mu.median)<TOL);
});

test('UI hook: labels are escaped, invalid priors refused with the value, results invalidated on change',()=>{
  const h=panel();
  h.node('f-data').value='<img onerror=evil()>, -0.6, 0.3\nB, 0.1, 0.45';h.run();
  assert.ok(h.node('bf-result').innerHTML.includes('&lt;img'));assert.ok(!h.node('bf-result').innerHTML.includes('<img'));
  h.node('section').events.input();assert.equal(h.node('bf-result').innerHTML,'');assert.match(h.node('bf-result').textContent,/Inputs changed/);
  assert.equal(BF.last,null);
  h.run();assert.ok(h.node('bf-result').innerHTML);h.events.click({target:{id:'btn-example'}});assert.match(h.node('bf-result').textContent,/Inputs changed/);
  h.node('bf-prior').value='halft';h.node('bf-df').value='-2';h.run();
  assert.equal(h.node('bf-result').innerHTML,'');assert.match(h.node('bf-result').textContent,/Tau prior df = -2: must be positive/);
  h.node('bf-prior').value='jeffreys';h.node('f-data').value='A, 0.1, 0.2';h.run();
  assert.match(h.node('bf-result').textContent,/improper/i);
});

test('existing plug-in page still loads with the new script and keeps its conjugate output',()=>{
  const {load}=require('./worker-harness.cjs');
  const h=load();
  assert.equal(typeof h.c.BayesFull.fit,'function');
  const p=h.c.__almBayesMA([{est:-.12,se:.2},{est:-.45,se:.22}],{mu0:0,tau0:1,tau2:0.01});
  let A=1,B=0;for(const [y,s] of [[-.12,.2],[-.45,.22]]){A+=1/(s*s+.01);B+=y/(s*s+.01);}
  assert.ok(Math.abs(p.post.mu-B/A)<1e-14);
});

// ---- edge cases vs tests/bayes-full-edge-reference.R (fixtures/bayes-full-edge-reference.json)
const E=require('./fixtures/bayes-full-edge-reference.json');

test('moments that do not exist (heavy tau-posterior tail) are null with a reason, matching the analytic tail argument in R',()=>{
  const row=c=>{const j=BF.fit(studies(c),{tauPrior:c.tauPrior,muPrior:c.muPrior});
    return {j,got:{tau_mean:j.tau.mean,tau_sd:j.tau.sd,mu_mean:j.mu.mean,mu_sd:j.mu.sd,pred_mean:j.pred.mean,pred_sd:j.pred.sd}};};
  for(const c of E.moments){
    const {j,got}=row(c);
    if(Number.isFinite(c.b)){assert.equal(j.tailExponent,c.b,c.id);assert.ok(Math.abs(c.measured_slope-c.b)<1e-3,c.id+' measured slope');}
    for(const [key,ex] of Object.entries(c.exists)){
      const [g,m]=key.split('_');
      if(ex)assert.ok(Number.isFinite(got[key]),c.id+' '+key+' should exist, got '+got[key]);
      else{assert.equal(got[key],null,c.id+' '+key+' does not exist but the engine returned '+got[key]);
        assert.match(j[g].notes[m],/does not exist/,c.id+' '+key+' reason');}
    }
  }
  // the R truncated integral of |mu| grows like log T (1.23 per factor 100): divergent
  const p=E.moments.find(c=>c.id==='k2 Jeffreys flat').truncated_abs_mu_mean;
  for(let i=1;i<p.length;i++)assert.ok(p[i]-p[i-1]>1,'truncated E|mu| keeps growing');
  // and the page shows a note, not a number
  const c=E.moments.find(c=>c.id==='k2 Jeffreys flat'),r=BF.fit(studies(c),{tauPrior:c.tauPrior,muPrior:c.muPrior});
  const html=BF.renderHTML(r,[]);
  assert.match(html,/<th scope="row">mu \(overall effect\)<\/th><td>[^<]*<\/td><td>[^<]*<\/td><td>does not exist \[\d\]<\/td><td>does not exist \[\d\]<\/td>/);
  assert.match(html,/<ol class="bf-notes"><li>The posterior mean of tau does not exist/);
  assert.ok(!/Infinity/.test(html));
});

test('Bayes factors far from 1 are computed on the log scale and match base-R log-scale integrate() to 1e-6',()=>{
  let worst=0;
  for(const c of E.bf){
    const j=BF.fit(studies(c),{tauPrior:c.tauPrior,muPrior:c.muPrior});
    for(const k of ['logml','log_bf_tau0','log_bf_mu0']){
      const d=Math.abs(j[k]-c[k])/Math.max(1,Math.abs(c[k]));worst=Math.max(worst,d);
      assert.ok(d<=TOL,c.id+' '+k+': JS '+j[k]+' vs R '+c[k]);
    }
    // the BF itself is exp(log BF) where representable; never 0 for a finite log BF in range
    if(c.log_bf_tau0>-700)assert.ok(Math.abs(Math.log(j.bf_tau0)-c.log_bf_tau0)<=TOL*Math.max(1,Math.abs(c.log_bf_tau0)),c.id+' bf_tau0 '+j.bf_tau0);
    if(c.log_bf_mu0>-700)assert.ok(Math.abs(Math.log(j.bf_mu0)-c.log_bf_mu0)<=TOL*Math.max(1,Math.abs(c.log_bf_mu0)),c.id+' bf_mu0 '+j.bf_mu0);
  }
  console.log('log BF max rel diff',worst.toExponential(2));
});

test('tiny and huge Bayes factors are displayed in scientific notation from the log, never as 0 or n/a',()=>{
  assert.equal(BF.fmtBF(Math.log(1.5e-12)),'1.500e-12');
  assert.equal(BF.fmtBF(-787.7252783441),'7.857e-343');
  assert.equal(BF.fmtBF(11067.82336*-1),BF.fmtBF(-11067.82336));
  assert.match(BF.fmtBF(-11067.82336),/^\d\.\d{3}e-4807$/);
  assert.equal(BF.fmtBF(Math.log(2.5e7)),'2.500e+7');
  assert.equal(BF.fmtBF(Math.log(0.3792)),'0.3792');
  assert.equal(BF.fmtBF(Math.log(9.99996e-5)),'1.000e-4');
  for(const c of E.bf){
    const html=BF.renderHTML(BF.fit(studies(c),{tauPrior:c.tauPrior,muPrior:c.muPrior}),[]);
    const cell=name=>html.match(new RegExp('<th scope="row">'+name+'</th><td>([^<]*)</td>'))[1];
    for(const [name,lb] of [['BF for tau = 0',c.log_bf_tau0],['BF for mu = 0',c.log_bf_mu0]]){
      const shown=cell(name);
      assert.ok(shown!=='0'&&shown!=='n/a',c.id+' '+name+' shown as '+shown);
      const m=shown.match(/^(\d\.\d+)e([+-]\d+)$/);
      const l10=m?Math.log10(+m[1])+(+m[2]):Math.log10(+shown);
      assert.ok(Math.abs(l10-lb/Math.LN10)<1e-3,c.id+' '+name+' shown as '+shown+' vs log BF '+lb);
    }
    assert.ok(Math.abs(+cell('log BF for tau = 0')-c.log_bf_tau0)<=1e-4*Math.max(1,Math.abs(c.log_bf_tau0)));
  }
});

test('flat effect prior: the tau = 0 Bayes factor is still shown, with a visible note that it rests on the improper prior cancelling and bayesmeta does not report it',()=>{
  const c=F.cases.find(c=>c.muPrior.type==='flat'&&c.result.bf_tau0!=null&&!c.result.error);
  assert.ok(c,'fixture has a flat-mu case with a tau = 0 Bayes factor');
  const j=BF.fit(studies(c),{tauPrior:c.tauPrior,muPrior:c.muPrior});
  assert.ok(Number.isFinite(j.log_bf_tau0)&&j.bf_tau0>0);
  assert.match(j.bf_tau0_note,/improper/);assert.match(j.bf_tau0_note,/bayesmeta does not report it/);
  const html=BF.renderHTML(j,[]);
  const row=html.match(/<th scope="row">BF for tau = 0 \(flat effect prior: see note below\)<\/th><td>([^<]*)<\/td>/);
  assert.ok(row,'BF row points to the note');assert.notEqual(row[1],'n/a');
  assert.equal(row[1],BF.fmtBF(j.log_bf_tau0));
  const note=html.match(/<p class="bf-flat-note" role="note">([^<]*)<\/p>/);
  assert.ok(note,'note is rendered');
  assert.match(note[1],/improper/);assert.match(note[1],/cancelling/);assert.match(note[1],/bayesmeta does not report it/);
  // a proper normal effect prior: no note, row label unchanged
  const n=F.cases.find(c=>c.muPrior.type==='normal'&&c.result.bf_tau0!=null&&!c.result.error);
  const jn=BF.fit(studies(n),{tauPrior:n.tauPrior,muPrior:n.muPrior});
  assert.equal(jn.bf_tau0_note,null);
  const hn=BF.renderHTML(jn,[]);
  assert.ok(!/bf-flat-note/.test(hn));assert.match(hn,/<th scope="row">BF for tau = 0<\/th>/);
});

// Heavy tau tail just inside the moment boundary: the grid stops at RMS(SE) * e^80, and with
// p(tau | y) ~ tau^-3.01 that cut drops ~46% of E[tau^2]. One study and a flat mu prior: the tau
// posterior is the prior, so (R, exact): E[tau] = 0.70400455 (integrate), E[tau^2] = 0.25*2.01/0.01 = 50.25,
// SD(tau) = 7.05367830, SD(mu) = sqrt(0.04 + 50.25) = 7.09154426, SD(pred) = sqrt(0.04 + 2*50.25) = 10.02696365.
test('moments near the existence boundary include the tail beyond the grid', () => {
  const j = BF.fit([{ est: 0.1, se: 0.2 }], { tauPrior: { type: 'halft', scale: 0.5, df: 2.01 }, muPrior: { type: 'flat' } });
  const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
  assert.ok(rel(j.tau.mean, 0.70400455) < 1e-5, 'tau mean ' + j.tau.mean);
  assert.ok(rel(j.tau.sd, 7.05367830) < 1e-4, 'tau sd ' + j.tau.sd);
  assert.ok(rel(j.mu.sd, 7.09154426) < 1e-4, 'mu sd ' + j.mu.sd);
  assert.ok(rel(j.pred.sd, 10.02696365) < 1e-4, 'pred sd ' + j.pred.sd);
  assert.ok(Math.abs(j.mu.mean - 0.1) < 1e-9, 'mu mean ' + j.mu.mean);
});
