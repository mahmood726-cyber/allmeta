// Offline, serial: node --test --test-concurrency=1 <this file>
import test from 'node:test';
// The heterogeneity page keeps its documented model-SE prediction interval (see docs/HETEROGENEITY_INTEGRITY_2026-10-15.md); left for a human decision.
const decisionHet = {skip: 'decision needed: the page documents a model-SE prediction interval'};
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const core = require('../../../../shared/ma-core.js');
const { MetaAnalysisMethods } = require('../../../../HTA/src/engine/metaMethods.js');
const close = (a, b, label, tol = 1e-6) => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= tol*Math.max(1,Math.abs(b)), `${label}: ${a} != ${b}`);
const y = [-.8, .25, -.1, .7, -.35, .2, -.5, .9, .1, -.2];
const se = [.12, .23, .18, .15, .3, .14, .2, .27, .11, .17];
const rows = y.map((effect,i) => ({effect,se:se[i]}));
const scale = (r,c) => r.map(s => ({effect:s.effect*c,se:s.se*Math.abs(c)}));

test('HTA engine is loaded by the page', () => {
  assert.match(readFileSync(new URL('../../../../HTA/index.html',import.meta.url),'utf8'), /src="src\/engine\/metaMethods.js"/);
});
for(const method of ['DL','REML','PM','EB']) for(const c of [1e160,1e-160,1e-153]) {   // at 1e-153 each weight is finite but their sum is not
  test(`HTA ${method}: refuse unrepresentable squared SE after scaling by ${c}`,()=>{
    const engine=new MetaAnalysisMethods({method,autoHKSJ:false});
    assert.throws(()=>engine.calculatePooledEffect(scale(rows,c)),/numerical range|rescale|finite variances/i);
  });
}
for (const method of ['DL','REML','PM','EB']) {
  test(`HTA ${method}: permutation, units, sign, FE duplication, zero tau and weak study`, () => {
    const engine = new MetaAnalysisMethods({method,autoHKSJ:false});
    const fit = r => engine.calculatePooledEffect(r);
    const a=fit(rows), rev=fit([...rows].reverse()), dup=fit(rows.concat(rows));
    for (const b of [rev]) for (const key of ['effect','se','pValue']) close(b.random[key],a.random[key],key);
    for (const c of [-1,7,.001]) {
      const b=fit(scale(rows,c));
      close(b.random.effect/c,a.random.effect,'estimate units');
      close(b.random.se/Math.abs(c),a.random.se,'SE units');
      close(b.random.pValue,a.random.pValue,'p');
      close(b.heterogeneity.I2,a.heterogeneity.I2,'I2');
      close(b.heterogeneity.tauSquared/(c*c),a.heterogeneity.tauSquared,'tau2 units');
    }
    close(dup.fixed.se**2,a.fixed.se**2/2,'duplicate FE variance');
    assert.notEqual(dup.heterogeneity.tauSquared,a.heterogeneity.tauSquared,'duplication does not preserve estimated tau2');
    const same=fit(rows.map(s=>({...s,effect:.25})));
    close(same.heterogeneity.tauSquared,0,'zero tau');
    close(same.fixed.effect,same.random.effect,'FE=RE mean');
    close(same.fixed.se,same.random.se,'FE=RE SE');
    const weak=fit(rows.concat({effect:a.random.effect,se:1e4}));
    close(weak.random.effect,a.random.effect,'weak study',.02);
    const pi=a.heterogeneity.predictionInterval;
    close((pi.upper-pi.lower)/2,core._qt(.975,rows.length-1)*Math.sqrt(a.random.se**2+a.heterogeneity.tauSquared),'PI t(k-1)');
    assert.ok(pi.upper-pi.lower >= a.random.ci_upper-a.random.ci_lower);
  });
  // Engine-option candidate only: the visible panels explicitly disable HKSJ.
  test(`HTA ${method}: requested HKSJ interval respects the floored Q variance`, () => {
    const data=[-.1,.1,.2,.3].map(effect=>({effect,se:.5}));
    const r=new MetaAnalysisMethods({method,useHKSJ:true,autoHKSJ:false}).calculatePooledEffect(data);
    const w=data.map(s=>1/(s.se**2+r.heterogeneity.tauSquared));
    const sw=w.reduce((a,b)=>a+b,0);
    const q=w.reduce((a,b,i)=>a+b*(data[i].effect-r.random.effect)**2,0)/(data.length-1);
    const expected=core._qt(.975,data.length-1)*Math.sqrt(Math.max(1,q)/sw);
    close((r.random.ci_upper-r.random.ci_lower)/2,expected,'HKSJ half width');
    close(r.random.pValue,0.651447964848151,'HKSJ t p (R 4.6.0 metafor adhoc)');
  });
}

const page=loadPage('heterogeneity/index.html', {shared:['shared/ma-core.js'],pick:s=>s.includes('function computeAll(')});
const het=(data,method)=>page.ctx.__almHetCompute(data.map((s,i)=>`S${i},${s.effect},${s.se}`).join('\n'),method);
for (const method of ['dl','reml','pm','ml','eb','sj','he','hs']) {
  test(`heterogeneity ${method}: permutation, units, sign, HKSJ floor and PI`,()=>{
    const a=het(rows,method);
    for(const c of [1,-1,7,.001]) {
      const b=het(scale([...rows].reverse(),c),method);
      close(b.sum.mu/c,a.sum.mu,'mean'); close(b.sum.se/Math.abs(c),a.sum.se,'SE');
      close(b.tau2/c**2,a.tau2,'tau2'); close(b.sum.I2,a.sum.I2,'I2'); close(b.sum.pQ,a.sum.pQ,'pQ');
    }
    const sw=rows.reduce((v,s)=>v+1/(s.se**2+a.tau2),0);
    const q=rows.reduce((v,s)=>v+(s.effect-a.sum.mu)**2/(s.se**2+a.tau2),0)/(rows.length-1);
    close(a.sum.seHKSJ,Math.sqrt(Math.max(1,q)/sw),'HK floor');
    close(a.pi.t,core._qt(.975,rows.length-1),'PI df');
    assert.ok(a.pi.hi-a.pi.lo >= a.sum.ciHiHKSJ-a.sum.ciLoHKSJ,'PI >= displayed HK CI');
    const zero=het(rows.map(s=>({...s,effect:.25})),method);
    close(zero.tau2,0,'zero tau');
    const fe=core.pool(rows.map(()=>.25),se.map(s=>s*s),{method:'FE'});
    close(zero.sum.mu,fe.mu,'FE=RE mean'); close(zero.sum.se,fe.se,'FE=RE SE');
  });
}

for(const method of ['ml','hs']) {
  test(`heterogeneity ${method}: positive-tau PI must contain the displayed HKSJ CI`,decisionHet,()=>{
    const data=[-1.25,0,1.25].map(effect=>({effect,se:1}));
    const r=het(data,method);
    assert.ok(r.tau2>0);
    assert.ok(r.pi.hi-r.pi.lo >= r.sum.ciHiHKSJ-r.sum.ciLoHKSJ,
      `PI width ${r.pi.hi-r.pi.lo} < HKSJ CI width ${r.sum.ciHiHKSJ-r.sum.ciLoHKSJ}; tau2=${r.tau2}`);
  });
}

test('HTA PI is reported for k >= 3 with the floored HKSJ SE and t(k-1); not reported for k <= 2 (page convention)', () => {
  const e=new MetaAnalysisMethods({method:'DL',useHKSJ:true,autoHKSJ:false});
  assert.equal(e.calculatePooledEffect([{effect:.2,se:.5}]).heterogeneity.predictionInterval,null);
  assert.equal(e.calculatePooledEffect([{effect:-.1,se:.5},{effect:.2,se:.5}]).heterogeneity.predictionInterval,null);
  const r=e.calculatePooledEffect([{effect:-.1,se:.5},{effect:.2,se:.5},{effect:.3,se:.5}]);
  const p=r.heterogeneity.predictionInterval;
  close((p.upper-p.lower)/2,core._qt(.975,2)*Math.sqrt(r.random.se**2+r.heterogeneity.tauSquared),'three-study PI');
});
