const {test}=require('node:test'),a=require('node:assert/strict');
test('full R export requires explicit scale and writes the chosen measure',()=>{
 const p=require('./page-harness.cjs')(), b=p.sb.RobmaFullR.build;
 a.throws(()=>b([.1,.2],[.2,.3],''),/measure/);
 for(const m of ['SMD','OR','RR','HR','ZCOR']) a.match(b([.1,.2],[.2,.3],m),new RegExp('measure = "'+m+'"'));
 a.throws(()=>b([.1,.2],[.2,.3],'injected'),/measure/);
});
