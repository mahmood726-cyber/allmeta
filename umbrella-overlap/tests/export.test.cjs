const {test}=require('node:test'), assert=require('node:assert/strict');
const page=require('./page-harness.cjs');
test('F10: JSON download retains raw input, parsed reviews and ALL study frequencies', async()=>{
 const p=page(), ids=Array.from({length:12},(_,i)=>'study '+i).concat('__proto__');
 const raw='Review A: '+ids.join(', ')+'\nReview B: '+ids.join(', ')+', single';
 p.nodes['f-data'].value=raw;p.context.__almUmbrellaOverlap.run();
 const button=p.nodes['btn-export'];assert.ok(button,'JSON export button missing');assert.equal(button.disabled,false);
 button.handlers.click();const data=JSON.parse(await p.blobs[0].text());
 assert.equal(data.input,raw);assert.equal(data.reviews.length,2);
 assert.equal(Object.keys(data.result.frequency).length,14);assert.equal(data.result.frequency.single,1);
 assert.equal(data.result.frequency.__proto__,2);assert.equal(data.result.mostShared.length,10);
 assert.deepEqual(data.result,JSON.parse(JSON.stringify(p.context.__lastUmbrella)));
 p.nodes['f-data'].value='A: x\nMissing:\nB: x';p.context.__almUmbrellaOverlap.run();
 assert.equal(button.disabled,true);button.handlers.click();assert.equal(p.blobs.length,1);
});
