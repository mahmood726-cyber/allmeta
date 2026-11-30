const fs = require('node:fs');
const assert = require('node:assert/strict');
const load = require('./page-harness.cjs');
// Unrounded paper inputs: P22_corrections.md lines 51-52; not reconstructed from rounded prose.
const cases = [{measure:'RR',point:2,lo:1.5,hi:2.7},
 {measure:'RR',point:0.410938654841094,lo:0.134301570832589,hi:1.25739838332279},
 {measure:'SMD',point:-0.355169640940107,lo:-0.57919511515792,hi:-0.131144166722294}];
const before = {html:fs.readFileSync('_cx/baseline-index.html','utf8'),scripts:{'r-check.js':fs.readFileSync('_cx/baseline-r-check.js','utf8')}};
for (const c of cases) {
 const a=load(before),b=load(); a.run(c); b.run(c);
 for (const id of ['tbody','interp','plot']) assert.equal(b.els.get(id).innerHTML,a.els.get(id).innerHTML,id);
 assert.equal(JSON.stringify(a.ctx.__almLastEValue()),JSON.stringify(b.ctx.__almLastEValue()));
 console.log(JSON.stringify({inputs:c,result:b.ctx.__almLastEValue(),display:b.els.get('tbody').innerHTML}));
}
console.log('PASS: exact default and two paper-example result/table/interpretation/plot equality.');
const p=load();p.run({measure:'RD',n11:80,n10:20,n01:20,n00:80,grid:0.01});
fs.writeFileSync('evalue/tests/f09-generated.R',p.ctx.__almEValueRScript());
