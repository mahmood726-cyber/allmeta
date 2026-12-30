import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const require=createRequire(import.meta.url);
const accuracy=require('../../../../shared/effect-size-accuracy.js');
const ctx={window:{},document:{readyState:'loading',addEventListener(){}}};vm.createContext(ctx);
const src=f=>readFileSync(new URL(`../../../../effect-size-converter/${f}`,import.meta.url),'utf8');
for(const file of ['../shared/effect-size-accuracy.js','es-plus.js','correlation-escalc.js'])vm.runInContext(src(file),ctx,{filename:file});
const E=ctx.window.AlmEsPlus;
const html=src('index.html'),a=html.indexOf('// --- math helpers ---'),b=html.indexOf('// --- derive SE from',a);
assert.ok(a>0&&b>a);
const main=vm.runInNewContext(`(function(){${html.slice(a,b)};return {convert,withCI};})()`,{AlmEffectAccuracy:accuracy,document:{getElementById:id=>({value:({'in-smd-kind':'d','der-n1':'50','der-n2':'70'})[id]||''})}});
const close=(a,b,label)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),`${label}: ${a} != ${b}`);
test('converter extensions are page script targets',()=>{for(const file of ['es-plus.js','correlation-escalc.js'])assert.ok(html.includes(`src="${file}"`));});
for(const measure of ['OR','RR','RD','PETO','AS','PHI','ZPHI','YUQ','YUY','PBIT','OR2DN','OR2DL']) {
  test(`converter ${measure}: arm reversal preserves variance and reverses effect`,()=>{
    for(const cells of [{ai:4,bi:46,ci:9,di:61},{ai:0,bi:50,ci:3,di:67}]) {
      const r=E.compute(measure,cells),s=E.compute(measure,{ai:cells.ci,bi:cells.di,ci:cells.ai,di:cells.bi});
      close(r.yi,-s.yi,'effect');close(r.vi,s.vi,'variance');
    }
  });
}
test('converter OR uses log scale and correction only when a cell is zero',()=>{
  for(const cells of [[4,46,9,61],[0,50,3,67]]) {
    const [a,b,c,d]=cells,z=cells.includes(0)?.5:0;
    const r=E.compute('OR',{ai:a,bi:b,ci:c,di:d});
    close(r.yi,Math.log((a+z)*(d+z)/((b+z)*(c+z))),'log OR');
    close(r.vi,cells.reduce((s,v)=>s+1/(v+z),0),'log OR variance');
  }
});
for(const measure of ['MD','SMD','SMDH','SMD1','SMD1H','ROM','VR','CVR']) {
  test(`converter ${measure}: measurement-unit invariance`,()=>{
    const v={m1i:12,m2i:9,sd1i:3,sd2i:2,n1i:50,n2i:70},a=E.compute(measure,v);
    for(const c of [.001,7,1e100,1e-100]) {
      const b=E.compute(measure,{...v,m1i:v.m1i*c,m2i:v.m2i*c,sd1i:v.sd1i*c,sd2i:v.sd2i*c});
      const f=measure==='MD'?c:1;
      close(b.yi/f,a.yi,'estimate');close(b.vi/(f*f),a.vi,'variance');
    }
  });
}
test('converter Fisher z: sign, tanh round trip, 1/(n-3), and explicit boundary handling',()=>{
  for(const r of [0,.3,-.7,1-1e-12]){
    const a=E.compute('ZCOR',{ri:r,ni:80}),b=E.compute('ZCOR',{ri:-r,ni:80});
    close(a.yi,-b.yi,'Fisher sign');close(a.vi,1/77,'Fisher variance');close(Math.tanh(a.yi),r,'round trip');
  }
  // This panel intentionally refuses exact boundaries, rather than silently producing Infinity.
  for(const r of [-1,1])assert.throws(()=>E.compute('ZCOR',{ri:r,ni:80}),/correlation|finite|between|variance/i);
});
test('converter logit: event complement and finite zero/all-event boundaries',()=>{
  for(const x of [0,12,100]) {
    const a=E.compute('PLO',{xi:x,ni:100}),b=E.compute('PLO',{xi:100-x,ni:100});
    close(a.yi,-b.yi,'logit complement');close(a.vi,b.vi,'logit variance');
  }
});
for(const type of ['OR','RR','HR','IRR']) {
  test(`converter main ${type}: reciprocal ratio and reciprocal CI`,()=>{
    const a=main.convert(type,2,.2,NaN,NaN).map(main.withCI).find(r=>r.scale===type);
    const b=main.convert(type,.5,.2,NaN,NaN).map(main.withCI).find(r=>r.scale===type);
    close(a.point*b.point,1,'point reciprocal');close(a.lo*b.hi,1,'CI reciprocal');close(a.se,b.se,'log SE');
  });
}
test('converter main MD/SMD: units and sign',()=>{
  const a=main.convert('MD',3,.5,NaN,2);
  for(const c of [-1,.001,7]){
    const b=main.convert('MD',3*c,.5*Math.abs(c),NaN,2*Math.abs(c));
    close(b[0].point/c,a[0].point,'MD');close(b[1].point/Math.sign(c),a[1].point,'SMD');close(b[1].se,a[1].se,'SMD SE');
  }
});
