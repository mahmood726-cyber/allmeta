"use strict";
// Random-effects stage 1 vs metaSEM tssem1(method="REM", RE.type="Diag", acov="weighted") on Digman97.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const ctx={Math,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','engine.js'),'utf8')+';this.M=MASEM;',ctx);const M=ctx.M;
const D=JSON.parse(fs.readFileSync(path.join(__dirname,'digman97.json'),'utf8')),ref=JSON.parse(fs.readFileSync(path.join(__dirname,'metasem_rem_ref.json'),'utf8'));
const studies=Object.values(D.data).map((R,i)=>({n:D.n[i],R}));
const s1=M.stage1RE(studies);
const V1=M._olkinV(studies[0].R,[0,1,2,3,4],studies[0].n);let dv=0;V1.forEach((row,i)=>row.forEach((v,j)=>{dv=Math.max(dv,Math.abs(v-ref.V1[i][j]));}));console.log('study-1 acov max |diff|',dv.toExponential(2));assert.ok(dv<1e-9,'Olkin-Siotani acov');
const md=Math.max(...s1.r.map((v,i)=>Math.abs(v-ref.est[i])));console.log('max |diff| mu',md.toExponential(2));
console.log('tau2 app',s1.tau2.map(v=>v.toFixed(4)).join(' '));console.log('tau2 ref',ref.est.slice(10).map(v=>v.toFixed(4)).join(' '));
assert.ok(md<1e-6,'pooled means');
const mt=Math.max(...s1.tau2.map((v,i)=>Math.abs(v-ref.est[10+i])));assert.ok(mt<1e-5,'tau2');
const s2=M.stage2(s1,[{name:'Alpha',vars:[0,1,2]},{name:'Beta',vars:[3,4]}]);console.log('stage2 chisq',s2.chisq.toFixed(3),'ref',ref.stage2.chisq);
assert.ok(Math.abs(s2.chisq/ref.stage2.chisq-1)<0.002,'chi-square within 0.2%');
{const R2=Object.fromEntries(ref.stage2.coef.map(c=>[c.name,c]));['AONAlpha','CONAlpha','ESONAlpha','EONBeta','IONBeta'].forEach((n,i)=>{assert.ok(Math.abs(s2.theta[i]-R2[n].Estimate)<2e-3,n+' est');assert.ok(Math.abs(s2.se[i]/R2[n]['Std.Error']-1)<0.01,n+' se');});console.log('stage-2 loadings and SEs match');}
console.log('PASS');
// RE with missing variables (same masks as missing.test.js)
{const refm=JSON.parse(fs.readFileSync(path.join(__dirname,'metasem_rem_missing_ref.json'),'utf8')),mask={2:[3,4],6:[3,4],4:[2]};
 const sm=Object.values(D.data).map((R,i)=>({n:D.n[i],R:R.map((r,a)=>r.map((v,c)=>(mask[i]&&(mask[i].includes(a)||mask[i].includes(c)))?NaN:v))}));
 const f=M.stage1RE(sm);const d1=Math.max(...f.r.map((v,i)=>Math.abs(v-refm.est[i]))),d2=Math.max(...f.tau2.map((v,i)=>Math.abs(v-refm.est[10+i])));console.log('RE+missing: mu diff',d1.toExponential(2),'tau2 diff',d2.toExponential(2));
 assert.ok(d1<1e-5&&d2<1e-4,'RE with missing variables vs metaSEM');
 const g=M.stage2(f,[{name:'Alpha',vars:[0,1,2]},{name:'Beta',vars:[3,4]}]);console.log('chisq',g.chisq.toFixed(3),'ref',refm.stage2.chisq);assert.ok(Math.abs(g.chisq/refm.stage2.chisq-1)<0.01);console.log('PASS RE+missing');}
