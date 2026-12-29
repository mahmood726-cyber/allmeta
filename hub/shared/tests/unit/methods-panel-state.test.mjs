import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
function harness() {
 const callbacks={}, control={id:'data',value:'A',checked:false}; let state=null, getSpec;
 const c={WeakMap,Promise,JSON,Array,document:{querySelectorAll:()=>[control],addEventListener:(t,fn)=>callbacks[t]=fn,
   createElement:()=>({setAttribute(){},style:{}}),querySelector:()=>({insertAdjacentElement(){}})},
   AlmMethodsPanel:{mount:o=>{getSpec=o.getSpec;return {refresh(){}};}}};
 c.window=c;vm.createContext(c);vm.runInContext(readFileSync(new URL('../../../../shared/methods-panel-state.js',import.meta.url),'utf8'),c);
 const api=c.AlmMethodsPanelState.create({inputs:'#data',read:()=>state,build:(r,m)=>({resultsText:r.value,metadata:m}),page:'Test',slug:'test'});
 callbacks.DOMContentLoaded();
 return {api,control,spec:()=>getSpec(),set:r=>{state=r;}};
}
test('completed results are blocked before a run, during a run, and after inputs change',()=>{
 const h=harness(); assert.ok(h.spec().blocked);
 const r={value:'computed'};h.set(r);h.api.begin();assert.ok(h.spec().blocked);
 h.api.capture(r);assert.equal(h.spec().resultsText,'computed');
 h.control.value='B';assert.ok(h.spec().blocked);
 h.api.begin();h.set(null);h.api.capture(null);assert.ok(h.spec().blocked);
});
test('async capture belongs to the inputs at run start, not inputs edited while sampling',()=>{
 const h=harness(), key=h.api.inputs(),r={value:'old inputs'};
 h.api.begin();h.control.value='B';h.set(r);h.api.capture(r,key);
 assert.ok(h.spec().blocked);h.control.value='A';assert.equal(h.spec().resultsText,'old inputs');
});
test('restoring a previously computed result uses its own captured inputs',()=>{
 const h=harness(),a={value:'a'},b={value:'b'};
 h.set(a);h.api.capture(a);h.control.value='B';h.set(b);h.api.capture(b);
 h.set(a);assert.ok(h.spec().blocked);h.control.value='A';assert.equal(h.spec().resultsText,'a');
});

test('run metadata does not change the result export schema',()=>{
 const h=harness(),r={value:'computed'},before=JSON.stringify(r),metadata={excluded:['line 4']};
 h.set(r);h.api.capture(r,undefined,metadata);
 assert.equal(JSON.stringify(r),before);assert.equal(h.spec().metadata,metadata);
 h.api.begin();h.api.restore();assert.equal(h.spec().resultsText,'computed');
});
