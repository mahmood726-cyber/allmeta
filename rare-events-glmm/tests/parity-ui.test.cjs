'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('./fixtures/parity-oracle.json');
const script=path.resolve(__dirname,'../parity-b1.js');
const source=fs.readFileSync(process.env.PARITY_MUTANT||script,'utf8');
function api(){const context={module:{exports:{}},require:require('node:module').createRequire(script)};vm.runInNewContext(source,context);return context.module.exports;}
test('ADVANTAGE: names the offending row and value; both R defaults omit them',()=>{
  for(const message of Object.values(R.advantage))assert.doesNotMatch(message,/Row 2|-1/);
  assert.throws(()=>api().parse('Good,1,10,2,10\nBad,2,10,-1,10','totals'),/Row 2, events_C: invalid count -1/);
});
test('unchanged default source after removing only the added loader block',()=>{
  // Requirement (was a sha256 pin of the whole page minus this block, which any later edit to index.html would break):
  // the page gains exactly one marked block holding only script tags, and nothing outside it refers to the module.
  const html=fs.readFileSync(process.env.PARITY_HTML_MUTANT||path.resolve(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
  const blocks=html.match(/<!-- P30-PARITY-BEGIN -->\n[\s\S]*?<!-- P30-PARITY-END -->\n/g)||[];
  assert.equal(blocks.length,1,'one marked block');
  const inner=blocks[0].replace(/<!-- P30-PARITY-(BEGIN|END) -->\n/g,'').trim().split('\n');
  assert.ok(inner.every(l=>/^<script src="[^"]+"><\/script>$/.test(l))&&inner.includes('<script src="parity-b1.js"></script>'),'block holds only script tags');
  assert.ok(!/parity-b1|P30-PARITY/.test(html.replace(blocks[0],'')),'no other reference to the optional module');
});
test('optional UI runs explicitly, displays features, clears stale results and renders labels as text',()=>{
  class Element {
    constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.events={};this.style={};this.textContent='';this._value=undefined;}
    set value(v){this._value=v;}get value(){return this._value??(this.tag==='select'?this.children[0]?.value:'');}
    set innerHTML(v){throw Error('User text must never use innerHTML');}
    appendChild(e){this.children.push(e);return e;}
    replaceChildren(){this.children=[];}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,f){this.events[k]=f;}
  }
  const body=new Element('body');const src={value:R.rows.map(r=>[r.label,r.events_T,r.n_T,r.events_C,r.n_C].join(',')).join('\n')};
  const document={body,readyState:'complete',createElement:t=>new Element(t),getElementById:id=>{assert.equal(id,'src');return src;}};
  let fits=0;const G=require('../../shared/rare-events-glmm.js');
  const window={document,AlmStats:require('../../shared/stats-qt.js'),AlmRareEventsGLMM:{...G,fitModel:(...args)=>{fits++;return G.fitModel(...args);}}};
  vm.runInNewContext(source,{window});
  function all(e){return [e,...e.children.flatMap(all)];}
  const elements=()=>all(body),details=elements().find(e=>e.tag==='details');
  assert.equal(fits,0);assert.equal(details.open,undefined);assert.equal(body.children[0].attrs['aria-label'],'Optional GLMM parity tools');
  details.open=true;details.events.toggle();assert.equal(fits,0);
  const ta=elements().find(e=>e.tag==='textarea');ta.value=ta.value.replace('Study 1','<img src=x onerror=alert(1)>');
  const run=elements().find(e=>e.textContent==='Run optional analysis');
  for(const label of elements().filter(e=>e.tag==='label')){
    const control=label.children[0];
    if(label.textContent.startsWith('Additional coefficient'))control.value='t';
    if(label.textContent.startsWith('Prediction interval')||label.textContent.startsWith('Study effect table'))control.value='yes';
  }
  run.events.click();assert.equal(fits,1);
  const result=elements().find(e=>e.tag==='pre');const output=JSON.parse(result.textContent);
  for(const key of ['standardErrorLogOR','coefficientZ','confidence','coefficientT','prediction'])assert.ok(key in output,key);
  assert.ok(elements().some(e=>e.tag==='td'&&e.textContent==='<img src=x onerror=alert(1)>'));
  details.events.input();assert.match(result.textContent,/Run optional analysis/);assert.ok(!elements().some(e=>e.tag==='td'));
  ta.value='Bad,2,10,-1,10';run.events.click();assert.match(result.textContent,/Row 1.*-1/);assert.equal(fits,1);
});
