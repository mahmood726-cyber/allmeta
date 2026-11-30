const {test}=require('node:test'),assert=require('node:assert/strict');
const {page}=require('./harness.cjs');
test('L11: full precision export retains each subset and fit diagnostic',()=>{
 const {ctx,html}=page(), snap=ctx.__lastSpec;
 for(const s of snap.result.specs) {
  assert.ok(Array.isArray(s.included),'retained study indexes must survive the grid');
  assert.ok(Array.isArray(s.dropped));
  assert.equal(s.included.length+s.dropped.length,snap.input.studies.length);
  assert.ok([s.tau2,s.Q,s.I2].every(Number.isFinite));
  assert.equal(s.k,s.kObserved+s.imputed.length);
  assert.equal(s.kObserved,s.included.length);
  assert.ok(s.trimfill ? ['left','right'].includes(s.side) : s.side===null);
 }
 const api=require('../results-export.js');
 const out=JSON.parse(api.serialize(snap));
 assert.deepEqual(out.input,JSON.parse(JSON.stringify(snap.input)));
 assert.deepEqual(out.result,JSON.parse(JSON.stringify(snap.result)));
 assert.equal(JSON.parse(api.serialize({result:{var:Infinity}})).result.var,'Infinity');
 assert.throws(()=>api.serialize(null),/Run/);
 assert.match(html,/id="btn-json"/); assert.match(html,/src="results-export.js"/);
});
