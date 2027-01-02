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
  // main's page reads the upper tail from shared/upper-tail.js (window.AlmTail); load it as the page does
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','..','shared','upper-tail.js'),'utf8'),c);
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
});
// Codex review of #837 and the parser rule (keep main's reading and warn; refuse only on certain evidence): a row
// that splits into exactly four fields is read as four fields, as on main, whatever its spacing ("A, B, 0,1" is
// effect 0, SE 1). When its last comma breaks the row's spacing it may be a decimal comma, so the row is named in a
// warning beside the result. Six fields ("A, B, -0,32, 0,08") is certain evidence and is still refused.
test('a four-field row with irregular spacing is read as four fields and named in a warning', () => {
  const h=load();
  h.run(['A, B, 0,1','A, B, -1, 1','A, C, -0.20, 0.12','B, C, 0.10, 0.11'].join('\n'));
  const r=h.c.__almLastBNMA(); assert.ok(r, h.el('eff-body').innerHTML);
  assert.equal(r.n_contrasts, 4);
  assert.match(h.el('parse-warn').textContent, /line 1/);
  assert.match(h.el('parse-warn').textContent, /0,1/);
  assert.equal(r.parse_warnings.length, 1);
  // controls: base reading, B vs A from the two A-B rows alone is 0.5 (Codex): check against a 2-row network
  h.run(['A, B, 0,1','A, B, -1, 1'].join('\n'));
  const r2=h.c.__almLastBNMA(); assert.ok(r2);
  assert.ok(Math.abs(r2.effects[0].estimate-0.5)<1e-12, JSON.stringify(r2.effects));   // B vs A = -(mean of A-B effects)
  assert.ok(Math.abs(r2.effects[0].se-Math.SQRT1_2)<1e-6, JSON.stringify(r2.effects));
  h.run(EX.join('\n'));
  assert.equal(h.el('parse-warn').textContent, '', 'a clean run clears the warning');
});
test('a row starting with # that is a valid contrast is analysed (as on main) and named; a # comment is skipped', () => {
  const h=load();
  h.run(['#Drug, A, -2, 0.1','A, B, -0.3, 0.1','A, B, -0.4, 0.1'].join('\n'));
  const r=h.c.__almLastBNMA(); assert.ok(r, h.el('eff-body').innerHTML);
  assert.equal(r.n_contrasts, 3);
  assert.ok(r.effects.some(e=>e.contrast.includes('#Drug')), JSON.stringify(r.effects));
  assert.match(h.el('parse-warn').textContent, /line 1/);
  h.run('# a comment line\n'+EX.join('\n'));
  assert.equal(h.c.__almLastBNMA().n_contrasts, 8);
  assert.equal(h.el('parse-warn').textContent, '');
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
  // numbered treatments in compact rows are names, not a decimal comma. The reference box says "1" here: a reference that is
  // not in the table (the default "A") is refused, not silently replaced by the first treatment (reference-not-in-data.test.cjs).
  h.el('ref').value='1';
  h.run(EX.map(r=>r.replace(/A/g,'1').replace(/B/g,'2').replace(/C/g,'3').replace(/D/g,'4').replace(/, /g,',')).join('\n'));
  assert.deepEqual(h.c.__almLastBNMA().effects.map(e=>e.contrast), ['2 vs 1','3 vs 1','4 vs 1']);
  const hook=h.c.__almBNMA(EX.join('\n'),'A','negative');
  assert.ok(Math.abs(hook.estimates.B.est-0.312003)<1e-6);
});
// Codex review of #837: a malformed contrast whose treatment starts with # disappeared without a word.
test('a malformed contrast that starts with # is refused; a comment is still skipped', () => {
  const h=load();
  for (const bad of ['#Drug, A, -2, 0.1, extra','#Drug, A, -2x, 0.1','#Drug, A, -2, 0'])
    refused(h, bad+'\nA, B, -0.3, 0.1\nA, B, -0.4, 0.1', ['line 1']);
  for (const note of ['# contrasts, from the review, extracted 2010, by MM','# a, b','#']) {
    h.run(note+'\n'+EX.join('\n')); assert.equal(h.c.__almLastBNMA().n_contrasts, 8, note);
  }
});
// A header row pasted with the data (from a spreadsheet, or netmeta's treat1, treat2, TE, seTE) was dropped on main; the
// strict parser refused the whole paste because of it. Only a first row whose effect and SE fields are column names is
// a header: a study row with a bad value there is still refused.
test('a header row pasted above the contrasts is skipped, as on main', () => {
  const h=load();
  for (const head of ['treat1, treat2, TE, seTE','treatmentA, treatmentB, effect, SE','A, B, logOR, SE','t1,t2,yi,sei','Treatment 1, Treatment 2, log OR, Standard error','# exported 2026\n\ntreat1,treat2,TE,seTE']) {
    h.run(head+'\n'+EX.join('\n'));
    const r=h.c.__almLastBNMA(); assert.ok(r, head+' -> '+h.el('eff-body').innerHTML);
    assert.equal(r.n_contrasts, 8, head);
    assert.equal(h.el('parse-warn').textContent, '', head);
  }
});
test('a row that is not a header is still refused where a header would be skipped', () => {
  const h=load();
  for (const bad of ['A, B, NA, NA','A, B, -0.3, se','A, B, TE, 0.1','A, B, missing, missing','treat1, treat2, TE, p'])
    refused(h, bad+'\n'+EX.join('\n'), ['line 1']);
  refused(h, EX.join('\n')+'\ntreat1, treat2, TE, seTE', ['line 9']);   // only the first row can be a header
});
// Codex second review of #837: a broken row for a treatment named "#Drug" on another row was taken as a comment and
// dropped, so "#Drug vs A" was estimated from the other row alone with nothing said.
test('a broken row whose first field is a treatment analysed elsewhere is refused, whatever its numbers look like', () => {
  const h=load();
  for (const bad of ['#Drug, A, -0.9,','#Drug, A, -0.9, NA','#Drug, A, \u22120.9, 0.1','#Drug, A, NA, NA'])
    refused(h, '#Drug, A, -0.3, 0.1\n'+bad+'\nA, B, -0.2, 0.1', ['line 2']);
  // the same treatment, refused even when the broken row comes first
  refused(h, '#Drug, A, -0.9,\n#Drug, A, -0.3, 0.1\nA, B, -0.2, 0.1', ['line 1']);
});
