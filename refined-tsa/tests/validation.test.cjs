// Retained mathematical probes only; no clinical corpus or historical failure classifications.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../refined-tsa.js");
const O = require("./fixtures/oracle.json");
const near = (a,b,id,tol=1e-6) => assert.ok(Math.abs(a-b)<=tol,`${id}: ${a} vs ${b}`);
test("reference is RTSA 0.2.2 with R 4.6.0",()=>{
  assert.equal(O.versions.RTSA,"0.2.2");
  assert.match(O.versions.R,/R version 4\.6\.0/);
});
test("all data-free design probes match the independent R integration or the specified refusal",()=>{
  for (const p of O.probes) {
    const s=p.spec, opts={timing:s.timing,alpha:s.alpha,beta:s.beta,side:s.side,futility:s.futility,esAlpha:s.es_alpha,esBeta:s.es_beta,convention:"per-side",profile:"rtsa"};
    if(p.rtsa.error) { assert.throws(()=>T.design(opts),/futility/); continue; }
    assert.ok(p.exact && !p.exact.error,p.id+" has a reference");
    const d=T.design(opts);
    near(d.root,p.exact.root,p.id+" root");
    d.upper.forEach((b,i)=>near(b,p.exact.upper[i],p.id+" upper"));
    if(p.exact.fut) p.exact.fut.forEach((b,i)=>b==null?assert.equal(d.futUpper[i],null):near(d.futUpper[i],b,p.id+" futility",1e-5));
  }
});
test("analysis-boundary probes match independent R integration and RTSA futility",()=>{
  for (const p of O.aprobes) {
    const s=p.spec;
    const d=T.analysisBounds({u:p.u,R:p.root,alpha:s.alpha,beta:s.beta,side:s.side,futility:s.futility,esAlpha:s.es_alpha,esBeta:s.es_beta,convention:"per-side"});
    d.upper.forEach((b,i)=>near(b,p.exact_upper[i],p.id+" upper"));
    if(p.fut_upper) p.fut_upper.forEach((b,i)=>b==null?assert.equal(d.futUpper[i],null):near(d.futUpper[i],b,p.id+" futility",1e-3));
  }
});
