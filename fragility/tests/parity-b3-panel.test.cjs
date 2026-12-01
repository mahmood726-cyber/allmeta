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
  Object.defineProperty(e,'innerHTML',{get(){return markup;},set(s){markup=s;for(const m of s.matchAll(/<(input|select|button|pre|textarea|div)[^>]*id="([^"]+)"[^>]*>/g)){const n=element(m[1]);n.value=/value="([^"]*)"/.exec(m[0])?.[1]||'';n.disabled=/disabled/.test(m[0]);extra[m[2]]=n;}}});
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
 for(const f of ['fragility/parity-engine.js','fragility/parity-b2.js','fragility/parity-b3.js'])vm.runInContext(f.endsWith('parity-b3.js')&&process.env.B3_TEST_SOURCE?fs.readFileSync(process.env.B3_TEST_SOURCE,'utf8'):read(f),p.ctx);
 extra['b3-source'].value='page';
 return {...p,get:p.ctx.document.getElementById,created,exported:()=>exported};
}
const block=/<!-- BEGIN FRAGILITY B3 -->\r?\n<script src="parity-b3.js"><\/script>\r?\n<!-- END FRAGILITY B3 -->\r?\n/g;
function baseline(html){
 assert.equal((html.match(block)||[]).length,1,'one marked script block');
 const stripped=html.replace(block,'');assert.doesNotMatch(stripped,/parity-b3/,'nothing else refers to B3');return stripped;
}
test('B3 unchanged default outputs and explicit Run',()=>{
 const html=read('fragility/index.html'),old=page(baseline(html)),now=mounted(html);
 function compare(){
   for(const id of ['tbody','mods','data','measure','btn-export'])for(const key of ['innerHTML','textContent','value','disabled'])assert.equal(now.el(id)[key],old.el(id)[key],id+' '+key);
   assert.equal(JSON.stringify(now.ctx.__almFragilityRState()),JSON.stringify(old.ctx.__almFragilityRState()));
 }
 compare();assert.equal(now.get('b3-export').disabled,true);assert.equal(now.get('b3-plot').innerHTML,'');
 assert.ok(now.created.some(e=>e.tag==='section'&&e.attrs['aria-label']==='Optional modification trajectory and heterogeneity'));
 for(const measure of ['OR','RR','RD']){
   for(const p of [old,now]){p.el('measure').value=measure;p.ctx.run();}compare();
   now.get('b3-run').click();assert.doesNotMatch(now.get('b3-result').textContent,/Not computed/);compare();
   now.get('b3-export').click();const r=now.exported();assert.equal(r.options.measure,measure);assert.ok(r.steps.length);assert.ok(r.heterogeneity);
 }
});
test('B3 advantage: mapping and input edits invalidate stale plot and export',()=>{
 assert.equal(JSON.parse(read('fragility/tests/fixtures/B3-advantage.json')).snapshotUnchanged,true);
 const p=mounted(),m=JSON.parse(read('fragility/tests/fixtures/B3.json')).mapping;
 p.get('b3-source').value='named';p.get('b3-data').value=JSON.stringify(m.data);
 for(const k of ['e1','n1','e0','n0'])p.get('b3-'+k).value=m.columns[k];
 p.get('b3-run').click();assert.doesNotMatch(p.get('b3-result').textContent,/Not computed/);
 p.get('b3-export').click();assert.equal(p.exported().FI,m.FI);assert.deepEqual(p.exported().source.columns,m.columns);
 for(const [id,event] of [['data','input'],['measure','change'],['b3-source','change'],['b3-data','input'],['b3-e1','input'],['b3-n1','input'],['b3-e0','input'],['b3-n0','input'],['btn-example','click']]){
   p.get('b3-run').click();assert.equal(p.get('b3-export').disabled,false,id);assert.ok(p.get('b3-plot').innerHTML.includes('<svg'));
   p.get(id).dispatch(event);assert.equal(p.get('b3-export').disabled,true,id);assert.equal(p.get('b3-plot').innerHTML,'');assert.match(p.get('b3-result').textContent,/Input changed/);
 }
 p.get('b3-e1').value='missing';p.get('b3-run').click();assert.match(p.get('b3-result').textContent,/row 1.*missing/);assert.equal(p.get('b3-export').disabled,true);
});
test('B3 escaped SVG labels and readable text-only event ledger',()=>{
 const p=mounted();p.get('data').value='2,20,10,20,<img src=x onerror=bad()>\n3,30,12,30,B';
 p.get('b3-run').click();assert.doesNotMatch(p.get('b3-result').textContent,/Not computed/);
 assert.match(p.get('b3-plot').innerHTML,/&lt;img/);assert.doesNotMatch(p.get('b3-plot').innerHTML,/<img/);
 assert.match(p.get('b3-result').textContent,/<img/);assert.match(p.get('b3-result').textContent,/Lower\tUpper/);
});
