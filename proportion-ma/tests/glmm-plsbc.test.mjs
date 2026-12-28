import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const L=require('../glmm-plsbc.js'), G=require('../glmm-browser.js');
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

const reference = JSON.parse(readFileSync(new URL('../validate/glmm-plsbc-reference.json', import.meta.url), 'utf8'));
for (const r of reference.cases) test(`R profile parity: ${r.name}, nAGQ=${r.nAGQ}`, () => {
  const bc = L.plsbc(r.rows, {nAGQ:r.nAGQ});
  const pl = L.plsbc(r.rows, {nAGQ:r.nAGQ, bartlett:false});
  assert.equal(bc.status, 'ok');
  assert.equal(pl.status, 'ok');
  // lme4's offset optimiser has finite stopping accuracy; well below display precision.
  for (const field of ['mu','ciLo','ciHi','estimate','estimateLo','estimateHi']) {
    assert.ok(Math.abs(bc[field]-r[field]) < 2e-5, `${field}: JS=${bc[field]}, R=${r[field]}`);
    assert.equal(bc[field].toFixed(4), r[field].toFixed(4), `${field} displayed value`);
  }
  assert.ok(Math.abs(pl.ciLo-r.plLo)<2e-5);
  assert.ok(Math.abs(pl.ciHi-r.plHi)<2e-5);
  const before = G.fit(r.rows, {nAGQ:r.nAGQ});
  assert.equal(bc.wald.lo, before.ciLo);
  assert.equal(bc.wald.hi, before.ciHi);
});

test('invalid options and an exhausted variance bound cannot produce a plausible interval', () => {
  for (const level of [0, 1, NaN, -1]) assert.throws(() => L.plsbc(rows, {level}), /Confidence level/);
  assert.throws(() => L.plsbc(rows, {tauMax:0}), /bound/);
  assert.equal(L.plsbc(rows, {tauMax:0.1}).status, 'refused');
  const lower = L.plsbc(rows, {level:0.9}), higher = L.plsbc(rows, {level:0.99});
  assert.equal(lower.status, 'ok'); assert.equal(higher.status, 'ok');
  assert.ok(higher.ciLo < lower.ciLo && higher.ciHi > lower.ciHi);
  for (const input of [[], [{x:1,n:10}], [{x:10,n:10},{x:20,n:20}]]) {
    assert.equal(L.plsbc(input).status, 'refused');
  }
});
