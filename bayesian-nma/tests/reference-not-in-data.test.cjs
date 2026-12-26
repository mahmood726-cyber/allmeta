// node --test bayesian-nma/tests/reference-not-in-data.test.cjs
// A reference typed into the page that is not a treatment of the table is refused by name and nothing is analysed.
// Until this fix fitNMA replaced it with the first treatment by name without a word: "placebo" for a table with
// "Placebo" (or any mistyped name) reported every effect against "Drug X", and the table, the SUCRA list and the
// exported JSON all carried a reference the user had not chosen. A blank box still means "first by name".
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
  return {c,el,run(text,ref){ el('src').value=text; el('ref').value=ref; el('btn-run').onclick(); }};
}
const DATA=['Drug X, Placebo, -0.30, 0.10','Drug X, Drug Y, -0.20, 0.12','Placebo, Drug Y, 0.15, 0.15','Drug Y, Drug X, 0.25, 0.20'].join('\n');
test('a typed reference that is not a treatment of the table is refused, naming the treatments', () => {
  const h=load();
  h.run(DATA,'Placebo'); assert.ok(h.c.__almLastBNMA(),'baseline run shows a result');
  for (const ref of ['placebo','Pbo','PLACEBO']) {
    h.run(DATA,ref);
    const msg=h.el('eff-body').innerHTML;
    assert.equal(h.c.__almLastBNMA(), null, ref+': no result may be kept');
    assert.match(msg,/nothing analysed/, ref);
    assert.ok(msg.includes(ref) && msg.includes('Drug X') && msg.includes('Drug Y') && msg.includes('Placebo'), ref+' -> '+msg);
    assert.ok(!/ vs Drug X<\/code>/.test(msg), ref+': no effects table against a reference it did not use');
    for (const id of ['sucra','sucra-plot','network','fit-summary']) assert.equal(h.el(id).innerHTML,'',id);
  }
});
test('a reference that is in the table is used; a blank box means the first by name', () => {
  const h=load();
  h.run(DATA,'Placebo'); assert.equal(h.c.__almLastBNMA().reference,'Placebo');
  h.run(DATA,'  Drug Y  '); assert.equal(h.c.__almLastBNMA().reference,'Drug Y');   // the box is trimmed, as before
  h.run(DATA,''); assert.equal(h.c.__almLastBNMA().reference,'Drug X');
});
test('the refusal names the treatment that an empty box really gives', () => {
  for (const [data, want] of [[DATA,'Drug X'],['A, 5-ASA, 0.30, 0.10\nA, B, -0.20, 0.12','A']]) {   // "5-ASA" sorts before "A"
    const h=load();
    h.run(data,'Pbo');
    assert.match(h.el('eff-body').innerHTML, new RegExp('leave the reference box empty to use '+want+'[.,]'));
    h.run(data,''); assert.equal(h.c.__almLastBNMA().reference, want);
  }
});
