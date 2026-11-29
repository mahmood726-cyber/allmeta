const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const s=fs.readFileSync(path.join(__dirname,'../validate/adapter.js'),'utf8');
function state(k,mode,throws=false){
 let restored=false,called=false; const snap={};
 const code=s.match(/function currentState\(\)\{[\s\S]*?\n}/)[0];
 const ctx={window:{__almGoshParse:()=>Array(k).fill({})},document:{getElementById:id=>({value:id==='enum-mode'?mode:''}),querySelector:()=>null},
 __almGoshValidationSnapshot:()=>snap,__almGoshValidationRestore:x=>{assert.equal(x,snap);restored=true;},collectState:()=>{called=true;if(throws)throw Error('probe');return {ok:true};}};
 vm.createContext(ctx);vm.runInContext(code,ctx);return {run:()=>ctx.currentState(),restored:()=>restored,called:()=>called};
}
test('L18 live refuses streamed exact/auto above 15 without capture',()=>{for(const mode of ['auto','exact']){const h=state(16,mode);assert.throws(h.run,/streamed exact/i);assert.equal(h.called(),false);}});
test('L18 supported live captures restore on success and error',()=>{for(const [k,m] of [[3,'auto'],[16,'sample']]){let h=state(k,m);assert.equal(h.run().ok,true);assert.ok(h.restored());h=state(k,m,true);assert.throws(h.run,/probe/);assert.ok(h.restored());}});
