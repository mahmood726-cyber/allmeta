// Multimodal marginal posteriors in the Full Bayesian (integrate over tau)
// mode, against the base-R dense-grid + optimize() reference
// (tests/bayes-full-multimodal-reference.R -> fixtures/bayes-full-multimodal-reference.json).
// Example: y = 1, 1.2, 0.9 (SE 0.1), mu ~ N(0, 0.3^2), tau ~ half-Cauchy(0.5):
// the posterior of mu has local modes near 0.557 and 0.941 (global).
// Control: same data, mu ~ N(0, 4^2): unimodal.
// Tolerance: |JS - R| / max(1, |R|) <= 1e-6 for modes, HPD-set ends and the
// shortest single interval.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const BF=require('../bayes-full.js');
const R=require('./fixtures/bayes-full-multimodal-reference.json');
const TOL=1e-6;
const studies=R.data.y.map((y,i)=>({label:'S'+(i+1),est:y,se:R.data.se[i]}));
const fit=(c,extra)=>BF.fit(studies,Object.assign({tauPrior:R.data.tauPrior,muPrior:c.muPrior},extra||{}));
const near=(a,b,what)=>assert.ok(Math.abs(a-b)/Math.max(1,Math.abs(b))<=TOL,what+': JS '+a+' vs R '+b);

test('bimodal mu posterior: every local mode found, the global one (0.94, not 0.56) reported as the mode, matching base R',()=>{
  const c=R.bimodal,j=fit(c);
  assert.equal(c.mu.modes.length,2,'R finds two local modes of mu');
  assert.ok(Array.isArray(j.mu.modes),'engine lists local modes');
  assert.equal(j.mu.modes.length,2,'engine finds both local modes of mu');
  c.mu.modes.forEach((m,i)=>near(j.mu.modes[i],m,'mu local mode '+(i+1)));
  const g=c.mu.modes[c.mu.value.indexOf(Math.max(...c.mu.value))];
  near(j.mu.mode,g,'mu global mode');
  assert.ok(j.mu.mode>0.9,'mode is the higher peak near 0.94, got '+j.mu.mode);
  assert.equal(j.mu.multimodal,true);
  assert.match(j.mu.notes.mode,/^The posterior of mu is multimodal; local modes at 0\.5566, 0\.9406 \(global mode 0\.9406\)/);
  assert.ok(j.warnings.includes(j.mu.notes.mode),'note is in the engine warnings');
  // tau and the predictive are unimodal here; their modes still match R
  for(const g of ['tau','pred']){
    assert.equal(c[g].modes.length,1,'R: '+g+' unimodal');assert.equal(j[g].multimodal,false,g);
    assert.equal(j[g].notes.mode,undefined);near(j[g].mode,c[g].modes[0],g+' mode');
  }
});

test('bimodal mu at level 0.5: highest-density set is a union of two intervals; the shortest single interval is labelled as such (both match base R)',()=>{
  const c=R.bimodal,j=fit(c,{level:0.5});
  assert.equal(c.level50.hpd.length,2,'R: HPD set has two pieces');
  assert.equal(j.mu.hpd.length,2,'engine HPD set has two pieces');
  c.level50.hpd.forEach((r,i)=>{near(j.mu.hpd[i][0],r[0],'HPD piece '+(i+1)+' lower');near(j.mu.hpd[i][1],r[1],'HPD piece '+(i+1)+' upper');});
  near(j.mu.slower,c.level50.single[0],'shortest single interval lower');
  near(j.mu.supper,c.level50.single[1],'shortest single interval upper');
  assert.ok(Math.abs(j.muCdf(j.mu.supper)-j.muCdf(j.mu.slower)-0.5)<1e-9);
  assert.match(j.mu.notes.mode,/shortest CrI shown is the shortest single interval; the highest-posterior-density set is the union 0\.4756 to 0\.7015 and 0\.7094 to 1\.001\./);
  const html=BF.renderHTML(j,[]);
  assert.match(html,/<th scope="row">mu \(overall effect\)<\/th><td>0\.940619 \(global; multimodal: see note\)<\/td>/);
  assert.match(html,/<td>0\.483213 to 1\.00031 \(single interval; HPD set: see multimodality note\)<\/td>/);
  assert.match(html,/<ul class="bf-multimodal" role="note"><li>The posterior of mu is multimodal; local modes at 0\.5566, 0\.9406/);
});

test('bimodal mu at 95%: the page shows the multimodality note and the global mode; the HPD set is one interval there',()=>{
  const j=fit(R.bimodal);
  assert.equal(j.mu.hpd.length,1);
  assert.equal(j.mu.slower,j.mu.hpd[0][0]);assert.equal(j.mu.supper,j.mu.hpd[0][1]);
  const html=BF.renderHTML(j,[]);
  assert.match(html,/<td>0\.940619 \(global; multimodal: see note\)<\/td>/);
  assert.match(html,/role="note"><li>The posterior of mu is multimodal; local modes at 0\.5566, 0\.9406 \(global mode 0\.9406\)\. The highest-posterior-density set is a single interval/);
  assert.ok(!/single interval; HPD set/.test(html));
  // the note is not duplicated in the general warnings list
  assert.equal((html.match(/is multimodal/g)||[]).length,1);
});

test('unimodal control (mu ~ N(0, 4^2)): one mode each, matching base R, no multimodality note',()=>{
  const c=R.control,j=fit(c);
  for(const g of ['tau','mu','pred']){
    assert.equal(c[g].modes.length,1,'R: '+g+' unimodal');
    assert.deepEqual(j[g].modes.length,1,g);assert.equal(j[g].multimodal,false);
    near(j[g].mode,c[g].modes[0],g+' mode');assert.equal(j[g].notes.mode,undefined);
    assert.deepEqual(j[g].hpd,[[j[g].slower,j[g].supper]]);
  }
  const html=BF.renderHTML(j,[]);
  assert.ok(!/multimodal/.test(html));
});

test('tau with a boundary mode at 0 and an interior mode is flagged multimodal (fixture case k3, exponential(2) prior)',()=>{
  const r=BF.fit([{est:.2,se:.1},{est:-.3,se:.2},{est:.7,se:.4}],{tauPrior:{type:'exponential',rate:2}});
  assert.equal(r.tau.modes.length,2);assert.equal(r.tau.modes[0],0);
  assert.ok(r.tauPdf(0)>r.tauPdf(0.01)&&r.tauPdf(0.01)<r.tauPdf(r.tau.mode));
  assert.match(r.tau.notes.mode,/^The posterior of tau is multimodal; local modes at 0, 0\.2433/);
});
