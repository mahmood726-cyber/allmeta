const {test}=require('node:test'),assert=require('node:assert/strict');
const {oracle,compare,text}=require('./parity-b2-helper.cjs');
const P=require('../parity-b2.js');
test('F167 unfloored knha and floored adhoc match R; closed form tolerance 1e-6',()=>{
  for(const [id,c] of Object.entries(oracle)) if(/-(knha|adhoc)$/.test(id)) compare(P.analyze(text(c),{test:c.options.test}).fit,c.expected);
  const c=oracle['homogeneous-knha'];
  assert.ok(P.analyze(text(c),{test:'knha'}).fit.se<P.analyze(text(c),{test:'adhoc'}).fit.se);
  assert.throws(()=>P.analyze(text(c),{test:'bogus'}),/bogus/);
});
