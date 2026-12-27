// node --test bayesian-nma/tests/i2-df-zero.test.cjs
// Break-test B6 (2026-12-23): a tree network (no loop, no repeated comparison) has df = n - (treatments - 1) = 0,
// so there is no heterogeneity information. Q is then only floating-point residue (~1e-31), and
// `I2 = Q > df ? 100 * (Q - df) / Q : 0` read that residue as Q > 0 = df and printed I2 = 100 % beside tau2 = 0.
// R reference (netmeta 3.6.1, random effects, DL): netmeta(TE = c(-0.3, 0.15), seTE = c(0.1, 0.2), treat1 = c("A", "B"),
// treat2 = c("B", "C"), studlab = c("r1", "r2"), common = FALSE, method.tau = "DL")  ->  df.Q = 0, tau2 = NaN, I2 = NA.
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
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','..','shared','upper-tail.js'),'utf8'),c);
  vm.runInContext(script,c);
  return {c,el,run(text){ el('src').value=text; el('btn-run').onclick(); }};
}
const fitText=h=>h.el('fit-summary').innerHTML;
test('a tree network (df = 0) reports tau2 and I2 as not estimable, not as 0 or 100 %', () => {
  for (const text of ['A, B, -0.3, 0.1\nB, C, 0.15, 0.2',                       // chain
                      'A, B, -0.3, 0.1\nA, C, -0.2, 0.15\nA, D, -0.5, 0.12',   // star
                      'A, B, -0.37, 0.11\nB, C, 0.123, 0.21\nA, D, 0.7123, 0.13']) { // arbitrary decimals: Q = rounding residue
    const h=load(); h.run(text);
    const r=h.c.__almLastBNMA(); assert.ok(r, 'analysed: '+text);
    assert.equal(r.tau2, null, text);
    assert.equal(r.I2, null, 'I2 for a df = 0 network: '+JSON.stringify(text)+' -> '+r.I2);
    assert.match(fitText(h), /cannot be estimated/);
    assert.ok(!/100\.0%/.test(fitText(h)), fitText(h));
  }
});
test('with a repeated comparison (df = 1) I2 is still computed: Q = 12.5, I2 = 92 % (netmeta: I2 = 0.92)', () => {
  const h=load(); h.run('A, B, -0.3, 0.1\nA, B, -0.8, 0.1');
  const r=h.c.__almLastBNMA();
  assert.ok(Math.abs(r.I2-92)<1e-9, 'I2 = '+r.I2);
});
