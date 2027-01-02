import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';
const require = createRequire(import.meta.url);
const core = require('../../../../shared/ma-core.js');
const Q = require('../../../../shared/quantile-ma-v1.js');
const y = Array.from({length:8}, (_,i)=>.2 + (i-3.5)*.00416), v = y.map(()=>.01);
const width = r=>r.ciHi-r.ciLo;

test('1: k=10 page chips agree with the exact expectations in the browser spec', () => {
  const p=loadPage('pubbias-tests/index.html',{shared:['shared/ma-core.js','shared/selmodel.js'],pick:s=>s.includes('window.__almPubBiasEngine = {')});
  const old=p.ctx.alm; p.ctx.alm=new Proxy({}, {get:(t,k)=>k==='analysisLifecycle'?f=>f:old[k]});
  vm.runInContext([...p.html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('window.__almPubBiasEngine = {')),p.ctx);
  const fixture=JSON.parse(readFileSync(new URL('../../../../pubbias-tests/validate/b3-small-k.json',import.meta.url),'utf8')).datasets.k10_asymmetric;
  p.el('format').value='te-se'; p.el('src').value=fixture.yi.map((y,i)=>`${y},${fixture.sei[i]}`).join('\n'); p.fire('btn-run');
  const spec=readFileSync(new URL('../pubbias-small-k-caution.spec.mjs',import.meta.url),'utf8');
  const expected=[...spec.matchAll(/toHaveText\('([^']+)'\)/g)].map(m=>m[1]);
  assert.equal(expected.length,2);
  for(const [i,name] of ['Egger (generic)','Begg-Mazumdar'].entries()) {
    const row=p.el('body').innerHTML.split('<tr>').find(s=>s.includes(name)); assert.ok(row);
    const chip=text(row.match(/<span class="chip[^>]*>([\s\S]*?)<\/span>/)[1]);
    assert.equal(chip,expected[i]);
  }
});

test('2: quantile PM+KH has the variance floor on near-homogeneous studies',()=>{
  const r=Q.analyze({quantiles:[.25,.75],studies:y.map(e=>({est:[e,e+.1],se:[.1,.1]}))}).profile[0];
  const wald=core.pool(y,v,{method:'PM'}), floor=core.pool(y,v,{method:'PM',knha:true,knhaFloor:true});
  assert.ok(width(r)>=width(wald),`${width(r)} < Wald ${width(wald)}`);
  assert.ok(Math.abs(width(r)-width(floor))<1e-12);
});

test('2: RMST PM+KH uses the floor and exports a matching R check',()=>{
  const p=loadPage('rmst-ma/index.html',{shared:['shared/ma-core.js','rmst-ma/qnorm-as241.js'],pick:s=>s.includes('function run()')});
  p.el('f-method').value='PM';p.el('f-ci').value='knha';p.el('f-data').value=y.map((e,i)=>`S${i},${e},.1`).join('\n');p.fire('f-ci','change');
  const r=p.ctx._almLastRMST(), floor=core.pool(y,v,{method:'PM',knha:true,knhaFloor:true});
  assert.ok(Math.abs(width(r)-width(floor))<1e-12,`width=${width(r)}, floored=${width(floor)}`);
  const script=require('../../../../rmst-ma/r-check.js').buildScript(p.ctx.__almRmstRState());
  assert.match(script,/max\(1,/);
});

function tsa(data,alpha='.05') {
  const state={data:data.split('\n').map((r,i)=>`S${i},${r}`).join('\n'),alpha,model:'FE',risMode:'manual',risManual:'1',diversity:'1',power:'.8',delta:'.2'};
  return loadPage('tsa/index.html',{shared:['shared/sequential-ma.js','shared/upper-tail.js'],pick:s=>s.includes('__almTsaCompute'),storage:{'tsa-v1':JSON.stringify(state)}});
}
test('3: TSA says when alpha was already spent at an earlier look, and keeps the final boundary (TSA program, RTSA inference())',()=>{
  const first=tsa('0,1');assert.equal(first.ctx.__almTsaRState().page.crossed,false);
  const p=tsa('0,1\n4,1');
  assert.ok(Math.abs(p.ctx.__almTsaRState().page.bnd-first.ctx.__almTsaRState().page.bnd)<1e-9);
  assert.match(text(p.el('stats-wrap').innerHTML),/used up all of alpha/);
  assert.doesNotMatch(text(first.el('stats-wrap').innerHTML),/used up all of alpha/);
  assert.equal(tsa('4,1').ctx.__almTsaRState().page.crossed,true);
});
for(const alpha of ['0','-0.1','0.5','1','NaN','','0.05junk']) test(`3: TSA refuses invalid alpha ${JSON.stringify(alpha)}`,()=>{
  const p=tsa('0,1\n4,1',alpha);
  assert.equal(p.ctx.__almTsaRState(),null);
  assert.match(text(p.el('warn-banner').innerHTML),/alpha.*greater than 0.*less than 0.5/i);
});
for(const cells of ['0,0,0,0','0,2,0,3','2,0,3,0']) test(`3: HSROC rejects empty denominators ${cells}`,()=>{
  const p=loadPage('hsroc/index.html',{shared:['shared/dta-columns.js','shared/dta-bivariate.js','shared/upper-tail.js','shared/threshold-screen.js'],pick:s=>s.includes('"hsroc-v1"')});
  p.ctx.__almRestore({data:[1,2,3].map(i=>`S${i},${cells}`).join('\n'),title:''});
  assert.equal(p.ctx.__almResults().k,0);
  assert.equal(p.ctx.__almResults().pool_se,null);
  assert.equal(p.el('summary-wrap').innerHTML,'');
  assert.match(p.el('warn-banner').textContent,/TP\+FN.*FP\+TN.*positive/);
});

test('4: perfect correlations at n>=10 display a p bound, never exact zero',()=>{
  require('../../../../shared/upper-tail.js');const T=require('../../../../shared/threshold-screen.js');
  for(const n of [10,20]) for(const sign of [-1,1]) {
    const x=Array.from({length:n},(_,i)=>i),r=T.compute(x,x.map(v=>sign*v));
    assert.match(T.describe(r),/p < 1e-6/);assert.doesNotMatch(T.describe(r),/p = 0/);
  }
  assert.match(T.describe({rho:.1,n:10,p:.1234,method:'test'}),/p = 0.1234/);
});
