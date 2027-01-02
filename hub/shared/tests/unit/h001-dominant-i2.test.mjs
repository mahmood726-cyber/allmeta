import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadEngine } from './p05-heterogeneity-engine.mjs';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const C = require('../../../../shared/ma-core.js');
const H = require('../../../../shared/heterogeneity-ci.js');
const Q = require('../../../../shared/quantile-ma-v1.js');
const P = require('../../../../shared/pima.js');
const more = require('../../../../heterogeneity/tau2-more-panel.js');
const ref = JSON.parse(readFileSync(new URL('./h001-dominant-i2-reference.json', import.meta.url), 'utf8'));
const close = (a,b,tol=1e-6) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<=tol, `${a} vs R ${b} (absolute tolerance ${tol})`);
const studies = c => c.yi.map((est,i)=>({est,se:c.se[i],v:c.se[i]**2}));
const shared = ['shared/ma-core.js','shared/heterogeneity-ci.js'];

for (const c of ref.cases) {
  const e=c.expected, v=c.se.map(s=>s*s);
  test(`H001 shared pool and Q-profile: ${c.name}`, () => {
    const r=C.pool(c.yi,v,{method:'PM'}), ci=H.qProfileCI(studies(c));
    for(const key of ['tau2','mu','se','ciLo','ciHi','Q','I2']) close(r[key],e[key],c.name==='three-study'?1e-4:1e-6);
    close(ci.s2,e.typicalVariance);
    for(const key of ['tau2Lo','tau2Hi','I2Lo','I2Hi']) close(ci[key],e[key],1e-4);
  });
  test(`H001 heterogeneity actual page engine: ${c.name}`, () => {
    const r=loadEngine()(c,'pm');
    close(r.sum.vTypical,e.typicalVariance); close(r.sum.I2Model,e.I2,1e-4);
    close(r.sum.mu,e.mu,1e-4); close(r.tau2,e.tau2,1e-4);
    close(r.qpci.I2Lo,e.I2Lo,1e-4); close(r.qpci.I2Hi,e.I2Hi,1e-4);
  });
  test(`H001 standalone typical-variance copies: ${c.name}`, () => {
    close(P.i2h(c.se,e.tau2),e.I2);
    close(more._typicalVar(v),e.typicalVariance);
    // Exercise private pure functions from shipped source, without copying math
    // or adding production exports solely for a regression test.
    for (const [file,name] of [['shared/rate-glmm.js','typicalV'],['heterogeneity/tau2-ci-panel.js','typicalVar']]) {
      const src=readFileSync(new URL('../../../../'+file,import.meta.url),'utf8');
      const start=src.indexOf('  function '+name+'('), end=src.indexOf('\n  function ',start+1);
      assert.ok(start>=0 && end>start);
      const f=vm.runInNewContext(src.slice(start,end)+'\n'+name);
      close(f(v),e.typicalVariance);
    }
  });
}

test('H001 exact quantile input: engine and rendered I2 agree with R', () => {
  const c=ref.cases[0], r=Q.analyze({quantiles:[.25,.75],studies:studies(c).map(s=>({est:[s.est,s.est],se:[s.se,s.se]}))});
  for(const p of r.profile) { close(p.i2,c.expected.I2); close(p.est,c.expected.mu); close(p.tau2,c.expected.tau2); }
  const page=loadPage('quantile-ma/index.html',{shared:['shared/ma-core.js','shared/quantile-ma-v1.js'],pick:s=>s.includes('AlmQuantileMA.analyze')});
  page.el('f-quantiles').value='0.25,0.75';
  page.el('f-data').value='precise,0,1e-10,0,1e-10\nother,10,1,10,1';
  page.fire('btn-run');
  assert.equal((text(page.el('result').innerHTML).match(/99%/g)||[]).length,2);
});

test('H001 workbench copy: same input and R I2 interval', () => {
  const page=loadPage('workbench/index.html',{shared,pick:s=>s.includes('function poolAll(')});
  const c=ref.cases[0], r=page.ctx.__almWorkbench(studies(c));
  for(const [key,rkey] of [['I2tau','I2'],['I2Lo','I2Lo'],['I2Hi','I2Hi']]) close(r[key],c.expected[rkey],1e-4);
});

test('H001 forest and multiplicative pooling copies preserve the fit and correct I2', () => {
  const c=ref.cases[0], e=c.expected, v=c.se.map(s=>s*s);
  const forest=require('../../../../forest-plot/pooling-options.js').analyze(studies(c),{method:'PM'});
  close(forest.het.I2_tau2,e.I2); close(forest.random.est,e.mu);
  const user=require('../../../../multiplicative-ma/user-weights.js').fit(c.yi,v,{method:'PM'});
  close(user.I2,e.I2); close(user.H2,100);
});

test('H001 embedded core and dose-response heterogeneity copy', () => {
  const c=ref.cases[0], e=c.expected, v=c.se.map(s=>s*s);
  const html=readFileSync(new URL('../../../../nma-dose-response-app/nma-studio-standalone.html',import.meta.url),'utf8');
  const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  const src=scripts.find(s=>s.includes('function pool(yi, vi, opts)'));
  assert.ok(src);
  const ctx=vm.createContext({}); vm.runInContext(src,ctx);
  close(ctx.AlmMaCore.pool(c.yi,v,{method:'PM'}).I2,e.I2);
  const app=readFileSync(new URL('../../../../nma-dose-response-app/app.js',import.meta.url),'utf8');
  const start=app.indexOf('  function rmaHeterogeneity('), end=app.indexOf('\n  // Upper-alpha',start);
  assert.ok(start>=0 && end>start);
  const f=vm.runInNewContext(app.slice(start,end)+'\nrmaHeterogeneity');
  close(f(c.yi,v,e.tau2).I2,e.I2); close(f(c.yi,v,e.tau2).H2,100);
});

test('H001 scaled multilevel copy preserves finite typical variance', () => {
  const c=ref.cases.find(c=>c.name==='three-study');
  const rows=studies(c).map((s,i)=>({y:s.est,v:s.v,cluster:i<2?'A':'B'}));
  const r=require('../../../../multilevel-ma/likelihood-panel.js').fit(rows,{method:'ML',test:'z'});
  close(r.I2.typicalV,c.expected.typicalVariance);
});

test('H001 forest headline and GOSH estimator copies', () => {
  const c=ref.cases[0], html=readFileSync(new URL('../../../../forest-plot/index.html',import.meta.url),'utf8');
  const functions=['computeQ','poolRE_PM'].map(name=>{
    const src=html.match(new RegExp('    function '+name+'\\([\\s\\S]*?\\n    }'))?.[0];
    assert.ok(src,name); return src;
  }).join('\n');
  const pool=vm.runInNewContext(functions+'\npoolRE_PM',{window:{AlmMaCore:C}});
  close(pool(studies(c)).I2,c.expected.I2);
  const r=require('../../../../gosh/estimators.js').fitSubset(c.yi,c.se.map(s=>s*s),'PM');
  close(r.I2,c.expected.I2); close(r.H2,100);
});

test('H001 remaining standalone typical-variance blocks match R', () => {
  // Isolated conversion checks: these different study designs are not whole-model parity tests.
  const c=ref.cases[0], vi=c.se.map(s=>s*s);
  const read=p=>readFileSync(new URL('../../../../'+p,import.meta.url),'utf8');
  const living=read('living-meta/living-meta-complete.html');
  const start=living.indexOf('    if (k >= 2) {',living.indexOf('  LMA.metaAnalysis = function'));
  const stop=living.indexOf('\n      I2 =',start);
  close(vm.runInNewContext(living.slice(start,stop)+'\n s2; }',{k:2,vi,sumWFE:vi.reduce((s,v)=>s+1/v,0),sumW2FE:vi.reduce((s,v)=>s+1/(v*v),0)}),c.expected.typicalVariance);
  const rare=read('rare-events-glmm/umrs.js');
  const rstart=rare.indexOf('    const sw = vi.reduce'), rend=rare.indexOf('    const llML',rstart);
  assert.ok(rstart>=0 && rend>rstart);
  close(vm.runInNewContext(rare.slice(rstart,rend)+'\nvt',{vi,k:2}),c.expected.typicalVariance);
  const hta=read('HTA/src/engine/metaMethods.js');
  const method=hta.slice(hta.indexOf('    calculateI2CI_QProfile(studies, Q, df) {'));
  const weights=method.slice(method.indexOf('        const w ='),method.indexOf('        // Calculate chi-squared'));
  const typical=method.slice(method.indexOf('        // Convert to I'),method.indexOf('        const I2_lower ='));
  assert.ok(weights && typical);
  close(vm.runInNewContext(weights+typical+'\ntypicalVar',{studies:studies(c),n:2}),c.expected.typicalVariance);
});

test('H001 multiplicative RE options match R', () => {
  const re = require('../../../../multiplicative-ma/re-options.js');
  for (const c of ref.cases) {
    const v = c.se.map(s => s * s);
    const fit = C.pool(c.yi, v, {method:'PM'});
    const extended = re.extend(fit, c.yi, v, 'z', .95);
    close(extended.I2, c.expected.I2, 1e-6);
    close(extended.H2, 1 + c.expected.tau2 / c.expected.typicalVariance, 1e-6);
  }
});

test('H001 HTA three-level typical variance matches R', () => {
  const source = readFileSync(new URL('../../../../HTA/src/engine/advancedMeta.js', import.meta.url), 'utf8');
  const start = source.indexOf('        const fw =');
  const end = source.indexOf('        const I2Level2 =', start);
  assert.ok(start >= 0 && end > start);
  for (const c of ref.cases) {
    const v = c.se.map(s => s * s);
    close(vm.runInNewContext(source.slice(start, end) + '\ntypicalV', {
      n:v.length, data:v.map(vi => ({vi})), opts:{viVar:'vi'}
    }), c.expected.typicalVariance);
  }
});

test('H001 prediction-model pooling copy matches R', () => {
  const model = require('../../../../shared/prediction-model.js');
  for (const c of ref.cases) {
    const r = model.pool(c.yi, c.se, {method:'PM',test:'z'});
    close(r.I2,c.expected.I2); close(r.b,c.expected.mu);
    close(r.tau2,c.expected.tau2,1e-4);
  }
});


test('H001 dependent-correlation typical variance matches R', () => {
  const src=readFileSync(new URL('../../../../correlation-ma/dep-core.js',import.meta.url),'utf8');
  const start=src.indexOf('    var swt ='), end=src.indexOf('    return {',start);
  assert.ok(start>=0 && end>start);
  for(const c of ref.cases) close(vm.runInNewContext(src.slice(start,end)+'\ntypical', {
    rows:c.yi.map((y,i)=>({y,v:c.se[i]**2})),df:c.yi.length-1,sb:0,sw:0
  }),c.expected.typicalVariance);
});

test('H001 DTA univariate interval conversion matches R', () => {
  const src=readFileSync(new URL('../../../../dta-sroc/uni-panel.js',import.meta.url),'utf8');
  const ciStart=src.indexOf('      const ci = qProfile(');
  const stableStart=src.lastIndexOf('      let prefix =',ciStart);
  const start=stableStart>=0?stableStart:ciStart, end=src.indexOf('      Object.assign(out',start);
  assert.ok(start>=0 && end>start);
  for(const c of ref.cases) {
    const v=c.se.map(s=>s*s),wf=v.map(x=>1/x),sum=a=>a.reduce((s,x)=>s+x,0);
    close(vm.runInNewContext(src.slice(start,end)+'\nvt', {
      y:c.yi,v,k:v.length,level:.95,wf,swf:sum(wf),sum,qProfile:()=>({})
    }),c.expected.typicalVariance);
  }
});
