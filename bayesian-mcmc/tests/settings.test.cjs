// node --test bayesian-mcmc/tests/settings.test.cjs
// [B6] Iterations, burn-in and chains are read exactly or refused, and a refusal shows no result.
// Historical bug (already fixed on the base of PR #1171): parseInt read a blank burn-in as NaN,
// so no draw was ever kept and the page said "Done."
// above a table of dashes (SD 0.000, ESS 0) that the JSON export then carried as a result; a blank
// or 0 Chains threw (chains[0] undefined) and left "Sampling…" on screen beside a half-written
// table; "2.5" chains ran 2; a negative burn-in was accepted. Burn-in below 500 kept draws from
// the step-size adaptation (it runs for the first 500 iterations), so those draws are not from a
// fixed Markov kernel. Runs the page's own inline script in a small DOM stub.
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
async function load() {
  const nodes=new Map();
  // innerHTML and textContent share one store, as in a real DOM (the page writes status either way).
  const el=id => { if(!nodes.has(id)) { let h=''; nodes.set(id,{id,value:'',disabled:false,style:{},
    get innerHTML(){ return h; }, set innerHTML(v){ h=String(v); },
    get textContent(){ return h.replace(/<[^>]*>/g,''); }, set textContent(v){ h=String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;'); },
    addEventListener(t,f){this['on'+t]=f;}, setAttribute(){}, removeAttribute(){},
    closest(){ return {nextElementSibling:{setAttribute(){},removeAttribute(){}}}; }}); } return nodes.get(id); };
  const errors=[];
  const c={console,Math,Number,JSON,Date,Array,Object,String,parseInt,parseFloat,isFinite,Promise,setTimeout,clearTimeout,
    document:{readyState:'complete',getElementById:el,querySelector:()=>null,addEventListener(){}}};
  c.window=c; vm.createContext(c);
  el('src').value=html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  for (const [id,v] of [['iter','1000'],['burn','500'],['tau-prior','1'],['chains','2']]) el(id).value=v;
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function gibbs('));
  vm.runInContext(script,c);
  for (let i=0; i<50; i++) await new Promise(r=>setTimeout(r,20));
  return {c,el,errors,async run(set){ for (const [k,v] of Object.entries(set)) el(k).value=v;
    try { await c.run(); } catch (e) { errors.push(e.message); } }};
}
const OK={iter:'1000', burn:'500', chains:'2'};
async function refused(h,set,mustShow) {
  await h.run(OK); assert.ok(h.c.__almLastMCMC(),'baseline run shows a result');
  await h.run(set);
  const st=h.el('status').textContent;
  assert.deepEqual(h.errors, [], JSON.stringify(set)+': no uncaught error');
  for (const s of mustShow) assert.ok(st.includes(s), JSON.stringify(set)+' status: '+st);
  assert.ok(!/Done|Sampling/.test(st), JSON.stringify(set)+' status: '+st);
  assert.equal(h.el('body').innerHTML,'', JSON.stringify(set)+': no posterior table');
  for (const id of ['mu-density','tau-density','trace']) assert.equal(h.el(id).innerHTML,'',id);
  assert.equal(h.c.__almLastMCMC(), null, JSON.stringify(set));
  assert.equal(h.c.__almRCheckInputs(), null, JSON.stringify(set));
  assert.equal(h.el('btn-run').disabled, false);
}
test('iterations: blank, 0, below the page minimum, fractional or not a number are refused', async () => {
  const h=await load();
  for (const v of ['', '0', '999', '1500.5', 'abc', '-1000', '1e3x']) await refused(h, {...OK, iter:v}, ['Iterations']);
});
test('burn-in: blank, negative, fractional or inside the 500-iteration adaptation are refused', async () => {
  const h=await load();
  for (const v of ['', '-500', '600.5', '0', '100', '499']) await refused(h, {...OK, burn:v}, ['Burn-in']);
});
test('chains: blank, 0, above 4 or fractional are refused (no uncaught error)', async () => {
  const h=await load();
  for (const v of ['', '0', '5', '2.5']) await refused(h, {...OK, chains:v}, ['Chains']);
});
test('valid settings still run, and the run records exactly the settings typed', async () => {
  const h=await load();
  for (const s of [OK, {iter:'1000', burn:'500', chains:'1'}, {iter:'3000', burn:'2000', chains:'4'}, {iter:' 1000 ', burn:'500', chains:'3'}]) {
    await h.run(s);
    const r=h.c.__almLastMCMC(); assert.ok(r, JSON.stringify(s));
    assert.deepEqual([r.iter, r.burn, r.chains], [Number(s.iter), Number(s.burn), Number(s.chains)]);
    assert.ok(Number.isFinite(r.mu_mean) && Number.isFinite(r.tau_mean));
    assert.match(h.el('status').textContent, /Done/);
  }
});

// Codex review of #836: a whole number written with a decimal point or exponent (1000.0, 500.0, 2.0, 1e3) is that
// whole number, not a refusal; the run uses the validated value (parseInt("1e3") would be 1).
test('whole numbers written as 1000.0, 500.0, 2.0 or 1e3 run with those values', async () => {
  const h=await load();
  for (const s of [{iter:'1000.0', burn:'500.0', chains:'2.0'}, {iter:'1e3', burn:'5e2', chains:'1'}, {iter:'2000.', burn:'500', chains:'+2'}]) {
    await h.run(s);
    const r=h.c.__almLastMCMC(); assert.ok(r, JSON.stringify(s)+' status: '+h.el('status').textContent);
    assert.deepEqual([r.iter, r.burn, r.chains], [Number(s.iter), Number(s.burn), Number(s.chains)]);
    assert.match(h.el('status').textContent, /Done/);
  }
});

// Codex review of #836: judged on the digits typed, so a fraction too small for a double is still refused.
test('a fraction that a double rounds away is refused', async () => {
  const h=await load();
  await refused(h, {...OK, iter:'1000.00000000000001'}, ['Iterations']);
  await refused(h, {...OK, burn:'499.99999999999999'}, ['Burn-in']);
  await refused(h, {...OK, chains:'1.0000000000000001'}, ['Chains']);
  await refused(h, {...OK, iter:'10000000000000000001e-16'}, ['Iterations']);
});
