const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const load=require('./page-harness.cjs'), api=require('../parity-b2.js');
test('selection default baseline preserves every existing element and script',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const baseline=html.replace(/<!-- selection-b2:start -->[\s\S]*?<!-- selection-b2:end -->\r?\n/,'');
 assert.notEqual(baseline,html);
 assert.ok(!baseline.includes('selection-'));
 const original=load({html:baseline}), current=load();
 for(const [id,el] of original.els) for(const key of ['value','textContent','innerHTML','hidden']) assert.equal(current.els.get(id)[key],el[key],id+'.'+key);
 assert.equal(current.els.get('selection-output').textContent,'');
 assert.match(html,/<details[^>]*id="selection-panel"[^>]*role="region"[^>]*aria-label=/);
});
test('selection UI all oracle rows, error text and explicit Run leave main result untouched',()=>{
 const page=load(), get=k=>page.els.get('selection-'+k);
 const table=page.els.get('tbody').innerHTML,plot=page.els.get('plot').innerHTML;
 for(const c of require('./fixtures/selection-oracle.json').cases) {
  // Missing rare is an API error; the UI always makes this assumption explicit.
  if(c.measure!=='RR' && c.args.rare==null) continue;
  get('measure').value=c.measure;
  for(const k of ['est','lo','hi','true']) get(k).value=c.args[k]==null?'':String(c.args[k]);
  for(const k of ['rare','sel_pop','S_eq_U','risk_inc','risk_dec']) get(k).checked=!!c.args[k];
  get('run').listeners.click[0]();
  if(c.expected.error) assert.match(get('output').textContent,/Input error: Selection row .*=/);
  else assert.deepEqual(JSON.parse(get('output').textContent).result,api.bundle(c.measure,c.args).result);
  assert.equal(page.els.get('tbody').innerHTML,table); assert.equal(page.els.get('plot').innerHTML,plot);
 }
 get('est').value='<img src=x onerror=alert(1)>';
 get('run').listeners.click[0]();
 assert.match(get('output').textContent,/Input error: Selection row est=/);
 assert.equal(get('output').innerHTML,'');
 get('est').value='2'; get('lo').value=''; get('lo').validity.badInput=true;
 get('run').listeners.click[0]();
 assert.match(get('output').textContent,/Input error: Selection row lo=/);
});
test('selection advantage: portable effective assumptions and parameter interpretation',()=>{
 const args={est:2,lo:1.5,S_eq_U:true,risk_inc:true};
 const bundle=api.bundle('RR',args);
 assert.deepEqual(bundle.assumptions,{sel_pop:false,S_eq_U:true,risk_inc:true,risk_dec:false,true:1,rare:null});
 assert.deepEqual(bundle.parameters,['RR_UY|A=1']);
 assert.deepEqual(bundle.inputs,args);
 assert.equal(bundle.result.point,2);
 args.est=99;
 assert.equal(bundle.inputs.est,2);
 assert.equal(api.bundle('RR',{est:0}).result.point,'Infinity');
 const selected=api.bundle('RR',{est:2,sel_pop:true,S_eq_U:true});
 assert.deepEqual(selected.parameters,['RR_UY|S=1','RR_AU|S=1']);
 assert.match(selected.notes.join(' '),/additional assumptions.*ignored/);
 const oracle=require('./fixtures/selection-advantage.json');
 assert.equal(oracle.version,'4.1.4');
 assert.equal(oracle.has_input_record,false);
 assert.equal(oracle.has_assumption_record,false);
});
