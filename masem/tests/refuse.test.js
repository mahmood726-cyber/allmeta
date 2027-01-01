"use strict";
// Models masem cannot estimate are refused with a reason; improper solutions (loading or factor correlation beyond 1) are flagged.
// Before 23 Dec 2026 the page printed them as results: a one-indicator factor gave SE 6266 (loading) and 6934 (factor correlation).
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const dir=path.join(__dirname,'..');
const ctx={Math,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(dir,'engine.js'),'utf8')+';this.M=MASEM;',ctx);const M=ctx.M;
let failed=0;const test=(name,f)=>{try{f();console.log('ok   '+name);}catch(e){failed++;console.log('FAIL '+name+'\n     '+String(e.message).split('\n')[0]);}};
// k studies whose correlation matrix is exactly the one implied by the loadings, owners and factor correlations
const make=(load,own,phi,ns=[200,250,300,400])=>{const R=load.map((a,i)=>load.map((b,j)=>i===j?1:a*b*(own[i]===own[j]?1:phi)));return ns.map(n=>({n,R}));};
const range=(a,b)=>Array.from({length:b-a},(_,i)=>a+i);
const one=make([.7,.6,.7,.8,.5],[0,1,1,1,1],.4),oneF=[{name:'A',vars:[0]},{name:'B',vars:range(1,5)}];
const zero=make([.7,.6,.7,.8],[0,0,1,1],0),weak=make([.7,.6,.7,.8],[0,0,1,1],.4),two=[{name:'A',vars:[0,1]},{name:'B',vars:[2,3]}];
// Heywood case: r12 r13 / r23 = .8 * .7 / .5 = 1.12, so the first loading is sqrt(1.12) = 1.0583
const hey=[200,300,400].map(n=>({n,R:[[1,.8,.7],[.8,1,.5],[.7,.5,1]]})),heyF=[{name:'F',vars:[0,1,2]}];
const phiBig=[200,300,400].map(n=>({n,R:[[1,.4,.6,.6],[.4,1,.6,.6],[.6,.6,1,.4],[.6,.6,.4,1]]}));

test('one-indicator factor is refused, naming the factor',()=>{assert.throws(()=>M.stage2(M.stage1(one),oneF),/"A".*only one indicator/);});
test('one-indicator factor is refused before stage 1 runs (checkModel)',()=>{assert.throws(()=>M.checkModel(5,oneF),/only one indicator/);});
test('a factor without indicators is refused',()=>{assert.throws(()=>M.checkModel(3,[{name:'A',vars:[0,1,2]},{name:'B',vars:[]}]),/"B" has no indicators/);});
test('two indicators per factor with factor correlation 0 is refused (SE was NaN or thousands)',()=>{assert.throws(()=>M.stage2(M.stage1(zero),two),/cannot be estimated/);});
test('two indicators per factor with factor correlation 0.4 is estimated',()=>{const s=M.stage2(M.stage1(weak),two);
  [.7,.6,.7,.8,.4].forEach((v,i)=>assert.ok(Math.abs(s.theta[i]-v)<1e-3,'parameter '+i+' '+s.theta[i]));assert.ok(s.se.every(v=>v>0&&v<1));assert.strictEqual(s.warnings.length,0);});
test('a fit that stops early is refused, not reported (both stages)',()=>{const s1=M.stage1(weak);
  assert.throws(()=>M.stage2(s1,two,{maxit:1}),/stage 2 did not converge/);assert.throws(()=>M.stage1(weak.map((s,i)=>i?s:{n:s.n,R:make([.2,.9,.3,.4],[0,0,1,1],-.3)[0].R}),{maxit:1,polish:0}),/stage 1 did not converge/);
  assert.throws(()=>M.stage1RE(weak.map((s,i)=>i%2?s:{n:s.n,R:make([.2,.9,.3,.4],[0,0,1,1],-.3)[0].R}),{maxit:1,polish:0}),/stage 1 did not converge/);});
test('loading above 1 is flagged with its residual variance',()=>{const s=M.stage2(M.stage1(hey),heyF,{names:['x1','x2','x3']});assert.ok(Math.abs(s.theta[0]-Math.sqrt(1.12))<1e-3);
  assert.strictEqual(s.warnings.length,1);assert.match(s.warnings[0],/x1.*1\.058.*negative residual variance \(-0\.120\)/);});
test('factor correlation above 1 is flagged',()=>{const s=M.stage2(M.stage1(phiBig),two);assert.ok(Math.abs(s.theta[4])>1,'phi '+s.theta[4]);assert.ok(s.warnings.some(w=>/A with B.*outside -1 to 1/.test(w)),s.warnings.join());});
test('Digman97 (fixed and random effects) still runs with no warning',()=>{const D=JSON.parse(fs.readFileSync(path.join(__dirname,'digman97.json'),'utf8')),st=Object.values(D.data).map((R,i)=>({n:D.n[i],R}));
  const F=[{name:'Alpha',vars:[0,1,2]},{name:'Beta',vars:[3,4]}];for(const s1 of [M.stage1(st),M.stage1RE(st)])assert.strictEqual(M.stage2(s1,F).warnings.length,0);});

// the page itself, on a stubbed DOM
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8'),js=html.slice(html.lastIndexOf('<script>')+8,html.lastIndexOf('</script>'));
const page=(studies,vars,model,re)=>{const els={},el=id=>els[id]||(els[id]={onclick:null,value:'',innerHTML:'',textContent:'',checked:false});
  const c={Math,console,setTimeout:f=>f(),document:{getElementById:el}};vm.createContext(c);vm.runInContext(js,c);
  el('data').value=studies.map(s=>'n='+s.n+'\n'+s.R.map(r=>r.join(' ')).join('\n')).join('\n\n');el('vars').value=vars;el('model').value=model;el('re').checked=!!re;el('run').onclick();return el('out').innerHTML;};
const faint=make([.7,.6,.7,.8],[0,0,1,1],.01);
test('SE >= 1 refusal states the rule and that it is stricter than metaSEM',()=>{let m='';try{M.stage2(M.stage1(faint),two);}catch(e){m=e.message;}
  assert.match(m,/^refused because a standard error is >= 1 for variable 1 on A \(SE \d/);assert.match(m,/so the estimate carries no information/);assert.match(m,/stricter rule than metaSEM, which would print the estimate anyway/);});
test('page: SE >= 1 refusal shows the rule, the metaSEM departure and no table; help text and README say so too',()=>{const h=page(faint,'x1,x2,x3,x4','A: x1,x2\nB: x3,x4');assert.match(h,/class="err"/);assert.match(h,/refused because a standard error is &gt;= 1/);assert.match(h,/stricter rule than metaSEM/);assert.doesNotMatch(h,/<table|NaN/);
  assert.match(html,/Departure from metaSEM:<\/strong> refusing on a standard error of 1 or more is a stricter rule than metaSEM/);assert.match(fs.readFileSync(path.join(dir,'README.md'),'utf8'),/Departure from metaSEM:\*\* refusing on a standard error of 1 or more is a stricter rule than metaSEM/);});
test('page: one-indicator factor gives a message and no table',()=>{const h=page(one,'x1,x2,x3,x4,x5','A: x1\nB: x2,x3,x4,x5');assert.match(h,/class="err"/);assert.match(h,/only one indicator/);assert.doesNotMatch(h,/<table/);});
test('page: undetermined model gives a message and no table',()=>{const h=page(zero,'x1,x2,x3,x4','A: x1,x2\nB: x3,x4');assert.match(h,/cannot be estimated/);assert.doesNotMatch(h,/<table|NaN/);});
test('page: loading above 1 carries a visible warning; 0 df shows no p-value (was NaN)',()=>{const h=page(hey,'x1,x2,x3','F: x1,x2,x3');assert.match(h,/class="err"[^>]*>[^<]*Improper solution/);assert.match(h,/1\.058/);assert.doesNotMatch(h,/NaN/);assert.match(h,/0 df/);});
test('page and README no longer contradict each other',()=>{const r=fs.readFileSync(path.join(dir,'..','ref-fixtures','jags-pc2','README.md'),'utf8');assert.doesNotMatch(r,/No allmeta page exists for either/);assert.match(r,/masem\//);
  for(const f of fs.readdirSync(path.join(dir,'..','ref-fixtures','jags-pc2')).filter(f=>/_ref\.json$/.test(f)))assert.ok(r.includes(f.replace('.json','')),f+' is not listed');});
if(failed){console.log(failed+' FAILED');process.exit(1);}
console.log('PASS');
