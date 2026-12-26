const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {page}=require('./harness.cjs');
const plain=x=>JSON.parse(JSON.stringify(x));
test('L19: export preserves source, counts and reconstructs modified table',()=>{
 const api=require('../result-export.js');
 const {ctx,el}=page();
 for(const measure of ['OR','RR','RD']) {
  el('measure').value=measure;ctx.run();
  const state=plain(ctx._rstate), saved=plain(state), source=el('data').value;
  const record=api.build(state,source);
  assert.equal(record.source,source);assert.equal(record.measure,measure);
  assert.equal(record.method,'DL');assert.equal(record.level,0.95);
  assert.equal(record.k,5);assert.equal(record.N,963);
  assert.deepEqual(record.rows,state.studies.map((counts,i)=>({id:i+1,label:state.labels[i],counts})));
  assert.deepEqual(record.results,state.page);
  const modified=plain(state.studies);
  state.page.mods.forEach(m=>modified[m.study-1][m.arm==='control'?'e0':'e1']+=m.dir);
  assert.deepEqual(record.modified,modified);assert.deepEqual(state,saved);
  record.rows[0].counts.e1++;assert.deepEqual(state,saved);
 }
 assert.throws(()=>api.build(null,''),/valid analysis/);
});
test('L19: summary and modification IDs distinguish duplicate labels',()=>{
 const {ctx,el}=page();
 assert.match(el('tbody').innerHTML,/Studies \/ total participants<\/th><td>5 \/ 963/);
 el('data').value=ctx.EXAMPLE.replace(/Study [A-E]/g,'Duplicate <label>');ctx.run();
 for(const m of ctx._rstate.page.mods) assert.ok(el('mods').innerHTML.includes('Row '+m.study+' · Duplicate &lt;label&gt;'));
});
test('L19: download serializes current results and is disabled after edits or invalid runs',async()=>{
 const {ctx,el}=page();ctx.FragilityExport=require('../result-export.js');
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 assert.match(html,/<script src="result-export.js"><\/script>/);
 assert.match(html,/id="btn-export"[^>]*>Download result JSON/);
 let blob,anchor,revoked;
 ctx.Blob=Blob;ctx.URL={createObjectURL(b){blob=b;return 'blob:test';},revokeObjectURL(u){revoked=u;}};
 ctx.setTimeout=fn=>fn();ctx.document.body={appendChild(){}};
 ctx.document.createElement=()=>anchor={click(){this.clicked=true;},remove(){this.removed=true;}};
 assert.equal(el('btn-export').disabled,false);el('btn-export').events.click();
 assert.equal(anchor.download,'fragility-result.json');assert.ok(anchor.clicked&&anchor.removed);
 assert.equal(revoked,'blob:test');assert.equal(blob.type,'application/json;charset=utf-8');
 assert.equal(JSON.parse(await blob.text()).source,el('data').value);
 el('data').events.input();assert.equal(el('btn-export').disabled,true);
 blob=null;el('btn-export').events.click();assert.equal(blob,null);
 el('data').value='invalid';ctx.run();assert.equal(el('btn-export').disabled,true);
 el('btn-example').events.click();assert.equal(el('btn-export').disabled,false);
 el('measure').events.change();assert.equal(el('btn-export').disabled,true);
});
test('bt2: a thousands separator ("1,000") is refused, not read as a smaller count plus a label',()=>{
 const {ctx,el}=page();
 for(const text of ['1, 1,000, 2, 1,000, A\n5,90,14,95,B','1, 1,005, 7, 1,005\n5,90,14,95']) {
  el('data').value=text;ctx.run();
  assert.equal(ctx._rstate,null,'analysed: '+el('tbody').innerHTML);
  assert.match(el('tbody').innerHTML,/Not computed: correct line 1/);
 }
 el('data').value='0, 100, 5, 100\n05, 90, 14, 95';ctx.run();
 assert.match(el('tbody').innerHTML,/correct line 2/);
 el('data').value='0, 100, 5, 100\n1, 90, 14, 95';ctx.run();
 assert.ok(ctx._rstate,'plain zero counts still analysed');
});
test('bt2: separators whose tails are not zero ("1,200, 5,500, 1,100, 4,800") are refused, and labels with commas are kept',()=>{
 const {ctx,el}=page();
 // read before as 1/200 vs 5/500 with the label "1,100, 4,800, Trial"
 for(const text of ['1,200, 5,500, 1,100, 4,800, Trial\n5,90,14,95,B','1,200, 1,500, 3, 1,400\n5,90,14,95']) {
  el('data').value=text;ctx.run();
  assert.equal(ctx._rstate,null,'analysed: '+el('tbody').innerHTML);
  assert.match(el('tbody').innerHTML,/Not computed: correct line 1/);
 }
 for(const [lab,want] of [['Smith, J, 2019','Smith, J, 2019'],['2019, Smith','2019, Smith'],['7','7'],['"12, 34, B"','12, 34, B']]) {
  assert.equal(ctx.parse('8,100,18,100,'+lab).errs.length,0,lab);
  assert.equal(ctx.parse('8,100,18,100,'+lab).labels[0],want);
 }
});
