// B8 review (Codex, #850): escalc's continuous measures are unit-free, but the page squared raw means and SDs, so near
// 1e154 the squares overflowed: SMD came out as g = 0 (pooled SD = Infinity) and the CVLN/MNLN/ROM/CVR variances lost
// their s^2/(n m^2) term (n m^2 = Infinity). Reference: the same input in units x1 (metafor escalc values are unit-free
// for SMD, SMDH, SMD1, ROM, CVR, CVLN; MNLN and SDLN shift yi by log(k) with vi unchanged). Pure maths, no new R value.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.resolve(__dirname,'..');
function load(){
 const ctx={document:{readyState:'loading',addEventListener(){}},console};
 ctx.window=ctx; vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(ROOT,'../shared/effect-size-accuracy.js'),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(path.join(ROOT,'es-plus.js'),'utf8'),ctx);
 return ctx.AlmEsPlus;
}
const close=(a,b,tol=1e-12)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+' vs '+b);
const two={m1i:12.3,sd1i:4.1,n1i:25,m2i:10.2,sd2i:3.7,n2i:27};
const one={mi:12.3,sdi:4.1,ni:25};
const scaled=(v,k)=>Object.fromEntries(Object.entries(v).map(([key,x])=>[key,/^n/.test(key)?x:x*k]));

for(const k of [1e154,1e200,1e-160]) {
 for(const m of ['SMD','SMDH','SMD1','SMD1H','ROM','CVR']) test(m+' is unit-free at units x'+k,()=>{
  const E=load(), a=E.compute(m,two), b=E.compute(m,scaled(two,k));
  close(b.yi,a.yi); close(b.vi,a.vi);
 });
 test('CVLN is unit-free and MNLN/SDLN shift by log(k) at units x'+k,()=>{
  const E=load();
  for(const m of ['CVLN','MNLN','SDLN']){
   const a=E.compute(m,one), b=E.compute(m,scaled(one,k));
   close(b.yi,a.yi+(m==='CVLN'?0:Math.log(k)),1e-12); close(b.vi,a.vi);
  }
 });
}
