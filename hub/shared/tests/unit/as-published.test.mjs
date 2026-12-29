import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const A=require('../../../../shared/analyse-my-data.js'), P=require('../../../../shared/as-published.js'), EX=require('../../../../analyse-my-data/examples.js');
const t=A.parseTable(EX['binary-bcg'].text), fx=A.toEffects(t,A.detect(t),{measure:'RR'});
const g=(r,e,c)=>r.grid.find(x=>x.estimator===e&&x.ci===c);
test('BCG log risk ratio equals the metafor documentation values (REML and DL, z interval)',()=>{
  const r=P.compare(fx.studies,{estimator:'DL',ci:'z',back:Math.exp,scale:'log'});
  const re=g(r,'REML','z'), dl=g(r,'DL','z');
  assert.ok(Math.abs(re.mu+0.7145)<5e-5&&Math.abs(re.ciLo+1.0669)<5e-5&&Math.abs(re.ciHi+0.3622)<5e-5&&Math.abs(re.tau2-0.3132)<5e-5);
  assert.ok(Math.abs(dl.mu+0.7141)<5e-5&&Math.abs(dl.tau2-0.3088)<5e-5);
  assert.equal(r.chosen.estimator,'DL'); assert.equal(r.rCall,'rma(yi, vi, method = "DL", test = "z")');
  assert.equal(r.grid.length,21);
});
test('Hartung-Knapp is wider than z here; back-transform and null count work',()=>{
  const r=P.compare(fx.studies,{estimator:'REML',ci:'hk',back:Math.exp,scale:'log'});
  assert.ok(g(r,'REML','hk').hi-g(r,'REML','hk').lo>g(r,'REML','z').hi-g(r,'REML','z').lo);
  assert.equal(r.spread.excludesNull,21); assert.ok(r.chosen.est>0.45&&r.chosen.est<0.52);
  assert.equal(P.compare([{yi:1,vi:1}],{}),null);
});
test('prediction interval follows the R call beside it: normal quantile with z, t on k-1 df with Hartung-Knapp (metafor 4.8 predict.rma)',()=>{
  const r=P.compare(fx.studies,{estimator:'REML',ci:'z',scale:'log'}), z=g(r,'REML','z'), hk=g(r,'REML','hk'), n=fx.studies.length;
  const half=1.959963984540054*Math.sqrt(z.tau2+((z.ciHi-z.ciLo)/(2*1.959963984540054))**2);
  assert.ok(Math.abs(z.pi.hi-(z.mu+half))<1e-7&&Math.abs(z.pi.lo-(z.mu-half))<1e-7);
  assert.equal(n,13); assert.ok(hk.pi.hi-hk.pi.lo>z.pi.hi-z.pi.lo);
});
test('presets name settings the grid really has, and the few-studies note appears only with Hartung-Knapp and fewer than five studies',()=>{
  const have=new Set(P.compare(fx.studies,{}).grid.map(g=>g.estimator+'|'+g.ci));
  P.PRESETS.filter(x=>x[0]).forEach(x=>assert.ok(have.has(x[0]),x[0]));
  const few=fx.studies.slice(0,3);
  const hk=P.compare(few,{estimator:'DL',ci:'hk',back:Math.exp,scale:'log'}), z=P.compare(few,{estimator:'DL',ci:'z',back:Math.exp,scale:'log'});
  assert.match(P.fewNote(hk).text,/2 degrees of freedom/); assert.equal(P.fewNote(z),null); assert.equal(P.fewNote(P.compare(fx.studies,{estimator:'DL',ci:'hk',back:Math.exp,scale:'log'})),null);
});
test('a proportion table keeps events and total on each study, other tables do not',()=>{
  const t2=A.parseTable('study,events,total\nA,3,16\nB,6,47\nC,9,100'), f2=A.toEffects(t2,A.detect(t2),{});
  assert.deepEqual(f2.studies.map(s=>[s.px,s.pn]),[[3,16],[6,47],[9,100]]); assert.equal(fx.studies[0].px,undefined);
});
test('no "no effect" count for proportions on any scale; no "wider" note when Hartung-Knapp is the narrower one',()=>{
  const s=[[0,40],[5,90],[12,120],[30,200]].map(([x,n])=>({yi:Math.asin(Math.sqrt(x/n)),vi:1/(4*n)}));
  assert.equal(P.compare(s,{scale:'proportion'}).spread.excludesNull,null);
  const same=[.5,.501,.499].map(yi=>({yi,vi:.01})), at=ci=>P.compare(same,{estimator:'DL',ci,scale:'identity'});
  assert.equal(P.fewNote(at('hk')),null); assert.match(P.fewNote(at('hkf')).text,/wider than the usual z interval/);
});
