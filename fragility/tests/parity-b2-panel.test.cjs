const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'),vm=require('node:vm');
const {page}=require('./harness.cjs');
const root=path.resolve(__dirname,'../..'), read=f=>fs.readFileSync(path.join(root,f),'utf8');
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
 for(const f of ['fragility/parity-engine.js','fragility/parity-panel.js','fragility/parity-b2.js','fragility/parity-b2-panel.js'])vm.runInContext(read(f),p.ctx);
 extra['b2-test'].value='z';extra['b2-drop'].value='false';extra['b2-to'].value='only0';
 return {...p,get:p.ctx.document.getElementById,created,exported:()=>exported};
}
const block=/<!-- BEGIN FRAGILITY B2 -->\r?\n<script src="parity-b2.js"><\/script>\r?\n<script src="parity-b2-panel.js"><\/script>\r?\n<!-- END FRAGILITY B2 -->\r?\n/g;
function baseline(html) {
 assert.equal((html.match(block)||[]).length,1,'one marked loader block');
 const stripped=html.replace(block,'');assert.doesNotMatch(stripped,/parity-b2/,'nothing else refers to B2');return stripped;
}
test('B2 loader contract and byte-identical default state for all built-in measures',()=>{
 const html=read('fragility/index.html'),old=page(baseline(html)),now=mounted(html);
 for(const id of ['tbody','mods'])assert.equal(now.el(id).innerHTML,old.el(id).innerHTML,'initial '+id);
 assert.equal(JSON.stringify(now.ctx.__almFragilityRState()),JSON.stringify(old.ctx.__almFragilityRState()),'initial state');
 for(const measure of ['OR','RR','RD']) {
  for(const p of [old,now]){p.el('measure').value=measure;p.ctx.run();}
  for(const id of ['tbody','mods'])assert.equal(now.el(id).innerHTML,old.el(id).innerHTML);
  const before=JSON.stringify(old.ctx.__almFragilityRState());
  assert.equal(JSON.stringify(now.ctx.__almFragilityRState()),before);
  now.get('b2-run').click();assert.doesNotMatch(now.get('b2-result').textContent,/Not computed:/);
  for(const id of ['tbody','mods'])assert.equal(now.el(id).innerHTML,old.el(id).innerHTML);
  assert.equal(JSON.stringify(now.ctx.__almFragilityRState()),before);
 }
});
test('B2 explicit run, labelled landmark, controls, safe output, export, and invalidation',()=>{
 const p=mounted();assert.ok(p.created.some(e=>e.tag==='section'&&e.attrs['aria-label']==='Optional interval and data handling sensitivity'));
 assert.equal(p.get('b2-result').textContent,'');assert.equal(p.get('b2-export').disabled,true);
 p.get('data').value='2,20,10,20,<img src=x onerror=bad()>\n3,30,12,30,B';
 p.get('b2-test').value='adhoc';p.get('b2-add').value='.1';p.get('b2-to').value='all';p.get('b2-drop').value='true';p.get('b2-tau').value='.2';
 p.get('b2-run').click();assert.doesNotMatch(p.get('b2-result').textContent,/Not computed:/);
 assert.match(p.get('b2-result').textContent,/Original pooled p-value:/);
 assert.ok(p.created.every(e=>!e.innerHTML.includes('<img')));
 p.get('b2-export').click();const r=p.exported();assert.equal(r.options.test,'adhoc');assert.equal(r.options.add,.1);assert.equal(r.options.to,'all');assert.equal(r.options.drop00,true);assert.equal(r.options.tau2,.2);assert.equal(r.labels[0],'<img src=x onerror=bad()>');assert.ok(r.pooled.audit);
 for(const [id,event] of [['data','input'],['measure','change'],['b2-test','change'],['b2-add','input'],['b2-to','change'],['b2-drop','change'],['b2-tau','input'],['btn-example','click']]) {
  p.get('b2-run').click();p.get(id).dispatch(event);assert.equal(p.get('b2-export').disabled,true,id);assert.match(p.get('b2-result').textContent,/Input changed/);
 }
 p.get('b2-add').value='';p.get('b2-run').click();assert.match(p.get('b2-result').textContent,/add: empty value/);assert.equal(p.get('b2-export').disabled,true);
 p.get('b2-add').value='.5';p.get('b2-tau').value='-1';p.get('b2-run').click();assert.match(p.get('b2-result').textContent,/constrained to 0/);
});
