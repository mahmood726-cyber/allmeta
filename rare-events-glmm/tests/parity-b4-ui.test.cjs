'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('./fixtures/parity-b3-oracle.json');
test('batch 4 offline DOM: explicit action and stale diagnostics',()=>{
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.events={};this.style={};this.textContent='';}
  set value(v){this.v=v;}get value(){return this.v??(this.tag==='select'?this.children[0]?.value:'');}
  appendChild(e){e.parent=this;this.children.push(e);return e;}replaceChildren(){this.children=[];this.html='';}
  setAttribute(k,v){this.attrs[k]=v;}addEventListener(k,f,capture){(this.events[k]??=[]).push({f,capture});}
  set innerHTML(s){assert.doesNotMatch(s,/<img/);this.html=s;}
  querySelectorAll(q){return all(this).slice(1).filter(e=>q.includes('[')?e.tag===q.split('[')[0]&&e.attrs['aria-label']===q.match(/"([^"]+)"/)[1]:e.tag===q);}
  querySelector(q){return this.querySelectorAll(q)[0];}
  dispatchEvent(event){const chain=[];for(let e=this;e;e=e.parent)chain.push(e);for(const e of chain.slice().reverse())for(const h of e.events[event.type]||[])if(h.capture)h.f(event);for(const e of event.bubbles?chain:[this])for(const h of e.events[event.type]||[])if(!h.capture)h.f(event);}
 }
 const all=e=>[e,...e.children.flatMap(all)],body=new E('body'),pending=[];
 const csv=R.cases[0].rows.map(r=>[r.label,r.events_T,r.n_T,r.events_C,r.n_C].join(',')).join('\n');
 const document={body,readyState:'loading',createElement:t=>new E(t),getElementById:()=>({value:csv}),addEventListener:(k,f)=>pending.push(f),querySelector:q=>body.querySelector(q)};
 class Event{constructor(type,opts={}){this.type=type;this.bubbles=opts.bubbles;}}
 const window={document,Event,AlmStats:require('../../shared/stats-qt.js'),AlmRareEventsGLMM:require('../../shared/rare-events-glmm.js')};
 const context=vm.createContext({window});
 for(const file of ['parity-b1.js','parity-b2.js','parity-b3.js','parity-b4.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
 pending.forEach(f=>f());
 const find=s=>all(body).find(e=>e.textContent===s),click=s=>find(s).dispatchEvent(new Event('click',{bubbles:true}));
 const panel=document.querySelector('section[aria-label="Optional GLMM batch 4 tools"]');
 assert.ok(panel);assert.ok(!panel.querySelector('details').open);
 assert.ok(all(panel).filter(e=>e.tag==='pre').every(e=>e.textContent===''));
 click('Show latest batch-1 diagnostics');assert.ok(all(panel).some(e=>/successful batch-1/.test(e.textContent)));
 const first=document.querySelector('section[aria-label="Optional GLMM parity tools"]');
 first.querySelector('textarea').value=csv;click('Run optional analysis');
 click('Show latest batch-1 diagnostics');assert.ok(all(panel).some(e=>/"gradientCertified": false/.test(e.textContent)));
 first.querySelector('textarea').dispatchEvent(new Event('input',{bubbles:true}));
 click('Show latest batch-1 diagnostics');assert.ok(!all(panel).some(e=>/"gradientCertified"/.test(e.textContent)));
 panel.querySelector('textarea').value=csv.replace('Study 1','<img onerror="bad">');
 click('Run rank-correlation test');assert.ok(all(panel).some(e=>/"tau":/.test(e.textContent)));
 assert.ok(!all(panel).some(e=>e.html));
 panel.querySelector('textarea').dispatchEvent(new Event('input',{bubbles:true}));
 assert.ok(!all(panel).some(e=>/"tau":/.test(e.textContent)));
 panel.querySelector('textarea').value='Bad,-1,20,2,20';click('Run rank-correlation test');
 assert.ok(all(panel).some(e=>/Row 1, events_T: invalid value -1/.test(e.textContent)));
});
