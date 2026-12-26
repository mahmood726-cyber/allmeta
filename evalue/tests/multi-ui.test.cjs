const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const load=require('./page-harness.cjs'),api=require('../parity-b3.js');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const baseline=html.replace(/<!-- multi-b3:start -->[\s\S]*?<!-- multi-b3:end -->\r?\n/,'');
function unchanged(current,original) {
 for(const [id,el] of original.els) for(const key of ['value','textContent','innerHTML','hidden']) assert.equal(current.els.get(id)[key],el[key],id+'.'+key);
}
test('default output and all earlier controls are unchanged',()=>{
 assert.notEqual(baseline,html);unchanged(load(),load({html:baseline}));
 assert.equal(load().els.get('multi-output').textContent,'');
 assert.match(html,/<details[^>]*id="multi-panel"[^>]*role="region"[^>]*aria-label=/);
 assert.doesNotMatch(html.match(/<details[^>]*id="multi-panel"[^>]*>/)[0],/\bopen\b/);
});
test('baseline comparison detects a planted change',()=>{
 const changed=load();changed.els.get('tbody').innerHTML+='planted';
 assert.throws(()=>unchanged(changed,load({html:baseline})),/tbody/);
});
test('explicit Run UI replays all oracle cases without changing earlier outputs',()=>{
 const page=load(), original=load({html:baseline}),get=k=>page.els.get('multi-'+k);
 for(const group of ['rr','or','hr','ci','true','confounding','general','selected']) {
  for(const c of require('./fixtures/multi-'+group+'.json').cases) {
   if(c.measure!=='RR'&&c.args.rare==null)continue;
   for(const k of ['est','lo','hi','true'])get(k).value=c.args[k]==null?'':String(c.args[k]);
   get('rare').checked=!!c.args.rare;get('measure').value=c.measure;get('set').value=c.set;
   get('run').listeners.click[0]();
   if(c.expected.error)assert.match(get('output').textContent,/row.*=/);
   else assert.deepEqual(JSON.parse(get('output').textContent).result,api.calculate(c.measure,c.args,c.set));
   unchanged(page,original);
  }
 }
 get('measure').value='<img src=x onerror=alert(1)>';get('run').listeners.click[0]();
 assert.match(get('output').textContent,/<img/);assert.equal(get('output').innerHTML,'');
});
test('advantage: closed-form bias-factor residual beats default R root',()=>{
 const c=require('./fixtures/multi-general.json').cases.find(c=>c.measure==='RR'&&c.args.est===2&&c.args.lo===1.5&&c.set==='general');
 const residual=x=>Math.abs((x*x/(2*x-1))**2-2);
 assert.ok(residual(c.expected.point)>1e-8,'oracle default root has measurable residual');
 assert.ok(residual(api.calculate(c.measure,c.args,c.set).point)<1e-12,'closed-form residual');
});
