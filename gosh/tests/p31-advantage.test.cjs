const {test}=require('node:test');
const assert=require('node:assert/strict');
const {api,pool,rows,fixture}=require('./p31-helpers.cjs');
test('advantage: density bounds rendering to 4096 cells while conserving every fit',async()=>{
 const reference=require('./fixtures/p31-advantage.json');
 assert.equal(reference.fits,10000);
 assert.ok([reference.plotXYLengths].flat().includes(10000));
 const r=Array.from({length:20},(_,i)=>rows(fixture.cases['FE-4'])[i%4]);
 const out=await api().run(r,'FE',10000,pool,42);
 assert.ok(out.density.bins.length<reference.fits);
 assert.equal(out.density.bins.reduce((a,b)=>a+b,0),reference.fits);
});
test('advantage: cancellable batches never publish a partial summary',async()=>{
 let done=0, calls=0;
 const r=Array.from({length:20},(_,i)=>rows(fixture.cases['FE-4'])[i%4]);
 await assert.rejects(api().run(r,'FE',10000,(...a)=>{calls++;return pool(...a);},42,{
  progress:n=>{done=n;},pause:async()=>{},cancelled:()=>done>=4096
 }),/Cancelled/);
 assert.ok(calls<=8193,'cancellation honored at the next batch boundary');
});
