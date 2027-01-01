const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../app.min.js'),'utf8'),ctx={};vm.createContext(ctx);
vm.runInContext(src.slice(src.indexOf('function calculateLogRR('),src.indexOf('function calculateRD(')),ctx);
// Native metafor 5.2.1 escalc(RR, add=.5): both only0 and all correct these boundary tables.
for(const [cells,yi,vi] of [[[25,0,10,90],2.244327173820680,.086091252952057],[[10,15,100,0],-.901758491515875,.056825815433766]])
 test('RR corrects a zero non-event cell: '+cells,()=>{const r=ctx.calculateLogRR(...cells);assert.ok(Math.abs(r.yi-yi)<1e-13);assert.ok(Math.abs(r.vi-vi)<1e-13);});
test('RR leaves an interior table uncorrected',()=>{const r=ctx.calculateLogRR(10,15,20,80);assert.equal(r.yi,Math.log(2));});
