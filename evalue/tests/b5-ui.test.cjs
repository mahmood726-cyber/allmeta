const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const load=require('./page-harness.cjs');
const oracle=require('./fixtures/b5-oracle.json');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const block=/<!-- interaction-b5:start -->[\s\S]*?<!-- interaction-b5:end -->\r?\n/;
const baseline=html.replace(block,'');
function unchanged(a,b) {
 for(const [id,e] of b.els) for(const k of ['value','textContent','innerHTML','hidden']) assert.equal(a.els.get(id)[k],e[k],id+'.'+k);
}
test('one marked opt-in block, no module references outside it; previous controls and outputs unchanged',()=>{
 assert.equal((html.match(/<!-- interaction-b5:start -->/g)||[]).length,1);
 assert.doesNotMatch(baseline,/parity-b5\.js|ic-b5-/);
 assert.ok(html.indexOf('<!-- interaction-b5:start -->')>html.lastIndexOf('</main>'));
 for(const id of ['ic-b5-panel','ic-b5-prop-panel']) {
  const tag=html.match(new RegExp('<details[^>]*id="'+id+'"[^>]*>'))[0];
  assert.match(tag,/role="region".*aria-label=/);assert.doesNotMatch(tag,/\bopen\b/);
 }
 const actual=load(),before=load({html:baseline});
 if(process.env.B5_DEFAULT_PLANT==='1') actual.els.get('tbody').innerHTML+='planted';
 unchanged(actual,before);
 assert.equal(actual.els.get('ic-b5-output').textContent,'');
 assert.equal(actual.els.get('ic-b5-prop-output').textContent,'');
 // Earlier built-in workflows still calculate identically.
 for(const measure of ['RR','OR','HR','MD']) {actual.run({measure,point:2});before.run({measure,point:2});unchanged(actual,before);}
});
test('explicit actions expose six interaction features and Prop; inputs never enter HTML',()=>{
 const page=load(),before=load({html:baseline}),get=k=>page.els.get('ic-b5-'+k);
 for(const dir of ['multi','positive','negative','unknown']) for(const stat of ['est','CI']) {
  get('direction').value=dir;get('stat').value=stat;get('true').value='.02';get('alpha').value='.1';
  get('run').listeners.click[0]();const out=JSON.parse(get('output').textContent);
  assert.ok(out.evalues[0].evalue>=1);if(dir==='unknown') assert.equal(out.candidates.length,2);
  unchanged(page,before);
 }
 get('prop-run').listeners.click[0]();assert.ok(JSON.parse(get('prop-output').textContent).Prop>0);
 unchanged(page,before);
 get('p1_1').value='';get('run').listeners.click[0]();assert.match(get('output').textContent,/row p1_1=""/);
 get('p1_1').value='.3';get('stat').value='<img src=x onerror=alert(1)>';get('run').listeners.click[0]();
 assert.match(get('output').textContent,/<img/);assert.equal(get('output').innerHTML,'');
 get('muB').value='-1';get('prop-run').listeners.click[0]();assert.match(get('prop-output').textContent,/row muB=-1/);
});
test('advantage: absolute interaction solver residual below 1e-12 versus default R residual above 1e-6',()=>{
 let src=fs.readFileSync(path.join(__dirname,'../parity-b5.js'),'utf8');
 // Mutation runs in memory only; no files are rewritten by the test.
 if(process.env.B5_PLANT==='1') src=src.replace('i<100;i++','i<12;i++');
 const ctx={AlmStats:require('../../shared/stats-qt.js')};vm.createContext(ctx);vm.runInContext(src,ctx);
 const c=oracle.cases.find(c=>c.id==='point');
 assert.ok(c.expected.evalues[0].bound>1e-6);
 const r=ctx.EValueInteraction.interaction(c.input).evalues[0];
 // Independently reconstruct the corrected RD contrast at the returned B.
 const x=c.input,B=r.biasFactor;
 const rd1=(x.p1_1/B-x.p1_0)*(x.f1*B+1-x.f1);
 const rd0=(x.p0_1*B-x.p0_0)*(x.f0+(1-x.f0)/B);
 assert.ok(Math.abs(rd1-rd0)<1e-12,'corrected contrast must reach target, not merely claim zero residual');
});
