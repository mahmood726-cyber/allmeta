// Codex re-review of #850 @2b4bdf08: scaling by the largest |mean or SD| made small SDs beside huge means underflow in
// SMDH's s^4 terms: m1 = 1e100, m2 = 1.1e100, sd1 = sd2 = 1.5e19, n = 10 + 10 gave vi = 0.222 instead of ~1.132e158
// (metafor and main). Reference: escalc's SMDH formula evaluated directly on these inputs (no step over/underflows).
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
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-12*Math.abs(b),a+' vs '+b);
function J(m){ return Math.exp(lgamma(m/2)-Math.log(Math.sqrt(m/2))-lgamma((m-1)/2)); }  // Hedges' exact J
function lgamma(x){ // Lanczos, adequate for the J factor at df = 18 (checked against the page's hedgesJ below)
 const g=7,c=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];
 x-=1; let a=c[0]; const t=x+g+0.5; for(let i=1;i<9;i++)a+=c[i]/(x+i); return 0.5*Math.log(2*Math.PI)+(x+0.5)*Math.log(t)-t+Math.log(a);
}
test('SMDH keeps its s^4 terms for small SDs beside huge means',()=>{
 const E=load(), v={m1i:1e100,sd1i:1.5e19,n1i:10,m2i:1.1e100,sd2i:1.5e19,n2i:10};
 const r=E.compute('SMDH',v);
 const s1=v.sd1i,s2=v.sd2i,g1=v.n1i,g2=v.n2i,sdh=Math.sqrt((s1*s1+s2*s2)/2), Jh=J(g1+g2-2);
 const yi=Jh*(v.m1i-v.m2i)/sdh;
 const vi=yi*yi*(Math.pow(s1,4)/(g1-1)+Math.pow(s2,4)/(g2-1))/(8*Math.pow(sdh,4))+(s1*s1/(g1-1)+s2*s2/(g2-1))/(sdh*sdh);
 close(r.yi,yi); close(r.vi,vi);
 assert.ok(Math.abs(r.vi/1.132e158-1)<1e-3,'about 1.132e158 as Codex reports for metafor: '+r.vi);
});
