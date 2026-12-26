const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
const fs=require('node:fs');
const path=require('node:path');
// The pinned doubles equal R to the last digit (Shi SD 1.8424952567488655 = R; see r-evidence/shi-sd-last-digit.R).
// The page computes theta with Math.pow(n, 0.6), which is not correctly rounded in every JavaScript engine:
// Node 24 returns R's 10.456395525912731, Node 20 and 22 return 10.456395525912733, and the SD then differs in
// its last digit. So numbers are compared to 4 ULP (relative 9e-16) instead of bit for bit; everything else stays exact.
const ULP4=4*Number.EPSILON;
const sameNum=(a,b)=>Object.is(a,b)||(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=ULP4*Math.max(Math.abs(a),Math.abs(b)));
function assertSame(got,want,where='value'){
  if(typeof want==='number'){ assert.ok(typeof got==='number'&&sameNum(got,want),`${where}: ${got} vs ${want}`); return; }
  if(Array.isArray(want)){ assert.ok(Array.isArray(got),where); assert.equal(got.length,want.length,where+'.length'); want.forEach((w,i)=>assertSame(got[i],w,`${where}[${i}]`)); return; }
  if(want&&typeof want==='object'){ assert.ok(got&&typeof got==='object',where); assert.deepEqual(Object.keys(got).sort(),Object.keys(want).sort(),where+' keys');
    for(const k of Object.keys(want)) assertSame(got[k],want[k],`${where}.${k}`); return; }
  assert.equal(got,want,where);
}
// Text that embeds full-precision numbers (the generated R script): same text, numbers to 4 ULP.
const NUM=/-?\d+\.\d+(?:e[-+]?\d+)?/g;
function assertSameText(got,want,where='text'){
  assert.equal(got.replace(NUM,'#'),want.replace(NUM,'#'),where);
  const g=got.match(NUM)||[], w=want.match(NUM)||[];
  w.forEach((x,i)=>assert.ok(sameNum(Number(g[i]),Number(x)),`${where}: number ${i} ${g[i]} vs ${x}`));
}
test('default inputs, all table numbers and plot coordinates remain exactly unchanged',()=>{
  assertSame(JSON.parse(JSON.stringify(page().snapshot())),JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/default-page.json'),'utf8')),'snapshot');
});
// L01/L02 supersede the archived defective behavior: invalid required quantiles must be refused.
// Retain the original fixture for unchanged valid inputs and ordered ties.
const main=()=>{ // main's behaviour on the same input, computed from origin/main's runCalc copied into the fixture
  return JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/main-invalid-quantiles.json'),'utf8'));
};
for(const [field,value] of [['q1',''],['m','Infinity'],['b','9oops'],['q3','2']]) {
  test(`bad ${field}: invalid required quantile refused, field flagged, export blocked`,async()=>{
    const p=page(); p.set({[field]:value});
    assert.equal(p.ctx.__almLastM2M().refused,true);
    assert.equal(p.ctx.__almLastM2M().estimates.length,0);
    assert.match(p.document.getElementById('warn-slot').innerHTML,/No estimate is shown/);
    assert.equal(p.document.getElementById(field).attrs['aria-invalid'],'true');
    assert.match(p.document.getElementById('input-check').textContent,new RegExp('^Input check: (\\w+ and )?'+field+'\\b','i'));
    await assert.rejects(()=>p.ctx.M2MWorkflow.bundle(),/valid inputs/i);
  });
}
test('equal quantiles: tie note in #input-check, warn-slot and estimates unchanged',()=>{
  const p=page(); p.set({q1:'4.8'});
  const want=main().tie;
  assert.equal(p.document.getElementById('warn-slot').innerHTML,want.warnHTML);
  assertSame(JSON.parse(JSON.stringify(p.ctx.__almLastM2M())),want.results,'results');
  assert.match(p.document.getElementById('input-check').textContent,/equal.*round|round.*equal/i);
});
for(const scenario of ['C1','C2','C3']) test(scenario+' blank m is flagged, then the flag clears on recovery',()=>{
  const p=page(); p.set({scenario,m:''});
  assert.equal(p.document.getElementById('m').attrs['aria-invalid'],'true');
  assert.equal(p.ctx.__almLastM2M().refused,true);
  p.set({m:'4.8'});
  assert.equal(p.ctx.__almLastM2M().estimates.length,scenario==='C2'?2:3);
  assert.equal(p.document.getElementById('m').attrs['aria-invalid'],undefined);
  assert.equal(p.document.getElementById('input-check').textContent,'');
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
  const bundle=await w.bundle();
  assert.equal(bundle.payload.inputs.n,50);
  assert.equal(bundle.payload.results.estimates.length,3);
  assert.equal(bundle.payload.settings.displayDecimals,3);
  assert.ok(bundle.payload.appVersion);
  assert.equal(bundle.checksum,require('node:crypto').createHash('sha256').update(JSON.stringify(bundle.payload)).digest('hex'));
  const csv=w.csv(bundle);
  assert.match(csv,/sha256/); assert.match(csv,/Wan 2014/); assert.match(csv,/Shi 2020/);
});
// The old whole-script equality asserted missing-NA agreement and ambiguous package coverage.
// Keep the exact input/estimator contract; L16/L17/L24 test the corrected reporting separately.
test('generated R inputs and estimator definitions remain identical to origin/main (numbers to 4 ULP)',()=>{
  const core=s=>s.slice(s.indexOf('## ---- inputs the page analysed'),s.indexOf('## ---- recompute and compare'));
  const want=main();
  assertSameText(core(page().ctx.__almM2MRScript()),core(want.rscriptDefault),'R script');
  // L01 removes invalid result rows and sets page_refused; valid definitions above stay fixed.
  const p=page(); p.set({q1:''}); assert.match(p.ctx.__almM2MRScript(),/page_refused <- TRUE/);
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
test('an input edited after Estimate blocks the results download until Estimate is pressed again',async()=>{
  const p=page(), w=p.ctx.M2MWorkflow;
  p.document.getElementById('n').value='999';
  await assert.rejects(()=>w.bundle(),/changed since the last Estimate/);
  p.set({n:'999'});
  assert.equal((await w.bundle()).payload.inputs.n,999);
});
