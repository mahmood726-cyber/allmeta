// [B6] N5, N6: a row that is not read exactly is refused by line number, and a blank, zero,
// negative or non-numeric tau prior scale is refused; in both cases no result is shown.
// Point-decimal input is read as before. Runs the page's own inline script in a small DOM stub.
// B6_PAGE=<path> runs it on another copy of index.html (used to show the tests fail on main).
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
async function load() {
  const html=fs.readFileSync(process.env.B6_PAGE || path.join(root,'index.html'),'utf8');
  const nodes=new Map();
  const el=id => { if(!nodes.has(id)) nodes.set(id,{id,value:'',textContent:'',innerHTML:'',disabled:false,style:{},
    addEventListener(t,f){this['on'+t]=f;}, setAttribute(){}, removeAttribute(){},
    closest(){ return {nextElementSibling:{setAttribute(){},removeAttribute(){}}}; }}); return nodes.get(id); };
  const c={console,Math,Number,JSON,Date,Array,Object,String,parseInt,parseFloat,isFinite,Promise,setTimeout,clearTimeout,
    document:{readyState:'complete',getElementById:el,querySelector:()=>null,addEventListener(){}}};
  c.window=c; vm.createContext(c);
  el('src').value=html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  for (const [id,v] of [['iter','2000'],['burn','500'],['tau-prior','1'],['chains','2']]) el(id).value=v;
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function parse(text)'));
  vm.runInContext(script,c);
  const h={c,el,html,async run(text,tau){ if(text!=null) el('src').value=text; if(tau!=null) el('tau-prior').value=tau; await c.run(); }};
  // The page runs once on load: wait for that run's own state (button re-enabled) before driving run().
  for (let i=0; i<6000 && el('btn-run').disabled; i++) await new Promise(r=>setTimeout(r,10));
  await new Promise(r=>setTimeout(r,50));
  for (let i=0; i<6000 && el('btn-run').disabled; i++) await new Promise(r=>setTimeout(r,10));
  return h;
}
const EX='0.25, 0.08, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan\n0.30, 0.09, Lee\n0.12, 0.07, Park\n0.22, 0.08, Chen\n0.32, 0.12, Garcia\n0.45, 0.17, Ahmed\n0.28, 0.10, Brown';
async function refused(h, text, tau, mustShow) {
  await h.run(EX,'1'); assert.ok(h.c.__almLastMCMC(), 'baseline run shows a result');
  await h.run(text,tau);
  const st=h.el('status').textContent;
  for (const s of mustShow) assert.ok(st.includes(s), JSON.stringify([text.split('\n')[0],tau])+' status: '+st);
  assert.equal(h.el('body').innerHTML, '', 'no posterior table');
  for (const id of ['mu-density','tau-density','trace']) assert.equal(h.el(id).innerHTML, '', id);
  assert.equal(h.c.__almLastMCMC(), null);
  assert.equal(h.c.__almRCheckInputs(), null);
  assert.equal(h.c.__almValidatorStudies().length, 0);
}
// Parser rule (Codex/agy review of #803): keep main's reading and warn; refuse only on certain evidence. A comma is a
// field break, as on main; a number-like "d,d" in a spaced row is named in a note beside the result.
test('N5: a possible decimal comma is read as main reads it (effect 0, SE 25) and named in a note', async () => {
  const h=await load();
  for (const [row, line, shown, te, se] of [
    ['0,25, 0,08, Smith', 1, '0,25', 0, 25],
    ['1,200.5, 0.20, Trial A', 1, '1,200.5', 1, 200.5],
    ['0.25, 1,200.5, Trial A', 1, '1,200.5', 0.25, 1],
    ['-0,12e-2, 0.20, Trial A', 1, '-0,12e-2', -0, 12e-2],
  ]) {
    const text=EX.replace('0.25, 0.08, Smith', row);
    const p=h.c.parse(text);
    assert.equal(p.errors.length, 0, row+' '+JSON.stringify(p.errors));
    assert.equal(p.notes.length, 1, row);
    assert.equal(p.notes[0].line, line);
    assert.ok(p.notes[0].reason.includes(shown), p.notes[0].reason);
    assert.deepEqual([p.rows[0].te, p.rows[0].se], [te, se], row);
    await h.run(text,'1');
    const st=h.el('status').textContent+' '+h.el('status').innerHTML;
    assert.ok(h.c.__almLastMCMC(), row+' analysed: '+st);
    assert.ok(st.includes('line '+line) && st.includes(shown), row+' status: '+st);
  }
  await refused(h, EX.replace('0.30, 0.09, Lee','0.30x, 0.09, Lee'), '1', ['line 4','whole decimal number']);
  await refused(h, EX.replace('0.12, 0.07, Park','0.12, 0, Park'), '1', ['line 5','SE must be positive']);
});
test('compact CSV with integer effects and SEs is read as written, with no note (Codex review of #803)', async () => {
  const h=await load();
  const p=h.c.parse('0,1,Smith\n1,2,Jones\n2,3,Lee');
  assert.equal(p.errors.length, 0, JSON.stringify(p.errors));
  assert.equal(p.notes.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(p.rows)), [{te:0,se:1,label:'Smith'},{te:1,se:2,label:'Jones'},{te:2,se:3,label:'Lee'}]);
  await h.run('0,1,Smith\n1,2,Jones\n2,3,Lee','1');
  assert.ok(h.c.__almLastMCMC(), h.el('status').textContent);
});
test('N6: a blank, zero, negative or non-numeric tau prior scale is refused with no result', async () => {
  const h=await load();
  for (const tau of ['', '0', '-1', 'abc', 'Infinity']) await refused(h, EX, tau, ['τ prior scale']);
});
test('valid point-decimal input is read exactly as before and still gives a result', async () => {
  const h=await load();
  const norm=r => JSON.parse(JSON.stringify(Array.isArray(r) ? r : r.rows));
  assert.deepEqual(norm(h.c.parse(EX)), EX.split('\n').map(l => { const p=l.split(', '); return {te:Number(p[0]),se:Number(p[1]),label:p[2]}; }));
  assert.deepEqual(norm(h.c.parse('-0.3, 0.1\n0.2, 0.15, Smith, 2010\n.5, 2e-1')),
    [{te:-0.3,se:0.1,label:'Study 1'},{te:0.2,se:0.15,label:'Smith, 2010'},{te:0.5,se:0.2,label:'Study 3'}]);
  for (const tau of ['1','0.5','2.5']) {
    await h.run(EX, tau);
    assert.ok(h.c.__almLastMCMC(), tau); assert.match(h.el('body').innerHTML, /<code>μ<\/code>/);
    assert.equal(h.c.__almRCheckInputs().tauPrior, Number(tau));
    assert.equal(h.c.__almRCheckInputs().rows.length, 9);
  }
});
test('blank, fractional, negative or zero iterations, burn-in or chains are refused; 4e3 iterations means 4000', async () => {
  const h=await load();
  for (const [id, bad] of [['iter',''],['iter','0'],['iter','1500.5'],['burn',''],['burn','-500'],['chains',''],['chains','0'],['chains','1.5']]) {
    const keep=h.el(id).value;
    await h.run(EX,'1'); assert.ok(h.c.__almLastMCMC(), 'baseline run');
    h.el(id).value=bad;
    await h.run(EX,'1');
    assert.equal(h.c.__almLastMCMC(), null, id+'='+JSON.stringify(bad));
    assert.equal(h.el('body').innerHTML, '', id);
    assert.ok(/whole number/.test(h.el('status').textContent), id+'='+bad+': '+h.el('status').textContent);
    h.el(id).value=keep;
  }
  h.el('iter').value='4e3';
  await h.run(EX,'1');
  assert.equal(h.c.__almLastMCMC().iter, 4000);
});
// Standing parser rule: a suspect row is read as main reads it, but the warning must be beside the results, name the
// row, and go away when the data is fixed or the run is refused.
test('a possible decimal comma is warned about beside the results, naming the row', async () => {
  const h=await load();
  assert.match(h.html, /<h2>Posterior summary<\/h2>\s*<div id="input-warn" role="alert"/);
  const box=() => h.el('input-warn');
  await h.run(EX.replace('0.40, 0.15, Khan','0,40, 0,15, Khan'),'1');
  assert.ok(h.c.__almLastMCMC(), 'still analysed');
  assert.equal(box().style.display, 'block');
  for (const s of ['line 3','0,40','looks like decimal commas, use dots']) assert.ok(box().textContent.includes(s), s+': '+box().textContent);
  await h.run(EX,'1');
  assert.equal(box().style.display, 'none'); assert.equal(box().textContent, '');
  await h.run(EX.replace('0.25, 0.08, Smith','0,25, 0,08, Smith'),'1'); assert.equal(box().style.display, 'block');
  await h.run(EX.replace('0.25, 0.08, Smith','abc, 0.08, Smith'),'1'); assert.equal(box().style.display, 'none');
});
// Settings follow the page's own minimums (#836): iterations >= 1000, burn-in >= 500 (the tau step size adapts during
// the first 500 iterations), chains 1 to 4, each a whole number judged on the digits typed. The refusal names the real
// minimum, never "at least 1" or "at least 0", whether or not #836's own settings check is also present.
test('settings below the page minimums are refused with the real minimum named', async () => {
  const h=await load();
  for (const [id, bad, words] of [
    ['iter','', ['Iterations','at least 1000']], ['iter','999', ['Iterations','at least 1000']],
    ['iter','1500.5', ['Iterations','at least 1000']], ['iter','1000.00000000000001', ['Iterations','at least 1000']],
    ['burn','', ['Burn-in','at least 500']], ['burn','0', ['Burn-in','at least 500']], ['burn','499', ['Burn-in','at least 500']],
    ['burn','499.99999999999999', ['Burn-in','at least 500']],
    ['chains','', ['Chains','1 to 4']], ['chains','0', ['Chains','1 to 4']], ['chains','5', ['Chains','1 to 4']],
    ['chains','2.5', ['Chains','1 to 4']]]) {
    const keep=h.el(id).value;
    await h.run(EX,'1'); assert.ok(h.c.__almLastMCMC(), 'baseline run');
    h.el(id).value=bad;
    await h.run(EX,'1');
    const st=h.el('status').textContent;
    assert.equal(h.c.__almLastMCMC(), null, id+'='+JSON.stringify(bad));
    for (const w of words) assert.ok(st.includes(w), id+'='+JSON.stringify(bad)+': '+st);
    assert.ok(!/at least [01]\b/.test(st), id+'='+JSON.stringify(bad)+': '+st);
    h.el(id).value=keep;
  }
  for (const [iter, burn, chains] of [['1000','500','1'], ['1000.0','5e2','4'], ['+2000','500.','2.0']]) {
    h.el('iter').value=iter; h.el('burn').value=burn; h.el('chains').value=chains;
    await h.run(EX,'1');
    const r=h.c.__almLastMCMC(); assert.ok(r, [iter,burn,chains]+': '+h.el('status').textContent);
    assert.deepEqual([r.iter, r.burn, r.chains], [Number(iter), Number(burn), Number(chains)]);
  }
});
test('the decimal-comma warning is cleared by every settings refusal', async () => {
  const h=await load();
  const box=() => h.el('input-warn');
  for (const [id, bad] of [['iter','999'],['burn','100'],['chains','5'],['iter','1000.00000000000001'],['chains','']]) {
    h.el('iter').value='2000'; h.el('burn').value='500'; h.el('chains').value='2';
    await h.run(EX.replace('0.40, 0.15, Khan','0,40, 0,15, Khan'),'1');
    assert.equal(box().style.display, 'block', 'warning shown first');
    h.el(id).value=bad;
    await h.run(null,'1');
    assert.equal(h.c.__almLastMCMC(), null, id+'='+bad);
    assert.equal(box().style.display, 'none', id+'='+bad+': warning left on screen');
    assert.equal(box().textContent, '', id+'='+bad);
  }
});
