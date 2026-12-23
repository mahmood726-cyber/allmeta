// Living replay: conventional repeated random-effects CI beside the anytime-valid sequence with a heterogeneity ceiling.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
globalThis.AlmSequentialMA=require('../../../../shared/sequential-ma.js');
globalThis.AlmAnytime=require('../../../../shared/anytime-valid.js');
globalThis.AlmMaCore=require('../../../../shared/ma-core.js');
const L=require('../../../../shared/living-anytime.js');
const close=(a,b,tol,w)=>assert.ok(Math.abs(a-b)<=tol,w+': '+a+' vs '+b);
const rows=(ys,vs,yrs)=>ys.map((y,i)=>({label:'S'+(i+1),date:String(yrs?yrs[i]:2000+i),y,v:Array.isArray(vs)?vs[i]:vs}));
function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const normal=u=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());

test('parse: header, comma or tab, ISO or year dates; bad lines are named, never dropped',()=>{
  const p=L.parse('study, date, effect, se\nA, 1999, -0.5, 0.2\nB\t2001-03-05\t0.1\t0.3\n\n"C, D", 2000, 0, 0.1');
  assert.deepEqual(p.errors,[]); assert.deepEqual(p.rows.map(r=>r.label),['A','B','C, D']); close(p.rows[1].v,0.09,1e-15,'v');
  const q=L.parse('A, 1999, -0.5, 0\nB, soon, 0.1, 0.3\nC, 2001, 0.1\nD, 2002, x, 0.2'); assert.equal(q.rows.length,0); assert.equal(q.errors.length,4);
  q.errors.forEach((e,i)=>assert.match(e,new RegExp('line '+(i+1))));
});
test('replay sorts by date, keeps input order for ties, and says how many ties there were',()=>{
  const r=L.replay(rows([1,2,3,4],0.04,[2003,2001,2001,2000]),{tauCeiling:0.2});
  assert.deepEqual(r.looks.map(l=>l.label),['S4','S2','S3','S1']); assert.equal(r.tiedDates,1);
  const m=L.replay([{label:'a',date:'2001-05-01',y:0,v:1},{label:'b',date:'2001',y:0,v:1},{label:'c',date:'2001-02',y:0,v:1}],{tauCeiling:0});
  assert.deepEqual(m.looks.map(l=>l.label),['b','c','a']);
});
test('the anytime column is AlmAnytime.sequence on variances v + ceiling^2, tuned by the first study only',()=>{
  const d=rows([-0.4,-0.7,-0.2,-0.6],[0.05,0.03,0.08,0.02]), c=0.3, r=L.replay(d,{tauCeiling:c,plannedStudies:10}), A=globalThis.AlmAnytime;
  const cum=A.cumulative(d,c*c), s=A.sequence(cum,{alpha:0.05,plannedInfo:10/(0.05+c*c)});
  r.looks.forEach((l,i)=>{close(l.any.lo,s.looks[i].lo,1e-12,'lo');close(l.any.hi,s.looks[i].hi,1e-12,'hi');close(l.any.p,s.looks[i].anytimeP,1e-15,'p');});
  const first2=L.replay(d.slice(0,2),{tauCeiling:c,plannedStudies:10}); close(first2.looks[1].any.lo,r.looks[1].any.lo,1e-15,'no look-ahead: later studies never change earlier looks');
});
test('the conventional column is the random-effects fit of the studies so far (REML, Wald)',()=>{
  const d=rows([-0.4,-0.7,-0.2,-0.6],[0.05,0.03,0.08,0.02]), r=L.replay(d,{tauCeiling:0.3}); assert.equal(r.looks[0].conv,null);
  const p=globalThis.AlmMaCore.tau2REML(d.map(x=>x.y),d.map(x=>x.v)), t2=typeof p==='number'?p:p.tau2; let sw=0,s=0; d.forEach(x=>{const w=1/(x.v+t2);sw+=w;s+=w*x.y;});
  close(r.looks[3].conv.est,s/sw,1e-10,'est'); close(r.looks[3].conv.hi,s/sw+1.959963984540054/Math.sqrt(sw),1e-9,'hi');
});
test('alerts: a conventional crossing that reverses is recorded as both; an anytime crossing latches',()=>{
  const r=L.replay(rows([-0.9,-0.8,0.6,0.7],0.02),{tauCeiling:0});
  const c=r.alerts.filter(a=>a.rule==='conventional').map(a=>a.type+a.k); assert.deepEqual(c.slice(0,2),['crossed2','reversed3']);
  const a=r.alerts.filter(x=>x.rule==='anytime'); assert.equal(a.length,1); assert.equal(a[0].type,'crossed'); assert.equal(r.anytimeAlertAt,a[0].k); assert.equal(r.conventionalAlertAt,2);
});
test('null value shifts both rules; alpha is honoured',()=>{
  const d=rows([1.1,0.9,1.0,1.05],0.01); assert.ok(L.replay(d,{tauCeiling:0}).anytimeAlertAt); const r=L.replay(d,{tauCeiling:0,nullValue:1}); assert.equal(r.anytimeAlertAt,null); assert.equal(r.conventionalAlertAt,null);
  assert.ok(L.replay(d,{tauCeiling:0,alpha:0.01}).looks[3].any.hi>L.replay(d,{tauCeiling:0}).looks[3].any.hi);
});
test('warns when the estimated tau exceeds the ceiling, because the guarantee then does not apply',()=>{
  assert.match(L.replay(rows([-2,2,-2,2,-2,2],0.01),{tauCeiling:0.1}).warnings.join(' '),/ceiling/); assert.equal(L.replay(rows([0.1,0.12,0.11],0.04),{tauCeiling:0.3}).warnings.length,0);
});
test('seeded null: with true tau AT the ceiling the anytime rule alerts in at most 5% of 2000 paths; the repeated 5% rule in far more',()=>{
  const u=rng(1223),P=2000,K=15,tau=0.3; let a=0,c=0; for(let p=0;p<P;p++){const d=[];for(let k=0;k<K;k++){const se=0.1+0.4*u();d.push({label:''+k,date:String(2000+k),v:se*se,y:normal(u)*Math.sqrt(se*se+tau*tau)});}
    const r=L.replay(d,{tauCeiling:tau}); if(r.anytimeAlertAt)a++; if(r.conventionalAlertAt)c++;}
  assert.ok(a/P<=0.05,'anytime '+a/P); assert.ok(c/P>0.15,'conventional '+c/P);
});
test('refusals: no studies, bad ceiling, bad planned number, non-positive variance',()=>{
  assert.throws(()=>L.replay([],{tauCeiling:0}),/study/); assert.throws(()=>L.replay(rows([1],1),{}),/ceiling/); assert.throws(()=>L.replay(rows([1],1),{tauCeiling:-1}),/ceiling/);
  assert.throws(()=>L.replay(rows([1],1),{tauCeiling:0,plannedStudies:0}),/planned/); assert.throws(()=>L.replay([{label:'x',date:'2000',y:1,v:0}],{tauCeiling:0}),/variance/);
});
test('R script carries every study and setting, with study names safely quoted',()=>{
  const s=L.rScript([{label:'O"Neil\\',date:'2001',y:-0.5,v:0.04},{label:'B',date:'2002',y:0.1,v:0.09}],{tauCeiling:0.3,plannedStudies:10}); assert.ok(s.includes('"O\\"Neil\\\\"')); assert.match(s,/library\(metafor\)/); assert.match(s,/ceiling <- 0\.3/); assert.ok(!/NaN|undefined|null\b/.test(s));
});
