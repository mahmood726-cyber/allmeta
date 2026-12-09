// Live-page R comparison for the two B1 tools whose R fixtures otherwise run only in Node.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const BASE=(process.env.ALM_BASE_URL||'http://localhost:8088').replace(/\/+$/,'');
const load=p=>JSON.parse(readFileSync(new URL('../../../'+p,import.meta.url),'utf8'));
const compare=async(page,engine,cases,tol,keys)=>page.evaluate(({engine,cases,tol,keys})=>{
  const E=window[engine],bad=[];let checks=0,refused=0;
  if(!E)return{bad:['no '+engine],checks:0,refused:0};
  for(const c of cases){
    if(c.error){refused++;let threw=false;try{E.calculate(c.studies,c.options);}catch(e){threw=true;}checks++;if(!threw)bad.push(c.id+' not refused');continue;}
    let r;try{r=E.calculate(c.studies,c.options);}catch(e){bad.push(c.id+' threw '+e.message);continue;}
    for(const k of keys){checks++;const d=Math.abs(r.pooled[k]-c.pooled[k])/Math.max(1,Math.abs(c.pooled[k]));if(!(d<=tol))bad.push(c.id+' '+k+' '+d);}
    checks++;if(r.FI!==c.FI)bad.push(c.id+' FI '+r.FI+' vs '+c.FI);
    if(c.FQ!==null){checks++;if(!(Math.abs(r.FQ-c.FQ)<=tol))bad.push(c.id+' FQ');}
    if(c.path){checks++;if(JSON.stringify(r.modifications??[])!==JSON.stringify(c.path)&&!(r.FI===null))bad.push(c.id+' path');}
  }
  return{bad,checks,refused};
},{engine,cases,tol,keys});
test('fragility live page matches all R fixtures',async({page})=>{
  test.setTimeout(300000);await page.goto(BASE+'/fragility/index.html',{waitUntil:'load'});
  let total=0;const bad=[];
  for(const f of ['F26','F27','F28','F29','F30','F31','F32','F33']){
    const r=await compare(page,'FragilityParity',load(`fragility/tests/fixtures/${f}.json`).cases,['F32','F33'].includes(f)?1e-4:1e-6,['est','lo','hi','tau2']);
    console.log(f,r.checks,'checks',r.bad.length,'bad');total+=r.checks;bad.push(...r.bad.map(x=>f+': '+x));
  }
  for(const f of ['F40','F41','F42','F43','F44','F45','F46','F49','B2-combinations']){
    const r=await compare(page,process.env.FRAG_B2||'FragilityParityB2',load(`fragility/tests/fixtures/${f}.json`).cases,1e-6,['est','lo','hi','tau2','pval']);
    console.log(f,r.checks,'checks',r.bad.length,'bad');total+=r.checks;bad.push(...r.bad.map(x=>f+': '+x));
  }
  console.log('FRAGILITY LIVE',total,'checks',bad.length,'bad',bad.slice(0,8));expect(bad).toEqual([]);
});
test('planted wrong FI is caught',async({page})=>{
  await page.goto(BASE+'/fragility/index.html',{waitUntil:'load'});
  const cases=load('fragility/tests/fixtures/F26.json').cases.slice(0,3);cases[0].FI+=1;cases[1].pooled.est+=1e-3;
  expect((await compare(page,'FragilityParity',cases,1e-6,['est','lo','hi','tau2'])).bad.length).toBe(2);
});
test('rare-event live page matches the R oracle fits it fits in the browser',async({page})=>{
  await page.goto(BASE+'/rare-events-glmm/index.html',{waitUntil:'load'});
  const R=load('rare-events-glmm/tests/fixtures/parity-oracle.json');
  const r=await page.evaluate(R=>{const G=window.AlmRareEventsGLMM,P=window.AlmRareParity,f=G.fitModel('UM.FS',R.rows),s=G.fitModel('UM.FS',R.rows.filter((_,i)=>R.subset.indices.includes(i+1)));return{P:!!P,f:[f.theta,f.se_theta],s:[s.theta,s.se_theta]};},R);
  console.log('RARE',JSON.stringify(r));
  [[r.f[0],R.fit.theta],[r.f[1],R.fit.se],[r.s[0],R.subset.fit.theta],[r.s[1],R.subset.fit.se]].forEach(([a,b])=>expect(Math.abs(a-b)/Math.max(1,Math.abs(b))).toBeLessThanOrEqual(1e-4));
});
