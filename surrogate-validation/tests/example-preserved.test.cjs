const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');
const fs=require('node:fs'),path=require('node:path');const {example}=require('./helpers.cjs');
const S=require('../../shared/surrogate-v1.js');
test('accepted edits preserve every numeric engine field of the built-in teaching example', {skip:!process.env.BASELINE_ENGINE && 'Set BASELINE_ENGINE to the prior engine snapshot'}, ()=>{
 const source=process.env.BASELINE_ENGINE;
 const context={};vm.runInNewContext(fs.readFileSync(path.resolve(source),'utf8'),context);
 const a=context.AlmSurrogate.analyze({pairs:example()}),b=S.analyze({pairs:example()});
 function check(x,y,p) {if(typeof x==='number'||x===null||typeof x==='boolean') assert.equal(y,x,p);
  else if(x && typeof x==='object') for(const key of Object.keys(x)) check(x[key],y[key],p+'.'+key);}
 check(a,b,'result');
});
