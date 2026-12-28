import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
function harness() {
 const callbacks={}, control={id:'data',value:'A',checked:false}; let state=null, getSpec, refreshes=0;
 const c={WeakMap,Promise,JSON,Array,document:{querySelectorAll:()=>[control],addEventListener:(t,fn)=>callbacks[t]=fn,
   createElement:()=>({setAttribute(){},style:{}}),querySelector:()=>({insertAdjacentElement(){}})},
   AlmMethodsPanel:{mount:o=>{getSpec=o.getSpec;return {refresh(){refreshes++;}};}}};
 c.window=c;vm.createContext(c);vm.runInContext(readFileSync(new URL('../../../../shared/methods-panel-state.js',import.meta.url),'utf8'),c);
 const api=c.AlmMethodsPanelState.create({inputs:'#data',read:()=>state,build:(r,m)=>({resultsText:r.value,metadata:m}),page:'Test',slug:'test'});
 callbacks.DOMContentLoaded();
 return {api,control,fire:t=>callbacks[t]({target:{matches:()=>true}}),refreshes:()=>refreshes,spec:()=>getSpec(),set:r=>{state=r;}};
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

test('unchanged blur-time change preserves Copy while a changed input refreshes the stale state',async()=>{
 const h=harness(),r={value:'computed'};h.set(r);h.api.capture(r);await Promise.resolve();
 const before=h.refreshes();h.fire('change');await Promise.resolve();assert.equal(h.refreshes(),before);
 h.control.value='changed';h.fire('input');await Promise.resolve();assert.equal(h.refreshes(),before+1);assert.ok(h.spec().blocked);
 h.fire('change');await Promise.resolve();assert.equal(h.refreshes(),before+1);
});

test('synchronous validation replay coalesces rendering and restores the original captured result',async()=>{
 const h=harness(),original={value:'original'};h.set(original);h.api.capture(original);await Promise.resolve();
 const before=h.refreshes();
 for(let i=0;i<100;i++){h.api.begin();const r={value:'replay '+i};h.set(r);h.api.capture(r);}
 h.set(original);h.api.restore();await Promise.resolve();
 assert.equal(h.refreshes(),before+1);assert.equal(h.spec().resultsText,'original');
});
