const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=require('./input-harness.cjs');
const path=require('node:path');
// L03 part 1 (a named "at most 100" refusal for k > 100) is HELD: the archived replay corpus includes k > 100
// configurations and requires empty error/status messages (validate/adapter.js CONTRACT), so the page keeps main's
// silent handling there (lane p30take review of PR 681). Part 2 below is kept.
test('L03: accepted reruns clear stale extras',()=>{
 const h=load(path.join(__dirname,'../index.html'));
 h.seedExtras(); h.run('.1, .2\n.2, .3\n.3, .4');
 assert.equal(h.window.AlmGoshPlus.state,null);
});
