// node --test bayesian-nma/tests/escape-names.test.cjs
// [B6] Treatment names are data: they arrive from the textarea, from a CSV import and from the shared
// ma-comparisons-v1 bus ("Load from bus"), and they were written into the effects table, the SUCRA table,
// the SUCRA bars and the network SVG as raw HTML. A name such as "<img src=x onerror=...>" ran as markup,
// and an ordinary name with "&" or "<" ("A<B", "R&D drug") was mangled. Names are now escaped everywhere
// they are rendered; the numbers and the exported results object are unchanged.
const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const vm=require('node:vm');
const html=fs.readFileSync(process.env.B6_PAGE || path.join(__dirname,'..','index.html'),'utf8');
function load() {
  const nodes=new Map();
  const el=id => { if(!nodes.has(id)) nodes.set(id,{id,value:'',textContent:'',innerHTML:'',style:{},setAttribute(){},addEventListener(t,f){this['on'+t]=f;}}); return nodes.get(id); };
  const c={console,Math,Number,JSON,Set,Map,Object,Array,String,isFinite,parseFloat,
    document:{getElementById:el,querySelector:()=>null,addEventListener(){}}};
  c.window=c; vm.createContext(c);
  el('ref').value='A'; el('direction').value='negative';
  const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('function fitNMA'));
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','..','shared','upper-tail.js'),'utf8'),c);
  vm.runInContext(script,c);
  return {c,el,run(text,ref){ el('src').value=text; if(ref!==undefined) el('ref').value=ref; el('btn-run').onclick(); }};
}
const EVIL='<img src=x onerror=alert(1)>';
const NET=['A, B, -0.30, 0.10',`A, ${EVIL}, -0.20, 0.12`,'A, R&D, -0.50, 0.15',`B, ${EVIL}, 0.10, 0.11`,'B, R&D, -0.25, 0.18'].join('\n');
const OUT=['eff-body','sucra','sucra-plot','network'];

test('treatment names are escaped in the effects table, SUCRA table, SUCRA bars and network SVG', () => {
  const h=load(); h.run(NET);
  const r=h.c.__almLastBNMA(); assert.ok(r, h.el('eff-body').innerHTML);
  for (const id of OUT) {
    const out=h.el(id).innerHTML;
    assert.ok(!out.includes('<img'), id+' renders the name as markup: '+out);
    assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt;'), id+' shows the name as text: '+out);
    assert.ok(out.includes('R&amp;D') && !/R&D/.test(out), id+' escapes "&": '+out);
  }
  // the results object keeps the raw names (it is data, not HTML)
  assert.ok(r.sucra.some(s=>s.treatment===EVIL));
  assert.ok(r.effects.some(e=>e.contrast===EVIL+' vs A'));
});

test('a reference name and disconnected-network names are escaped in the messages', () => {
  const h=load();
  h.run(`<b>ref</b>, B, -0.3, 0.1\n<b>ref</b>, C, -0.2, 0.1`, '<b>ref</b>');
  assert.ok(h.c.__almLastBNMA());
  assert.ok(!h.el('eff-body').innerHTML.includes('<b>'), h.el('eff-body').innerHTML);
  assert.ok(h.el('eff-body').innerHTML.includes('vs &lt;b&gt;ref&lt;/b&gt;'));
  h.run(`A, B, -0.3, 0.1\nC, <i>D</i>, -0.2, 0.1`, 'A');
  const msg=h.el('eff-body').innerHTML;
  assert.match(msg, /disconnected/);
  assert.ok(!msg.includes('<i>') && msg.includes('&lt;i&gt;D&lt;/i&gt;'), msg);
});

test('control: plain names render exactly as before', () => {
  const h=load(); h.run('A, B, -0.30, 0.10\nA, C, -0.20, 0.12\nB, C, 0.10, 0.11');
  assert.match(h.el('eff-body').innerHTML, /<code>B vs A<\/code>/);
  assert.match(h.el('network').innerHTML, />C<\/text>/);
});
