const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const load=require('./p30-harness.cjs');
test('advantage: seeded optional runs neither consume nor depend on ambient RNG',()=>{
 const {h}=load(); let calls=0;
 const math=Object.create(Math); math.random=()=>{calls++;return 0.25;};
 const context={module:{exports:{}},Math:math};
 vm.runInNewContext(fs.readFileSync(require.resolve('../parity-p30.js'),'utf8'),context);
 const rows=[{te:-.7,se:.2},{te:.1,se:.3},{te:.9,se:.4},{te:-.2,se:.25}];
 const first=context.module.exports.run(rows,'DL',7,h.window.__almGoshParityFit,42);
 math.random=()=>{calls++;return 0.1;};
 const second=context.module.exports.run(rows,'DL',7,h.window.__almGoshParityFit,42);
 assert.equal(calls,0); assert.deepEqual(first,second);
});
