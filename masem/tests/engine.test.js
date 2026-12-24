"use strict";
// Fail-first reference test: MASEM engine vs metaSEM 2.0 / OpenMx 2.23.3 on Digman97 (ref-fixtures/jags-pc2/metasem_ref.R).
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'..','engine.js'),'utf8');const ctx={Math,console};vm.createContext(ctx);vm.runInContext(src+';this.M=MASEM;',ctx);const M=ctx.M;
const D=JSON.parse(fs.readFileSync(path.join(__dirname,'digman97.json'),'utf8')),ref=JSON.parse(fs.readFileSync(path.join(__dirname,'metasem_ref.json'),'utf8'));
const studies=Object.values(D.data).map((R,i)=>({n:D.n[i],R}));
const s1=M.stage1(studies);
// stage1_pooled in the reference is the full 5x5 matrix, column-major
const pooled=[];for(let j=0;j<5;j++)for(let i=j+1;i<5;i++)pooled.push(ref.stage1_pooled[j*5+i]);
let maxd=0;pooled.forEach((v,k)=>{maxd=Math.max(maxd,Math.abs(v-s1.r[k]));});console.log('stage 1 max |diff| in pooled r:',maxd.toExponential(2));
assert.ok(maxd<5e-4,'pooled correlations must match metaSEM (OpenMx stops about 2e-4 short of the exact ML; R optim on the same likelihood agrees with this engine)');
const vars=['A','C','ES','E','I'];
const s2=M.stage2(s1,[{name:'Alpha',vars:[0,1,2]},{name:'Beta',vars:[3,4]}]);
console.log('stage 2 chisq',s2.chisq.toFixed(4),'df',s2.df,'ref',ref.stage2.chisq);
const R2=Object.fromEntries(ref.stage2.coef.map(c=>[c.name,c]));
const want={A:'AONAlpha',C:'CONAlpha',ES:'ESONAlpha',E:'EONBeta',I:'IONBeta'};
vars.forEach((v,i)=>{const r=R2[want[v]];console.log(v,s2.theta[i].toFixed(5),r.Estimate.toFixed(5),'se',s2.se[i].toFixed(5),r['Std.Error'].toFixed(5));assert.ok(Math.abs(s2.theta[i]-r.Estimate)<1e-3,v+' loading');});
assert.ok(Math.abs(s2.theta[5]-R2.AlphaWITHBeta.Estimate)<1e-3,'factor correlation');
assert.strictEqual(s2.df,ref.stage2.df);assert.ok(Math.abs(s2.chisq/ref.stage2.chisq-1)<0.01,'chi-square within 1% (stage-1 acov inherits the 2e-4 OpenMx convergence gap)');
// planted defect: weighting with N instead of N-1 must change something measurable; a wrong factor pattern must be caught
const bad=M.stage2(s1,[{name:'Alpha',vars:[0,1,3]},{name:'Beta',vars:[2,4]}]);assert.ok(Math.abs(bad.chisq-ref.stage2.chisq)>5,'planted wrong factor pattern must be caught');
console.log('PASS');
