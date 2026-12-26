const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture,pool,api,rows,close}=require('./p31-helpers.cjs');
test('million: R gosh accepts one million random fits; bounded density retains every fit',async()=>{
 assert.equal(fixture.version,'5.2.1');
 const c=fixture.cases['FE-4'], r=Array.from({length:20},(_,i)=>rows(c)[i%4]);
 const out=await api().run(r,'FE',fixture.million.requested,pool,42);
 assert.equal(out.count,fixture.million.count); assert.equal(out.mode,'sampled');
 assert.equal(out.density.bins.reduce((a,b)=>a+b,0),out.count);
 assert.equal(out.density.bins.length,4096);
 // Independent R exact oracle checks the same production fitter/column path.
 const exact=await api().run(rows(c),'FE',15,pool,42);
 close(exact.values.estimate.reduce((a,b)=>a+b,0)/15,c.summary.estimate.mean);
});
test('million: R-style rounding, exact fallback and input diagnostics',async()=>{
 const p=api(); assert.equal(p.options(4,2.5).count,2); assert.equal(p.options(4,3.5).count,4);
 assert.equal(p.options(4,1e6).count,15);
 assert.throws(()=>p.options(20,1000001),/1000001/);
 assert.throws(()=>p.options(20,1),/1/);
 await assert.rejects(p.run([{te:1,se:.1},{te:2,se:0}],'FE',2,pool,42),/Row 2.*0/);
});
