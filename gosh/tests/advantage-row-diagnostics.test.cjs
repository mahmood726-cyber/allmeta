const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const load=require('./input-harness.cjs');
test('Extras names both missing-effect lines and refuses instead of omitting them',()=>{
 const h=load(path.join(__dirname,'../index.html'));
 const fn=fs.readFileSync(path.join(__dirname,'../plus.js'),'utf8').match(/  function capture\([\s\S]*?\n  }/)[0];
 const ctx={window:h.window,document:{querySelector:()=>null},el:id=>h.nodes[id],derive:a=>a,
 alm:{urlState:Object.assign(()=>0,{withoutWrites:f=>f(),read:()=>null,write:()=>true,isSuspended:()=>false})},
 __almGoshValidationSnapshot:h.window.__almGoshValidationSnapshot,__almGoshValidationRestore:h.window.__almGoshValidationRestore,__almGoshValidationRun:()=>{throw Error('Must refuse before fitting');}};
 vm.createContext(ctx);vm.runInContext(fn+';this.capture=capture;',ctx);
 assert.throws(()=>ctx.capture('.1,.2,A\n,.2,bad-B\n.3,.2,C\n,.2,bad-D\n.5,.2,E'),/Line 2: effect must be a complete number; Line 4: effect must be a complete number/);
});
