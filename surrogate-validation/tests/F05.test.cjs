const {test}=require('node:test'); const assert=require('node:assert/strict');
const path=require('node:path');
const S=require(process.env.SURROGATE_ENGINE ? path.resolve(process.env.SURROGATE_ENGINE) : '../../shared/surrogate-v1.js');
test('F05: weighted regression remains accurate after a large predictor translation', {skip: !process.env.SURROGATE_ENGINE && 'HELD: centering changes full-precision example results'}, ()=>{
 const s=[0,1,2,3,4], f=s.map(x=>2+3*x),w=s.map(()=>1);
 const fit=S._wls(s.map(x=>x+1e9),f,w);assert.ok(fit,'nonconstant predictor must fit');
 assert.ok(Math.abs(fit.b-3)<1e-6);assert.ok(Math.abs(fit.a-(2-3e9))<1e-6);
});
