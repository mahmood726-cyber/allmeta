// Artificial arithmetic examples; no observed study results or new external references.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const C=require('../../../../shared/copas-core.js');
const W=require('../../../../copas/copas-worstcase.js');

test('PD3 Copas: an interval already touching zero needs zero unpublished studies to tip', () => {
  const se=[0.2,0.2,0.2,0.2];
  // Four identical effects: pooled mean=estimate, tau^2=0 and pooled SE=0.2/sqrt(4)=0.1.
  // With critical value 2, |estimate|-critical*SE=0 exactly; no missing studies gives zero bias.
  for(const estimate of [0.2,-0.2]) for(const key of ['cj','anySelect','corrected']) {
    const y=[estimate,estimate,estimate,estimate];
    assert.ok(Math.abs(C.commonEffect(y,se)-estimate)<1e-6);
    assert.equal(W.bounds(y,se,0,0)[key],0);
    assert.equal(W.tipping(y,se,0,estimate,0.1,2,key),0);
  }
});
