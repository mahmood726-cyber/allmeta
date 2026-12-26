const {test}=require('node:test');const assert=require('node:assert/strict');
const {example}=require('./helpers.cjs');const S=require('../../shared/surrogate-v1.js');
// F05 intentionally changes full-precision rounding: preserve the displayed summary,
// not bit-for-bit results of the unstable uncentred normal equations.
test('centred regression preserves the built-in teaching example rounded summary',()=>{
 const r=S.analyze({pairs:example()});
 assert.equal(r.r2_adj,null);assert.equal(r.adj_degenerate,true);
 assert.deepEqual([r.r2_naive.toFixed(2),r.pearson.toFixed(2),(100*r.i2).toFixed(0),
  r.slope.toFixed(3),r.ste.toFixed(2),r.loo_min.toFixed(2),r.loo_max.toFixed(2)],
  ['0.44','0.70','0','0.013','9.37','0.02','0.70']);
});
