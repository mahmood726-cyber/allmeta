const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'../validate/adapter.js'),'utf8');
// Requirement (revised in the review of PR 681): live validation re-runs captured draws, so it must refuse when the
// result ON SCREEN is a streamed exact enumeration (it would vouch for a different result), and must still run for
// the sampled preview that Auto mode shows (hub/shared/tests/validate-gosh.spec.mjs 'live sampled DL ...').
function state(k,shown,throws=false){
 let restored=false,called=false; const snap={};
 const code=s.match(/function currentState\(\)\{[\s\S]*?\n}/)[0];
 const ctx={window:{__almGoshParse:()=>Array(k).fill({}),_almLastGosh:()=>shown},document:{getElementById:()=>({value:'auto'}),querySelector:()=>null},
 __almGoshValidationSnapshot:()=>snap,__almGoshValidationRestore:x=>{assert.equal(x,snap);restored=true;},collectState:()=>{called=true;if(throws)throw Error('probe');return {ok:true};}};
 vm.createContext(ctx);vm.runInContext(code,ctx);return {run:()=>ctx.currentState(),restored:()=>restored,called:()=>called};
}
test('L18 live refuses a streamed exact result on screen above 15 without capture',()=>{
 const h=state(16,{enumeration:'exact-streamed'});assert.throws(h.run,/streamed exact/i);assert.equal(h.called(),false);
});
test('L18 supported live captures (sampled preview, small k) restore on success and error',()=>{
 for(const [k,shown] of [[3,{sampled:false}],[16,{sampled:true}]]){let h=state(k,shown);assert.equal(h.run().ok,true);assert.ok(h.restored());h=state(k,shown,true);assert.throws(h.run,/probe/);assert.ok(h.restored());}
});
