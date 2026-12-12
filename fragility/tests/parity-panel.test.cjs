const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'),vm=require('node:vm');
const {page}=require('./harness.cjs');
const root=path.resolve(__dirname,'../..'), read=f=>fs.readFileSync(path.join(root,f),'utf8');
const block=/<!-- BEGIN FRAGILITY PARITY -->\r?\n<script src="parity-engine.js"><\/script>\r?\n<script src="parity-panel.js"><\/script>\r?\n<!-- END FRAGILITY PARITY -->\r?\n/g;
function contract(html) {
 const matches=html.match(block)||[]; assert.equal(matches.length,1,'one marked block of script tags');
 const baseline=html.replace(block,''); assert.doesNotMatch(baseline,/parity-(?:engine|panel)/,'nothing else refers to the module');
 return baseline;
}
function mounted(html=read('fragility/index.html')) {
 const p=page(html), extra={}, created=[];
 const original=p.ctx.document.getElementById;
 p.ctx.document.getElementById=id=>extra[id]||original(id);
 function element(tag) {
  let markup='';
  const e={tag,attrs:{},events:{},children:[],style:{},value:'',textContent:'',disabled:false,
   setAttribute(k,v){this.attrs[k]=v;},appendChild(c){this.children.push(c);if(tag==='select'&&!this.value)this.value=c.value;},
   addEventListener(k,f){(this.events[k]||=[]).push(f);},click(){this.dispatch('click');},dispatch(k){for(const f of this.events[k]||[])f();}};
  Object.defineProperty(e,'innerHTML',{get(){return markup;},set(s){markup=s;for(const m of s.matchAll(/<(input|select|button|pre)[^>]*id="([^"]+)"[^>]*>/g)){const n=element(m[1]);n.value=/value="([^"]*)"/.exec(m[0])?.[1]||'';n.disabled=/disabled/.test(m[0]);extra[m[2]]=n;}}});
  created.push(e);return e;
 }
 for(const id of ['data','measure','btn-example']) {
   const e=original(id), events=e.events; e.events={};
   for(const [k,f] of Object.entries(events))e.events[k]=[f];
   e.addEventListener=(k,f)=>(e.events[k]||=[]).push(f);
   e.dispatch=k=>{for(const f of e.events[k]||[])f();};
 }
 p.ctx.document.createElement=element; p.ctx.document.body=element('body');
 let exported; p.ctx.Blob=class {constructor(parts){exported=JSON.parse(parts[0]);}};
 p.ctx.URL={createObjectURL(){return 'blob:test';},revokeObjectURL(){}};p.ctx.setTimeout=f=>f();
 for(const f of ['fragility/parity-engine.js','fragility/parity-panel.js'])vm.runInContext(read(f),p.ctx);
 return {...p,get:p.ctx.document.getElementById,created,exported:()=>exported};
}
test('baseline requirement: exactly one marked loader block; no other module reference',()=>contract(read('fragility/index.html')));
test('default output is byte-identical with the loader block removed; opt-in runs leave it unchanged',()=>{
 const html=read('fragility/index.html'), baseline=page(contract(html)), current=mounted(html);
 for(const id of ['tbody','mods'])assert.equal(current.el(id).innerHTML,baseline.el(id).innerHTML,'initial '+id);
 for(const measure of ['OR','RR','RD']) {
   for(const p of [baseline,current]){p.el('measure').value=measure;p.ctx.run();}
   for(const id of ['tbody','mods'])assert.equal(current.el(id).innerHTML,baseline.el(id).innerHTML);
   assert.equal(JSON.stringify(current.ctx.__almFragilityRState()),JSON.stringify(baseline.ctx.__almFragilityRState()));
   current.get('parity-run').click();
   assert.doesNotMatch(current.get('parity-result').textContent,/Not computed:/);
   for(const id of ['tbody','mods'])assert.equal(current.el(id).innerHTML,baseline.el(id).innerHTML);
 }
});
test('panel landmark, all estimators, explicit run, alpha/null and safe labelled output/export',()=>{
 const p=mounted();
 assert.ok(p.created.some(e=>e.tag==='section'&&e.attrs['aria-label']==='Optional fragility sensitivity analysis'));
 assert.equal(p.get('parity-method').children.length,7);assert.equal(p.get('parity-method').value,'DL');
 assert.equal(p.get('parity-result').textContent,''); // markup contains initial prompt; no automatic calculation
 p.get('data').value='2,20,10,20,<img src=x onerror=bad()>\n3,30,12,30,Trial B';
 p.get('parity-alpha').value='.1';p.get('parity-null').value='1.2';p.get('parity-method').value='FE';p.get('parity-run').click();
 assert.match(p.get('parity-result').textContent,/FE; OR; 90.*null 1.2/);
 assert.ok(p.created.every(e=>!e.innerHTML.includes('<img')),'untrusted labels never reach innerHTML');
 p.get('parity-export').click();const r=p.exported();assert.equal(r.options.alpha,.1);assert.equal(r.options.nullValue,1.2);assert.equal(r.labels[0],'<img src=x onerror=bad()>');assert.equal(r.sourceText,p.get('data').value);
 for(const [id,event] of [['data','input'],['measure','change'],['parity-alpha','input'],['parity-null','input'],['parity-method','change'],['btn-example','click']]) {
  p.get('parity-run').click();p.get(id).dispatch(event);assert.equal(p.get('parity-export').disabled,true,id);assert.match(p.get('parity-result').textContent,/Input changed/);
 }
});
test('fractional inputs are accepted with rounding notices; invalid inputs clear result and export',()=>{
 const p=mounted();p.get('data').value='2.5,20,10,20,A\n3.5,30,12,30,B';p.get('parity-run').click();
 assert.match(p.get('parity-result').textContent,/2.5 rounded to 2/);assert.match(p.get('parity-result').textContent,/3.5 rounded to 4/);
 p.get('parity-alpha').value='0';p.get('parity-run').click();assert.match(p.get('parity-result').textContent,/Not computed: alpha: 0/);assert.equal(p.get('parity-export').disabled,true);
 p.get('data').value='2,,10,20';p.get('parity-run').click();assert.match(p.get('parity-result').textContent,/line 1, n1: invalid value/);
});
