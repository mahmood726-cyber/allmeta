import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const L=require('../../../../shared/glmm-plsbc.js'), G=require('../../../../proportion-ma/glmm-browser.js');
const rows=[{x:1,n:30},{x:9,n:40},{x:3,n:25},{x:14,n:35},{x:2,n:22}];

test('PLSBC contains the plain profile-likelihood interval, which is not narrower than the ML point estimate',()=>{
  const pl=L.plsbc(rows,{bartlett:false}),bc=L.plsbc(rows);
  assert.equal(pl.status,'ok'); assert.equal(bc.method,'PLSBC');
  assert.ok(bc.ciLo<pl.ciLo&&bc.ciHi>pl.ciHi,'Bartlett factor widens both limits');
  assert.ok(pl.ciLo<pl.mu&&pl.mu<pl.ciHi);
  assert.equal(bc.mu,pl.mu);                                     // same ML fit as rma.glmm (proportion-ma page)
  assert.equal(bc.mu,G.fit(rows).mu);
});
test('profile statistic equals the chi-square(1) critical value at the PL limits, and T/(1+2C) does at the PLSBC limits',()=>{
  const crit=1.959963984540054**2, fit=G.fit(rows);
  const stat=(b0,bart)=>{const p=L._profileTau(rows,b0,7,20),T=p.dev-fit.deviance,C=bart?L._cSbc(L._within(rows),p.tau*p.tau):0;return T/(1+2*C);};
  const pl=L.plsbc(rows,{bartlett:false}),bc=L.plsbc(rows);
  for(const b of [pl.ciLo,pl.ciHi])assert.ok(Math.abs(stat(b,false)-crit)<1e-4,'PL '+stat(b,false));
  for(const b of [bc.ciLo,bc.ciHi])assert.ok(Math.abs(stat(b,true)-crit)<1e-4,'PLSBC '+stat(b,true));
});
test('Bartlett term: C = sum w^3 / (sum w * sum w^2); equal weights give 1/k',()=>{
  assert.ok(Math.abs(L._cSbc([0.2,0.2,0.2,0.2],0.05)-1/4)<1e-12);
  assert.ok(Math.abs(L._cSbc([0.1,0.3,0.5],0)-(1/0.001+1/0.027+1/0.125)/((10+1/0.3+2)*(100+1/0.09+4)))<1e-9);
});
test('refuses (does not guess) when the ML fit does not exist',()=>{
  const r=L.plsbc([{x:0,n:10},{x:0,n:20},{x:0,n:15}]);
  assert.equal(r.status,'refused');
});
