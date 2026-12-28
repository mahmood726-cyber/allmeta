import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const load=(f,ctx)=>vm.runInContext(fs.readFileSync(new URL('../../'+f,import.meta.url),'utf8'),ctx);
const ctx=vm.createContext({console}); ctx.window=ctx;
load('heterogeneity/page-rcheck.js',ctx); load('heterogeneity/r-check.js',ctx);

const studies=Array.from({length:8},(_,i)=>({label:'S'+i,est:-0.2+0.05*i,se:0.1,v:0.01}));
const res=(o)=>Object.assign({k:8,studies,mu:-0.1,se:0.05,ci_lb:-0.2,ci_ub:0,ci_lb_hksj:-0.21,ci_ub_hksj:0.01,Q:10,Q_df:7,Q_p:0.19,I2_Q:30,I2_model:31,tau2:0.01,tau2_estimator:'pm',
  tau2_pm:0.01,tau2_reml:0.009,tau2_dl:null,pi_lb:-0.3,pi_ub:0.1,tau2_ci_lb:0,tau2_ci_ub:0.1,I2_ci_lb:0,I2_ci_ub:80,loo:studies.map(()=>({mu:-0.1}))},o);

test('script ends with a verdict and holds the page numbers at full precision',()=>{
  const s=ctx.AlmHetRCheck.buildScript(res({mu:-0.20675295123}));
  assert.match(s,/verdict\(\)\n$/); assert.ok(s.includes('-0.20675295123'));
  assert.match(s,/library\(metafor\)/); assert.match(s,/method = "PM"/);
});
test('estimator names map to metafor methods; EB is Paule-Mandel',()=>{
  for(const [k,m] of [['reml','REML'],['dl','DL'],['ml','ML'],['sj','SJ'],['he','HE'],['hs','HS'],['eb','PM']]) assert.ok(ctx.AlmHetRCheck.buildScript(res({tau2_estimator:k})).includes('method = "'+m+'"'),k);
});
test('PM is held to the exactly solved definition; metafor default is reported separately and looser',()=>{
  const s=ctx.AlmHetRCheck.buildScript(res());
  assert.match(s,/tau2 <- root\(k - 1\)/); assert.match(s,/informational, looser tolerance/);
});
test('DL leave-one-out is not compared (page falls back to PM below 10 studies) and says so',()=>{
  const s=ctx.AlmHetRCheck.buildScript(res({tau2_estimator:'dl'}));
  assert.match(s,/Leave-one-out not compared/); assert.ok(!/leave out/.test(s));
});
test('missing numbers become NA, never undefined or NaN text',()=>{
  const s=ctx.AlmHetRCheck.buildScript(res({tau2_dl:null,I2_ci_lb:undefined,pi_lb:NaN}));
  assert.ok(!/undefined|NaN/.test(s));
});
test('prelude defines chk and verdict',()=>{
  assert.match(ctx.AlmPageRCheck.PRELUDE,/chk <- function\(name, r, page, tol/); assert.match(ctx.AlmPageRCheck.PRELUDE,/verdict <- function/);
});

test('page wires the local panel to current results, including two-study analyses',()=>{
  const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  for(const script of ['page-rcheck.js','r-check.js','parity-badge.js']) assert.ok(html.includes('src="'+script+'"'));
  const init=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('AlmPageRCheck.attach('));
  let options, state;
  const page=vm.createContext({AlmPageRCheck:{attach:o=>{options=o;}},AlmHetRCheck:ctx.AlmHetRCheck,__almResults:()=>state});
  page.window=page; vm.runInContext(init,page);
  state={k:2,mu:.07}; assert.equal(options.getState(),state);
  state={k:1}; assert.equal(options.getState(),null);
  state=null; assert.equal(options.getState(),null);
});
