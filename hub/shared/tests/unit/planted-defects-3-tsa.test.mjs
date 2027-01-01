import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const S=createRequire(import.meta.url)('../../../../shared/sequential-ma.js');

test('PD3 TSA: one-sided efficacy includes equality at the finite full-information boundary', () => {
  const opts={alpha:0.05,sided:1,family:'LINEAR'};
  const b=S.computeBoundary([{t:1,z:0}],opts).looks[0].alpha_boundary;
  assert.ok(Math.abs(b-1.6448536269514722)<1e-6);
  const r=S.computeBoundary([{t:1,z:b}],opts);
  assert.equal(r.decision,'reject-H0');
  assert.equal(r.looks[0].decision,'reject-H0');
});

test('PD3 TSA: supplied information takes precedence, otherwise inverse variance gives the information fraction', () => {
  const r=S.looksFromRows([
    {y_cum:1,se_cum:0.5,n_cum:90,weight_cum:10},
    {y_cum:-1,se_cum:0.5,n_cum:100}
  ],{ris:20,fractionMode:'weight_cum'});
  // First: supplied I=10 overrides 1/SE^2=4; second: I=4. Both Z values are y/SE.
  assert.deepEqual(r,[{t:0.5,z:2},{t:0.2,z:-2}]);
});

test('PD3 TSA: an empty cumulative series cannot invent a terminal look', () => {
  assert.deepEqual(S.looksFromRows([],{ris:20}),[]);
});
