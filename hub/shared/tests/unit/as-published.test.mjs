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
