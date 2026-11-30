const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const load=require('./page-harness.cjs');
const fixture=require('./fixtures/b4-oracle.json');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const baseline=html.replace(/<!-- bias-set-b4:start -->[\s\S]*?<!-- bias-set-b4:end -->\r?\n/,'');
function unchanged(a,b) {
 for(const [id,el] of b.els) for(const key of ['value','textContent','innerHTML','hidden']) assert.equal(a.els.get(id)[key],el[key],id+'.'+key);
}
test('b4 preserves earlier outputs and controls, and is an opt-in landmark',()=>{
 assert.notEqual(html,baseline);
 unchanged(load(),load({html:baseline}));
 assert.equal(load().els.get('bias-set-output').textContent,'');
 assert.match(html,/<details[^>]*id="bias-set-panel"[^>]*role="region"[^>]*aria-label=/);
 assert.doesNotMatch(html.match(/<details[^>]*id="bias-set-panel"[^>]*>/)[0],/\bopen\b/);
});
test('baseline check detects a planted change to existing output',()=>{
 const changed=load();changed.els.get('tbody').innerHTML+='mutation';
 assert.throws(()=>unchanged(changed,load({html:baseline})),/tbody/);
});
test('explicit action describes all five features without changing earlier outputs',()=>{
 const page=load(),before=load({html:baseline}),get=k=>page.els.get('bias-set-'+k);
 for(const mode of ['S = U','increased risk','decreased risk','outcome','exposure']) {
  get('mode').value=mode; get('rare-outcome').checked=true;
  for(const extra of [false,true]) {
   get('su').checked=extra;get('rare-exposure').checked=extra;
   get('run').listeners.click[0]();
   const out=JSON.parse(get('output').textContent);
   assert.ok(out.parameters.length);assert.equal(out.oracleVersion,'EValue 4.1.4');
   unchanged(page,before);
  }
 }
 get('mode').value='exposure';get('rare-outcome').checked=false;
 get('run').listeners.click[0]();assert.match(get('output').textContent,/row rare_outcome=false/);
 get('mode').value='<img src=x onerror=alert(1)>';get('run').listeners.click[0]();
 assert.match(get('output').textContent,/<img/);assert.equal(get('output').innerHTML,'');
});
test('advantage: JSON preserves assumptions and schema without custom R serialization',()=>{
 let src=fs.readFileSync(path.join(__dirname,'../parity-b4.js'),'utf8');
 // Used only for the recorded mutation run, never required for normal tests.
 if(process.env.B4_PLANT==='1') src=src.replace('inputs:JSON.parse(JSON.stringify(spec))','inputs:null');
 const ctx={};vm.createContext(ctx);vm.runInContext(src,ctx);
 for(const c of fixture.cases.filter(c=>!c.expected.error)) {
  assert.equal(c.expected.defaultJSON,'No method asJSON S3 class: bias');
  const output=JSON.parse(JSON.stringify(ctx.EValueBiasSets.describe(c.spec)));
  assert.deepEqual(output.inputs,c.spec,'assumptions survive export');
  assert.equal(output.n,c.expected.n);assert.equal(output.d,c.expected.d);
  assert.deepEqual(output.parameters.sort(),c.expected.parameters.map(p=>p.argument).sort());
 }
});
