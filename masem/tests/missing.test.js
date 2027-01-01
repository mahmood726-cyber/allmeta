"use strict";
// Missing variables: Digman97 with variables masked in studies 3, 7 (E, I) and 5 (ES), vs metaSEM FEM TSSEM (metasem_missing_ref.R).
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const ctx={Math,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','engine.js'),'utf8')+';this.M=MASEM;',ctx);const M=ctx.M;
const D=JSON.parse(fs.readFileSync(path.join(__dirname,'digman97.json'),'utf8')),ref=JSON.parse(fs.readFileSync(path.join(__dirname,'metasem_missing_ref.json'),'utf8'));
const mask={2:[3,4],6:[3,4],4:[2]};
const studies=Object.values(D.data).map((R,i)=>({n:D.n[i],R:R.map((r,a)=>r.map((v,c)=>(mask[i]&&(mask[i].includes(a)||mask[i].includes(c)))?NaN:v))}));
const s1=M.stage1(studies);console.log('stage1 chisq',s1.chisq.toFixed(2),'df',s1.df,'ref',ref.stage1_chisq,ref.stage1_df);
assert.strictEqual(s1.df,ref.stage1_df);
const pooled=[];for(let j=0;j<5;j++)for(let i=j+1;i<5;i++)pooled.push(ref.pooled[j*5+i]);
const md=Math.max(...pooled.map((v,k)=>Math.abs(v-s1.r[k])));console.log('max |diff| pooled r',md.toExponential(2));assert.ok(md<1e-3,'pooled r vs metaSEM');
const s2=M.stage2(s1,[{name:'Alpha',vars:[0,1,2]},{name:'Beta',vars:[3,4]}]);console.log('stage2 chisq',s2.chisq.toFixed(3),'ref',ref.stage2.chisq);
const R2=Object.fromEntries(ref.stage2.coef.map(c=>[c.name,c.Estimate]));
['AONAlpha','CONAlpha','ESONAlpha','EONBeta','IONBeta'].forEach((n,i)=>assert.ok(Math.abs(s2.theta[i]-R2[n])<2e-3,n+' '+s2.theta[i]+' vs '+R2[n]));
assert.ok(Math.abs(s2.chisq/ref.stage2.chisq-1)<0.02,'chi-square within 2%');
// refusal: two variables never co-observed
const iso=studies.map(s=>({n:s.n,R:s.R.map((r,a)=>r.map((v,c)=>(a===4||c===4)?NaN:v))}));iso.forEach((s,i)=>{if(i===0){s.R=D.data[Object.keys(D.data)[0]].map((r,a)=>r.map((v,c)=>(a===0||c===0)?NaN:v));}});
assert.throws(()=>M.stage1(iso),/never observed together/);
console.log('PASS');
