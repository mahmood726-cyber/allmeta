const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const fs=require('node:fs');
const path=require('node:path');
test('default inputs, all table numbers and plot coordinates remain exactly unchanged',()=>{
  assert.deepEqual(page().snapshot(),JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/default-page.json'),'utf8')));
});
for(const [field,value] of [['q1',''],['m','Infinity'],['b','9oops'],['q3','2']]) {
  test(`refuse bad ${field} with field-specific message and empty results`,()=>{
    const p=page(); p.set({[field]:value});
    assert.equal(p.ctx.__almLastM2M().refused,true);
    assert.equal(p.ctx.__almLastM2M().estimates.length,0);
    assert.match(p.document.getElementById('warn-slot').textContent,new RegExp(field,'i'));
  });
}
test('equal quantiles warn without changing estimates',()=>{
  const p=page(); p.set({q1:'4.8'});
  assert.match(p.document.getElementById('warn-slot').textContent,/equal.*round|round.*equal/i);
  assert.equal(p.ctx.__almLastM2M().estimates.length,3);
});
test('CSV infers C3, names bad lines/fields and refuses decimal commas',()=>{
  const w=page().ctx.M2MWorkflow;
  assert.equal(w.parseCSV('n,q1,m,q3\n50,3.5,4.8,6.1').scenario,'C3');
  assert.throws(()=>w.parseCSV('n,q1,m,q3\n50,3.5,wrong,6.1'),/line 2.*m/i);
  assert.throws(()=>w.parseCSV('n;q1;m;q3\n50;3,5;4,8;6,1'),/decimal.comma/i);
  assert.throws(()=>w.parseCSV('n,q1,m,q3\n50,3.5,4.8,6.1\n60,4,5,6'),/one.*row/i);
});
test('exports include all results, analysed inputs, settings, versions and verifiable checksum',async()=>{
  const p=page(), w=p.ctx.M2MWorkflow;
  p.document.getElementById('n').value='999';
  const bundle=await w.bundle();
  assert.equal(bundle.payload.inputs.n,50);
  assert.equal(bundle.payload.results.estimates.length,3);
  assert.equal(bundle.payload.settings.displayDecimals,3);
  assert.ok(bundle.payload.appVersion);
  assert.equal(bundle.checksum,require('node:crypto').createHash('sha256').update(JSON.stringify(bundle.payload)).digest('hex'));
  const csv=w.csv(bundle);
  assert.match(csv,/sha256/); assert.match(csv,/Wan 2014/); assert.match(csv,/Shi 2020/);
});
test('refused quantiles are independently checked in generated R',()=>{
  const p=page(); p.set({q1:''});
  assert.match(p.ctx.__almM2MRScript(),/valid_quantiles/);
});

for(const scenario of ['C1','C2','C3']) test(scenario+' clears refused results and recovers',()=>{
  const p=page(); p.set({scenario,m:''});
  assert.equal(p.document.getElementById('results-body').children.length,0);
  assert.equal(p.document.getElementById('plot').children.length,0);
  assert.equal(p.document.getElementById('m').attrs['aria-invalid'],'true');
  p.set({m:'4.8'});
  assert.equal(p.ctx.__almLastM2M().estimates.length,scenario==='C2'?2:3);
  assert.equal(p.document.getElementById('m').attrs['aria-invalid'],undefined);
});
test('CSV import button uses parser and failures retain the last analysis',()=>{
  const p=page();
  p.document.getElementById('csv-input').value='n,a,m,b\n80,1,4,9';
  p.document.getElementById('btn-import').listeners.click();
  assert.equal(p.ctx.__almM2MInputs().n,80);
  assert.equal(p.ctx.__almM2MInputs().scenario,'C2');
  const before=JSON.stringify(p.ctx.__almLastM2M());
  p.document.getElementById('csv-input').value='n,a,m,b\n80,1,no,9';
  p.document.getElementById('btn-import').listeners.click();
  assert.match(p.document.getElementById('import-status').textContent,/line 2.*m/i);
  assert.equal(JSON.stringify(p.ctx.__almLastM2M()),before);
});
test('file upload imports the same CSV path',async()=>{
  const p=page(), f=p.document.getElementById('csv-file');
  f.files=[{size:30,text:async()=>'n,q1,m,q3\n50,3,4,6'}];
  await f.listeners.change.call(f);
  assert.equal(p.ctx.__almM2MInputs().scenario,'C3');
  assert.equal(p.ctx.__almM2MInputs().m,4);
});
test('refused analyses cannot produce a results bundle',async()=>{
  const p=page(); p.set({n:'1'});
  await assert.rejects(()=>p.ctx.M2MWorkflow.bundle(),/valid inputs/);
});
test('CSV handles quotes, duplicate headers, missing n and unsupported scenarios',()=>{
  const w=page().ctx.M2MWorkflow;
  assert.equal(w.parseCSV('"n","q1","m","q3"\n"50","3","4","6"').scenario,'C3');
  for(const input of ['n,n,m\n50,50,4','q1,m,q3\n3,4,6','scenario,n,a,m,b\nBAD,50,1,4,6']) assert.throws(()=>w.parseCSV(input),/line [12]/i);
});
