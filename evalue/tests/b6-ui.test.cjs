const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const load=require('./page-harness.cjs'),oracle=require('./fixtures/b6-oracle.json');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const block=/<!-- meta-b6:start -->[\s\S]*?<!-- meta-b6:end -->\r?\n/;
const baseline=html.replace(block,'');
function unchanged(a,b){for(const [id,e] of b.els) for(const k of ['value','textContent','innerHTML','hidden']) assert.equal(a.els.get(id)[k],e[k],id+'.'+k);}
test('one marked block including script tag; nothing else references the module; old outputs unchanged',()=>{
 assert.equal((html.match(/<!-- meta-b6:start -->/g)||[]).length,1);
 assert.doesNotMatch(baseline,/parity-b6\.js|meta-b6-/);
 assert.ok(html.indexOf('<!-- meta-b6:start -->')>html.lastIndexOf('</main>'));
 assert.match(html.match(block)[0],/<section[^>]*aria-label=/);
 assert.match(html,/<details id="meta-b6-panel">/);
 const a=load(),b=load({html:baseline});
 if(process.env.B6_DEFAULT_PLANT==='1') a.els.get('tbody').innerHTML+='planted';
 unchanged(a,b);assert.equal(a.els.get('meta-b6-output').textContent,'');
 for(const measure of ['RR','OR','HR','MD']) {a.run({measure,point:2});b.run({measure,point:2});unchanged(a,b);}
});
test('controls reproduce every accepted oracle case and preserve existing output; unsafe text stays text',()=>{
 const a=load(),b=load({html:baseline}),get=k=>a.els.get('meta-b6-'+k);
 for(const c of oracle.cases.filter(c=>!c.expected.error)) {
  for(const k of ['yr','t2','q','muB','r','sigB','vyr','vt2','CI.level']) get(k).value=c.input[k]==null||c.input[k]==='NA'?(k==='CI.level'?'.95':''):String(c.input[k]);
  get('tail').value=c.input.tail||'';get('toward').checked=!!c.input['muB.toward.null'];
  get('run').listeners.click[0]();const out=JSON.parse(get('output').textContent);
  assert.equal(out.results.length,3);assert.equal(out.method,'parametric');
  const expected=require('../parity-b6.js').calculate(Object.fromEntries(Object.entries(c.input).map(([k,v])=>[k,v==='NA'?null:v])));
  assert.deepEqual(out.results,expected.results);unchanged(a,b);
 }
 get('tail').value='<img src=x onerror=alert(1)>';get('run').listeners.click[0]();
 assert.match(get('output').textContent,/row tail=.*<img/);assert.equal(get('output').innerHTML,'');
 get('tail').value='';get('yr').value='';get('run').listeners.click[0]();assert.match(get('output').textContent,/row yr=""/);
});
test('advantage: flag the R-compatible Prop SE direction mismatch, verified by differentiation',()=>{
 let src=fs.readFileSync(path.join(__dirname,'../parity-b6.js'),'utf8');
 if(process.env.B6_ADVANTAGE_PLANT==='1') src=src.replace("warnings.push('Prop SE uses", "[].push('Prop SE uses");
 const ctx={AlmStats:require('../../shared/stats-qt.js')};vm.createContext(ctx);vm.runInContext(src,ctx);
 const c=oracle.cases.find(c=>c.id==='0.4 above TRUE'),api=ctx.EValueMetaB6;
 const out=api.calculate(c.input),x=c.input,h=1e-5;
 const derivative=k=>(api.calculate({...x,[k]:x[k]+h}).results[0].Est-api.calculate({...x,[k]:x[k]-h}).results[0].Est)/(2*h);
 const actualSE=Math.hypot(derivative('yr')*Math.sqrt(x.vyr),derivative('t2')*Math.sqrt(x.vt2));
 assert.ok(Math.abs(actualSE-out.results[0].SE)>.01,'R-compatible SE differs materially from propagation of the returned point estimate');
 assert.ok(!c.messages.some(m=>/SE.*direction/.test(m)),'default R does not flag this SE discrepancy');
 assert.ok(out.warnings.some(m=>/SE.*bias direction/.test(m)),'must explain the discrepancy, not silently present this interval');
 assert.deepEqual(JSON.parse(JSON.stringify(api.calculate(out.input).results)),JSON.parse(JSON.stringify(out.results)));
});
