'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('./fixtures/parity-b2-oracle.json');
const P=require(process.env.P30_B2_MUTANT||'../parity-b2.js');
test('ADVANTAGE: refusal names row, field, and value omitted by both R defaults',()=>{
 for(const message of Object.values(R.advantage))assert.doesNotMatch(message,/Row 2|-1/);
 assert.throws(()=>P.studyEffects([{label:'A',events_T:1,n_T:10,events_C:2,n_C:10},{label:'B',events_T:-1,n_T:10,events_C:2,n_C:10}]),/Row 2, events_T: invalid value -1/);
});
test('fractional and missing counts accepted by R remain accepted; closed-form metric <= 1e-6',()=>{
 for(const c of R.acceptance){
  const rows=structuredClone(R.cases[0].rows);rows[1].events_T=c.value;
  const csv=rows.map(r=>[r.label,r.events_T??'NA',r.n_T,r.events_C,r.n_C].join(',')).join('\n');
  P.studyEffects(P.parse(csv)).forEach((r,i)=>{for(const k of ['yi','vi']){
   if(c[k][i]===null)assert.equal(r[k],null);else assert.ok(Math.abs(r[k]-c[k][i])/Math.max(1,Math.abs(c[k][i]))<=1e-6);
  }});
 }
});
test('default page contract: one marked script-only block, no module references outside it',()=>{
 const html=fs.readFileSync(process.env.P30_B2_HTML_MUTANT||path.join(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
 const blocks=html.match(/<!-- P30-PARITY-BEGIN -->\n[\s\S]*?<!-- P30-PARITY-END -->/g)||[];
 assert.equal(blocks.length,1);
 const inner=blocks[0].split('\n').slice(1,-1);
 assert.ok(inner.every(l=>/^<script src="[^"]+"><\/script>$/.test(l)));
 assert.equal(inner.filter(l=>l==='<script src="parity-b2.js"></script>').length,1);
 assert.doesNotMatch(html.replace(blocks[0],''),/parity-b2|AlmRareParityB2/);
});
test('UI is opt-in, safe for labels, exposes policies/residuals, and clears stale results',()=>{
 class E{
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.events={};this.textContent='';}
  set value(v){this.v=v;}get value(){return this.v??(this.tag==='select'?this.children[0]?.value:'');}
  set innerHTML(v){throw Error('Unsafe HTML');}
  appendChild(e){this.children.push(e);return e;}replaceChildren(){this.children=[];}
  setAttribute(k,v){this.attrs[k]=v;}addEventListener(k,f){this.events[k]=f;}
 }
 const body=new E('body'),document={body,readyState:'complete',createElement:t=>new E(t),getElementById:()=>({value:'<b>unsafe</b>,0,10,2,10\nB,1,10,3,10'})};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../parity-b2.js'),'utf8'),{window:{document}});
 const all=e=>[e,...e.children.flatMap(all)],find=s=>all(body).find(e=>e.textContent===s);
 assert.equal(body.children[0].attrs['aria-label'],'Optional study correction tools');
 assert.ok(!all(body).some(e=>e.tag==='td'));
 find('Copy current Studies').events.click();
 find('Fitted pooled log OR (optional, for response residuals) ').children[0].value='-1';
 find('Correction policy ').children[0].value='all';
 find('Calculate study effects').events.click();
 assert.ok(all(body).some(e=>e.tag==='td'&&e.textContent==='<b>unsafe</b>'));
 assert.ok(all(body).some(e=>e.tag==='th'&&e.textContent==='Response residual'));
 all(body).find(e=>e.tag==='details').events.input();
 assert.ok(!all(body).some(e=>e.tag==='td'));
 find('Correction amount ').children[0].value='bad';find('Calculate study effects').events.click();
 assert.ok(all(body).some(e=>/Correction amount: invalid value NaN/.test(e.textContent)));
});
