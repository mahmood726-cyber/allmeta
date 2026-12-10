const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('offline claim is scoped to local calculation',()=>{const h=load(); assert.doesNotMatch(h.html,/fully offline/); assert.match(h.html,/browser R requires runtime assets/);});
