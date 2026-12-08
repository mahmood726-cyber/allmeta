// node --test bayesian-nma/tests/strict-input.test.cjs
// [B6] A contrast row that is not read exactly is refused by line number, and nothing is analysed.
// On main parseFloat read "A, B, -0,32, 0,08" as effect -0, SE 32 (B vs A moved 0.312 -> 0.305 with no
// word), read "-0.32x" as -0.32, dropped unreadable rows silently, and analysed a "B, B" row (a typo:
// a treatment against itself) as an A-vs-B contrast. netmeta refuses treat1 == treat2.
// Valid point-decimal input is analysed exactly as before (R: metafor rma(mods = design, method = "DL")).
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const vm=require('node:vm');
const html=fs.readFileSync(process.env.B6_PAGE || path.join(__dirname,'..','index.html'),'utf8');
function load() {
  const nodes=new Map();
  const el=id => { if(!nodes.has(id)) nodes.set(id,{id,value:'',textContent:'',innerHTML:'',style:{},setAttribute(){},addEventListener(t,f){this['on'+t]=f;}}); return nodes.get(id); };
  const c={console,Math,Number,JSON,Set,Map,Object,Array,String,isFinite,parseFloat,
    document:{getElementById:el,querySelector:()=>null,addEventListener(){}}};
  c.window=c; vm.createContext(c);
  el('src').value=html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  el('ref').value='A'; el('direction').value='negative';
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function fitNMA'));
  vm.runInContext(script,c);
  return {c,el,run(text){ el('src').value=text; el('btn-run').onclick(); }};
}
const EX=['A, B, -0.30, 0.10','A, C, -0.20, 0.12','A, D, -0.50, 0.15','B, C, 0.10, 0.11','B, D, -0.25, 0.18','C, D, -0.35, 0.14','A, C, -0.25, 0.10','A, B, -0.32, 0.08'];
const withRow=(i,row)=>EX.map((r,j)=>j===i?row:r).join('\n');
function refused(h,text,mustShow) {
  h.run(EX.join('\n')); assert.ok(h.c.__almLastBNMA(),'baseline run shows a result');
  h.run(text);
  const msg=h.el('eff-body').innerHTML;
  for (const s of mustShow) assert.ok(msg.includes(s), JSON.stringify(text)+' -> '+msg);
  assert.equal(h.c.__almLastBNMA(), null, text);
  for (const id of ['sucra','sucra-plot','network','fit-summary']) assert.equal(h.el(id).innerHTML,'',id);
  assert.ok(!/vs A<\/code>/.test(msg), 'no effects table: '+msg);
}
test('a decimal comma is refused by line, not read as effect -0, SE 32', () => {
  const h=load();
  refused(h, withRow(7,'A, B, -0,32, 0,08'), ['line 8','-0,32','decimal comma']);
  refused(h, withRow(0,'A, B, -0.30, 0,10'), ['line 1','0,10']);
  // four fields after the split (SE missing): still a decimal comma, not effect -0, SE 30
  refused(h, withRow(0,'A, B, -0,30'), ['line 1','-0,30']);
});
test('integer effects and SEs written without spaces are valid rows, not decimal commas', () => {
  // Independent review of #837: "A,B,0,1" and "A,B,-3,1" were refused as decimal commas. A row whose
  // separators are all alike is four fields; only a comma that breaks a spaced row's pattern is a decimal.
  const h=load();
  for (const row of ['A,B,0,1','A,B,-3,1','A,B,-0.30,1']) {
    h.run(withRow(0,row));
    assert.ok(h.c.__almLastBNMA(), JSON.stringify(row)+' refused: '+h.el('eff-body').innerHTML);
  }
  h.run(EX.map(r=>r.replace(/, /g,',')).join('\n'));
  assert.ok(h.c.__almLastBNMA(), 'the example without spaces is analysed: '+h.el('eff-body').innerHTML);
});
test('a treatment compared with itself is refused, not analysed as a contrast with the reference', () => {
  const h=load();
  refused(h, withRow(7,'B, B, -0.32, 0.08'), ['line 8','same treatment']);
  refused(h, withRow(2,'A, A, -0.50, 0.15'), ['line 3','same treatment']);
});
test('trailing text, SE <= 0, a missing field and an extra field are refused by line', () => {
  const h=load();
  refused(h, withRow(7,'A, B, -0.32x, 0.08'), ['line 8','whole decimal number']);
  refused(h, withRow(4,'B, D, -0.25, 0'), ['line 5','SE']);
  refused(h, withRow(4,'B, D, -0.25, -0.18'), ['line 5','SE']);
  refused(h, withRow(5,'C, D, -0.35'), ['line 6','fields']);
  refused(h, withRow(5,'C, D, -0.35, 0.14, 7'), ['line 6','fields']);
  refused(h, withRow(5,', D, -0.35, 0.14'), ['line 6','treatment']);
});
test('a refusal message is text, not markup', () => {
  const h=load();
  refused(h, withRow(0,'<img src=x onerror=alert(1)>, <b>B</b>, -0.30x, 0.10'), ['line 1']);
  assert.ok(!/<img|<b>/.test(h.el('eff-body').innerHTML), h.el('eff-body').innerHTML);
});
test('valid input: same numbers as before and as metafor DL with the design matrix', () => {
  const h=load();
  for (const text of [EX.join('\n'), '# comment\n\n'+EX.join('\n')+'\n', EX.join('\r\n'), EX.map(r=>r.replace(/, /g,',')).join('\n')]) {
    h.run(text);
    const r=h.c.__almLastBNMA(); assert.ok(r, JSON.stringify(text));
    assert.equal(r.n_contrasts, 8);
    // R 4.x, metafor 4.4: rma(te, sei = se, mods = X, intercept = FALSE, method = "DL")
    const want={'B vs A':[0.312003,0.055032],'C vs A':[0.218563,0.062314],'D vs A':[0.542839,0.094505]};
    for (const e of r.effects) { assert.ok(Math.abs(e.estimate-want[e.contrast][0])<1e-6, e.contrast); assert.ok(Math.abs(e.se-want[e.contrast][1])<1e-6, e.contrast); }
    assert.equal(r.tau2, 0);
  }
  // numbered treatments in compact rows are names, not a decimal comma
  h.run(EX.map(r=>r.replace(/A/g,'1').replace(/B/g,'2').replace(/C/g,'3').replace(/D/g,'4').replace(/, /g,',')).join('\n'));
  assert.deepEqual(h.c.__almLastBNMA().effects.map(e=>e.contrast), ['2 vs 1','3 vs 1','4 vs 1']);
  const hook=h.c.__almBNMA(EX.join('\n'),'A','negative');
  assert.ok(Math.abs(hook.estimates.B.est-0.312003)<1e-6);
});
