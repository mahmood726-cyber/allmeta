// [B6] N2, N3, L3: a row that is not read exactly is refused by line number, and nothing is
// analysed; a failed fit clears the per-prior table. Point-decimal input is read as before.
// Runs the page's own inline script in a small DOM stub. B6_PAGE=<path> runs it on another copy
// of index.html (used to show the tests fail on main).
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
function load() {
  const html=fs.readFileSync(process.env.B6_PAGE || path.join(root,'index.html'),'utf8');
  const nodes=new Map();
  const el=id => { if(!nodes.has(id)) nodes.set(id,{id,value:'',textContent:'',innerHTML:'',style:{},addEventListener(t,f){this['on'+t]=f;}}); return nodes.get(id); };
  const alerts=[];
  const c={console,Math,Number,JSON,isFinite,parseFloat,String,Array,Object,setTimeout,clearTimeout,alert(m){alerts.push(m);},
    document:{readyState:'complete',getElementById:el,querySelector:()=>null,addEventListener(){},createElement:()=>el('_x')}};
  c.window=c; vm.createContext(c);
  for (const f of ['../shared/stats-qt.js','../shared/bma-tau.js']) vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),c);
  el('src').value=html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parse(text)'));
  vm.runInContext(script,c);
  return {c,el,alerts,run(text){ if(text!=null) el('src').value=text; el('btn-run').onclick(); }};
}
const EX='Trial 1, -0.42, 0.012\nTrial 2, -0.25, 0.018\nTrial 3, -0.55, 0.025\nTrial 4, -0.18, 0.030\nTrial 5, -0.38, 0.022';
function refused(h, text, mustShow) {
  h.run(EX); assert.ok(h.c.__almLastBMA(), 'baseline run shows a result');
  h.run(text);
  const card=h.el('summary-card').innerHTML;
  for (const s of mustShow) assert.ok(card.includes(s), JSON.stringify(text)+' card: '+card);
  assert.equal(h.c.__almLastBMA(), null, text);
  assert.equal(h.c.__almRCheckInputs(), null, text);
  assert.equal(h.el('per-model').innerHTML, '', text);
  assert.ok(!/μ̂ \(BMA\)/.test(card), text);
}
test('N2: a decimal comma is refused by line, not read as yi 0, vi 42', () => {
  const h=load();
  refused(h, EX.replace('Trial 1, -0.42, 0.012','Trial 1, -0,42, 0,012'), ['line 1','-0,42','decimal comma']);
  refused(h, EX.replace('Trial 3, -0.55, 0.025','-0,55, 0.025'), ['line 3','-0,55']);
  refused(h, EX.replace('Trial 2, -0.25, 0.018','Trial 2, -0.25, 0,018'), ['line 2','0,018']);
});
test('N3: vi = 0 and a number with trailing text are refused by line, not dropped or prefix-read', () => {
  const h=load();
  refused(h, EX.replace('0.012','0'), ['line 1','vi']);
  refused(h, EX.replace('-0.42','-0.42x'), ['line 1','whole decimal number']);
  refused(h, EX.replace('Trial 4, -0.18, 0.030','Trial 4, -0.18, 0.030, extra'), ['line 4','fields']);
});
test('L3: a failed fit clears the per-prior table of the previous run', () => {
  const h=load();
  h.run(EX); assert.notEqual(h.el('per-model').innerHTML, '');
  h.c.AlmBMA.fit=()=>({ok:false,error:'degenerate integrand'});
  h.run(EX);
  assert.match(h.el('summary-card').innerHTML, /BMA failed/);
  assert.equal(h.el('per-model').innerHTML, '');
  assert.equal(h.c.__almLastBMA(), null);
});
test('valid point-decimal input gives exactly the engine result on the rows as written', () => {
  const h=load();
  const B=h.c.AlmBMA;
  const BCG='Aronson 1948, -0.8893, 0.3256\nFerguson 1949, -1.5854, 0.1946\nRosenthal 1960, -1.3481, 0.4154\nHart 1977, -1.4416, 0.02\nFrimodt-Møller, -0.2175, 0.0512\nStein 1953, -0.7861, 0.0069\nVandiviere 1973, -1.6209, 0.223\nTPT Madras, 0.012, 0.004\nCoetzee 1968, -0.4694, 0.0564\nRosenthal 1961, -1.3713, 0.073\nComstock 1974, -0.3394, 0.0124\nComstock + Webster, 0.4459, 0.5325\nComstock 1976, -0.0173, 0.0714';
  for (const text of [EX, BCG, '# comment\n\nlabel, yi, vi\n'+EX, '-0.42, 0.012\n-0.25, 0.018\n.3, 1e-2']) {
    h.run(text);
    const rows=text.split('\n').filter(l=>l && l[0]!=='#' && !/^label/.test(l)).map(l=>l.split(', '));
    const yi=rows.map(r=>Number(r[r.length-2])), vi=rows.map(r=>Number(r[r.length-1]));
    const want=B.fit(yi,vi,B.defaultModels()), got=h.c.__almLastBMA();
    assert.ok(got, text);
    for (const k of ['muHat','sePost','ci_lo','ci_hi']) assert.equal(got[k], want[k], k);
    const rc=h.c.__almRCheckInputs().rows;
    assert.equal(rc.length, rows.length);
    if (rows[0].length===2) assert.equal(rc[0].label, 'Study 1');
  }
});
test('the page parser runs on its own and reads the hero example exactly (hero-sweep contract)', () => {
  // hub/shared/tests/hero-sweep.{test.cjs,spec.mjs} extract `function parse(text)` alone and run it on
  // the attached hero example; a parser that leans on page-scope constants dies with ReferenceError.
  const {cases, contract}=require('../../hub/shared/tests/hero-sweep-contract.cjs');
  const r=contract(cases.find(c => c.app==='bma-tau-priors'));
  assert.ok(r.actual.length>0);
  assert.deepEqual(r.actual, r.expected);
});
