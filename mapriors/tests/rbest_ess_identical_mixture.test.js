"use strict";
// Identical-mixture ESS check against RBesT 1.12.2 (pc2 run, validate/pc2/rbest_ref.json). The page is given the exact
// mixture RBesT fitted, so only the ESS arithmetic is tested. For ELIR on colitis (component a = 1 + 1e-8) and crohn
// RBesT's own integrate() is off from an independent tight-tolerance integral (validate/pc2/elir_check.R); the
// independent value is the reference there. Run from the repo root: node mapriors/tests/rbest_ess_identical_mixture.test.js
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const dir=path.join(__dirname,'..','validate','pc2');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8').split('\n');
const s=html.findIndex(l=>l.startsWith('var MAPEngine = (() => {')),e=html.findIndex((l,i)=>i>s&&l.startsWith('})();'));
const ctx={console,Math};vm.createContext(ctx);vm.runInContext(html.slice(s,e+1).join('\n')+';this.E=MAPEngine;',ctx);const E=ctx.E;
const ref=JSON.parse(fs.readFileSync(path.join(dir,'rbest_ref.json'),'utf8'));
const INDEPENDENT={'colitis.elir_map':36.77074,'crohn.elir_map':41.35159};  // elir_check.R, 7 significant figures
function mixOf(r,bin,sigma,tweak){const M=r.map_mix;return {family:bin?'beta':'normal',sigma,comps:M.w.map((w,i)=>bin?{w:w*(tweak&&i===0?1.01:1),a:M.a[i],b:M.b[i]}:{w:w*(tweak&&i===0?1.01:1),m:M.m[i],s:M.s[i]})};}
function run(tweak){let fails=[],n=0;
 for(const name of ['AS','colitis','transplant','crohn']){const r=ref[name],bin=r.family==='binomial',sig=bin?undefined:88;
  let m=mixOf(r,bin,sig,tweak);if(tweak){const z=m.comps.reduce((a,c)=>a+c.w,0);m.comps.forEach(c=>c.w/=z);}
  const rob=E.robustify(m,.2,bin?.5:E.summary(m).mean,1,sig);
  for(const [k,meth,x] of [['moment_map','moment',m],['morita_map','morita',m],['elir_map','elir',m],['moment_rob','moment',rob],['morita_rob','morita',rob],['elir_rob','elir',rob]]){
   const want=INDEPENDENT[name+'.'+k]??r.ess[k];if(want===undefined||want===null)continue;const got=E.ess(x,meth,sig);n++;
   const tol=meth==='moment'?1e-9:meth==='morita'?1e-4:1e-6;
   if(!(Math.abs(got/want-1)<=Math.max(tol,k.startsWith('elir')&&!INDEPENDENT[name+'.'+k]?1e-2:0)))fails.push(`${name} ${k}: ${got} vs ${want}`);}}
 return {fails,n};}
const ok=run(false);assert.ok(ok.n>=22,'ran '+ok.n+' checks');assert.deepStrictEqual(ok.fails,[],'identical-mixture ESS must match: '+ok.fails.join('; '));
const planted=run(true);assert.ok(planted.fails.length>0,'planted 1% weight shift must be caught');
console.log('PASS identical-mixture ESS vs RBesT 1.12.2: '+ok.n+' checks; planted defect caught ('+planted.fails.length+' failures)');
