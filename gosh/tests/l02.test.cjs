const {test}=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const load=require('./input-harness.cjs');
const source=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('L02 extras accepts the main parser header/blanks and refuses all bad physical lines',()=>{
 const h=load(path.join(__dirname,'../index.html'));
 const capture=source('plus.js').match(/  function capture\([\s\S]*?\n  }/)[0];
 const ctx={window:h.window,el:id=>h.nodes[id],document:{querySelector:()=>null},alm:{urlState:Object.assign(()=>0, {withoutWrites:f=>f(),read:()=>null,write:()=>true,isSuspended:()=>false})},derive:a=>a,
 __almGoshValidationSnapshot:h.window.__almGoshValidationSnapshot,__almGoshValidationRestore:h.window.__almGoshValidationRestore,__almGoshValidationRun:h.window.__almGoshValidationRun};
 vm.createContext(ctx);vm.runInContext(capture+'; this.capture=capture;',ctx);
 const a=ctx.capture('effect, SE, label\n\n.1,.2,A\n.2,.3,B\n.3,.4,C');assert.equal(a.summary.k,3);
 assert.throws(()=>ctx.capture('.1,.2,A\nBAD,.3,B\n.3,0,C'),/Line 2:.*Line 3:/);
});
test('L02 both live adapters use the same parser, not line splitting',()=>{
 for(const p of ['validate/adapter.js','validate/adapter-plus.js']){
 const s=source(p).match(/function currentState\(\)[\s\S]*?\n[ ]*}/)[0];
 assert.match(s,/__almGoshParse/);assert.doesNotMatch(s,/split\(/);
 }
});
