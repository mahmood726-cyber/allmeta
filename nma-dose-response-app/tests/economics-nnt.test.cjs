const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function grab(src, name) {
 const start = src.indexOf('function ' + name + '(');
 if (start < 0) throw Error(name);
 const m = /\)\s*\{/.exec(src.slice(start));
 let d=0, j=start+m.index+m[0].length-1;
 for(let k=j;k<src.length;k++) { if(src[k]==='{')d++; else if(src[k]==='}' && --d===0)return src.slice(start,k+1); }
 throw Error('unbalanced '+name);
}
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, `${a} != ${b}`);

const src=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
function run(cer,effect,type){
 const nodes={}; for(const id of ['nntCER','nntEffect','nntEffectType','nntResults','nntValue','nnhValue','arrValue','terValue','nntInterpretation'])nodes[id]={value:'',style:{display:'grid'},textContent:''};
 nodes.nntCER.value=String(cer);nodes.nntEffect.value=String(effect);nodes.nntEffectType.value=type;
 const errors=[]; const c=vm.createContext({document:{getElementById:id=>nodes[id]},showNotification:m=>errors.push(m),announce(){}});
 vm.runInContext(grab(src,'calculateNNT'),c); c.calculateNNT(); return {nodes,errors};
}
for(const [cer,effect,type] of [[.5,3,'rr'],[.2,-1,'rr'],[.2,-1,'or'],[.2,-.3,'rd']])test(`reject impossible risk ${cer} ${effect} ${type}`,()=>{
 const r=run(cer,effect,type); assert.ok(r.errors.length); assert.equal(r.nodes.nntResults.style.display,'none');
});
test('valid RR calculator uses reciprocal ARR',()=>{const r=run(.2,.5,'rr');assert.equal(r.errors.length,0);assert.equal(r.nodes.nntValue.textContent,Math.ceil(1/(.2-.2*.5)));});
