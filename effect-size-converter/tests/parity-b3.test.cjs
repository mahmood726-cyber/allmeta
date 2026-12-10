'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function load() {
  const context = {window: {}, document: {readyState: 'loading', addEventListener() {}}};
  vm.createContext(context);
  for (const file of ['../../shared/effect-size-accuracy.js', '../parity-b3.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), context);
  return context.window.ParityB3;
}
const close = (x, y) => assert.ok(Math.abs(x-y) < 1e-12, `${x} != ${y}`);
// Hand-derived illustrative inputs; no study identifiers or R-generated fixtures.
test('MN: mean and variance, including negative means and zero SD', () => {
  const api=load(); const r=api.compute('MN',{mi:-3,sdi:2,ni:4});
  close(r.yi,-3); close(r.vi,1); close(r.lb,-3-1.959963984540054);
  close(api.compute('MN',{mi:0,sdi:0,ni:4}).vi,0);
});
test('SMN: exact J at df=2 and LS variance', () => {
  const r=load().compute('SMN',{mi:2,sdi:2,ni:3});
  close(r.yi,1/Math.sqrt(Math.PI)); close(r.vi,1/3+1/(6*Math.PI));
});
test('MC: paired covariance and direction are retained', () => {
  const r=load().compute('MC',{m1i:8,m2i:5,sd1i:2,sd2i:3,ni:10,ri:0.5});
  close(r.yi,3); close(r.vi,0.7);
});
test('SMCC: change SD, exact J, LS variance', () => {
  const r=load().compute('SMCC',{m1i:4,m2i:2,sd1i:2,sd2i:2,ni:3,ri:0.5});
  close(r.yi,1/Math.sqrt(Math.PI)); close(r.vi,1/3+1/(6*Math.PI));
});
test('uncorrected standardized means mirror correct=FALSE', () => {
  const r=load().compute('SMN',{mi:2,sdi:2,ni:3},false);
  close(r.yi,1); close(r.vi,0.5);
});
test('paired sensitivity actually recalculates precision for each correlation', () => {
  const rows=load().sensitivity('MC',{m1i:8,m2i:5,sd1i:2,sd2i:3,ni:10,ri:0.2},true);
  close(rows.find(x=>x.ri===0).result.vi,1.3);
  close(rows.find(x=>x.ri===0.5).result.vi,0.7);
  close(rows.find(x=>x.ri===0.2).result.vi,1.06);
});
test('specific refusals: sample size, missing data, invalid correlation, zero denominator', () => {
  const a=load();
  assert.throws(()=>a.compute('MN',{mi:1,sdi:1,ni:2.5}),/whole number/);
  assert.throws(()=>a.compute('MN',{mi:'',sdi:1,ni:3}),/mi/);
  assert.throws(()=>a.compute('SMN',{mi:1,sdi:0,ni:3}),/positive SD/);
  assert.throws(()=>a.compute('MC',{m1i:1,m2i:0,sd1i:1,sd2i:1,ni:3,ri:1.1}),/between -1 and 1/);
  assert.throws(()=>a.compute('SMCC',{m1i:1,m2i:0,sd1i:1,sd2i:1,ni:3,ri:1}),/change SD/);
});
test('export reproduces measure, inputs, correction and checks yi/vi', () => {
  const a=load(), r=a.compute('SMN',{mi:2,sdi:2,ni:3},false);
  const script=a.rScript(r);
  assert.match(script,/metafor::escalc\(measure = "SMN"/);
  assert.match(script,/correct = FALSE/); assert.match(script,/ni = 3/);
  assert.match(script,/check\("batch 3: vi"/);
});

test('mounted within main, using the existing layout classes', () => {
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  assert.ok(html.indexOf('id="parity-b3"') >= 0 && html.indexOf('id="parity-b3"') < html.indexOf('</main>'));
  assert.equal((html.match(/id="parity-b3"/g)||[]).length,1);
  assert.match(html,/id="parity-b3" class="panel results"/);
  assert.match(fs.readFileSync(path.join(__dirname,'../parity-b3.js'),'utf8'),/class="grid-2"/);
});
test('R export accepts batch 3 as the sole result and tracks invalidation', () => {
  const source=fs.readFileSync(path.join(__dirname,'../r-check.js'),'utf8');
  const context={window:{}, document:{getElementById(){return null;},addEventListener(){}}};
  vm.createContext(context);
  for(const f of ['../../shared/effect-size-accuracy.js','../parity-b3.js']) {
    context.document.readyState='loading';
    vm.runInContext(fs.readFileSync(path.join(__dirname,f),'utf8'),context);
  }
  context.window.ParityB3.result=context.window.ParityB3.compute('MN',{mi:2,sdi:3,ni:9});
  vm.runInContext(source,context);
  assert.match(context.window.__escRScript(),/batch 3: vi/);
  context.window.ParityB3.result=null;
  assert.throws(()=>context.window.__escRScript(),/nothing to check/);
});

function domLoad() {
  const nodes={};
  class Element {
    constructor(tag) {this.tag=tag;this.children=[];this.events={};this.style={};this.dataset={};this.className='';this.value='';this.validity={badInput:false};this._text='';}
    set id(id) {this._id=id;nodes[id]=this;} get id(){return this._id;}
    set textContent(s){this._text=String(s);this.children=[];} get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ');}
    set innerHTML(s) {
      assert.equal(this.id,'parity-b3','Only constant panel markup may use innerHTML');
      for(const m of s.matchAll(/<(\w+)[^>]*id="([^"]+)"/g)) {const e=new Element(m[1]);e.id=m[2];this.appendChild(e);}
      nodes['b3-correct'].value='true';
    }
    appendChild(c){this.children.push(c);if(this.tag==='select' && this.value==='')this.value=c.value;return c;}
    addEventListener(event,fn){(this.events[event]??=[]).push(fn);}
    fire(event){for(const fn of this.events[event]||[])fn();}
  }
  const root=new Element('section');root.id='parity-b3';
  const document={readyState:'loading',addEventListener(){},getElementById:id=>nodes[id]||null,createElement:tag=>new Element(tag)};
  const c={window:{},document};vm.createContext(c);
  for(const f of ['../../shared/effect-size-accuracy.js','../parity-b3.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,f),'utf8'),c);
  c.window.ParityB3.init();
  return {api:c.window.ParityB3,nodes,root};
}
test('UI computes, announces refusals, and clears stale results/export on edits',()=>{
  const {api,nodes,root}=domLoad();
  for(const [k,v] of Object.entries({mi:'-3',sdi:'2',ni:'4'}))nodes['b3-'+k].value=v;
  nodes['b3-compute'].fire('click');close(api.result.yi,-3);
  assert.match(nodes['b3-output'].textContent,/-3/);
  root.fire('input');assert.equal(api.result,null);assert.equal(nodes['b3-output'].textContent,'');
  nodes['b3-ni'].value='2.5';nodes['b3-compute'].fire('click');
  assert.match(nodes['b3-message'].textContent,/Refused:.*whole number/);
  assert.equal(api.result,null);
  nodes['b3-ni'].value='4';nodes['b3-mi'].value='<img src=x onerror=alert(1)>';
  nodes['b3-compute'].fire('click');assert.match(nodes['b3-message'].textContent,/finite number for mi/);
  assert.doesNotMatch(nodes['b3-message'].textContent,/<img/);
});
test('UI shows paired sensitivity and warns about zero sampling variance',()=>{
  const {api,nodes}=domLoad();nodes['b3-measure'].value='MC';nodes['b3-measure'].fire('change');
  for(const [k,v] of Object.entries({m1i:8,m2i:5,sd1i:2,sd2i:3,ni:10,ri:.2}))nodes['b3-'+k].value=String(v);
  nodes['b3-compute'].fire('click');assert.match(nodes['b3-sensitivity'].textContent,/scenarios, not estimated/);
  assert.match(nodes['b3-sensitivity'].textContent,/1\.3000000/);
  nodes['b3-sd2i'].value='2';nodes['b3-ri'].value='1';nodes['b3-compute'].fire('click');
  close(api.result.vi,0);assert.match(nodes['b3-message'].textContent,/inverse-variance pooling is undefined/);
});
test('large-df approximation is disclosed, not claimed exact',()=>{
  const r=load().compute('SMN',{mi:1,sdi:1,ni:100002});assert.match(r.warning,/approximation/);
});

// ---- lane p20v fixes (tests written before the fix) ----
function cells(node, out=[]) { if (node.dataset && node.dataset.q) out.push(node); node.children.forEach(c=>cells(c,out)); return out; }
test('p20v: every displayed number carries its full-precision value (data-q / data-value)',()=>{
  const {api,nodes}=domLoad();nodes['b3-measure'].value='MC';nodes['b3-measure'].fire('change');
  for(const [k,v] of Object.entries({m1i:8,m2i:5,sd1i:2,sd2i:3,ni:10,ri:.2}))nodes['b3-'+k].value=String(v);
  nodes['b3-compute'].fire('click');
  const main=cells(nodes['b3-output']);
  assert.deepEqual(main.map(c=>c.dataset.q),['yi','vi','sei','ci.lb','ci.ub']);
  assert.deepEqual(main.map(c=>Number(c.dataset.value)),[api.result.yi,api.result.vi,api.result.sei,api.result.lb,api.result.ub]);
  const sens=cells(nodes['b3-sensitivity']);
  assert.equal(sens.length,5*4);
  const rows=api.sensitivity('MC',api.result.inputs,true);
  assert.deepEqual(sens.filter(c=>c.dataset.q==='sens.vi').map(c=>[Number(c.dataset.r),Number(c.dataset.value)]),JSON.parse(JSON.stringify(rows.map(x=>[x.ri,x.result.vi]))));  // rows come from the vm realm
});
test('p20v: n = 1 is refused with a reason (an SD needs 2 observations; escalc computes a variance anyway)',()=>{
  assert.throws(()=>load().compute('MN',{mi:2,sdi:3,ni:1}),/at least 2 observations/);
  assert.throws(()=>load().compute('MC',{m1i:8,m2i:5,sd1i:2,sd2i:3,ni:1,ri:.5}),/at least 2 observations/);
});
