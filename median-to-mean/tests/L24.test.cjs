const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
test('local build placeholders are labelled unversioned; real build prints full SHA',()=>{
 const p=page();
 p.ctx.AlmBuildInfo={version:'v1.8.0',shortSha:'0000000',sha:'0'.repeat(40)};
 assert.match(p.ctx.__almM2MRScript(),/unversioned local copy/);
 assert.doesNotMatch(p.ctx.__almM2MRScript(),/build v1.8.0 0000000/);
 const sha='abcdef0123456789'.repeat(2)+'abcdef01';
 p.ctx.AlmBuildInfo={version:'v-test',sha,shortSha:sha.slice(0,7)};
 assert.ok(p.ctx.__almM2MRScript().includes(sha));
});
