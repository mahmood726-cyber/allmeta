const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {oracle,compare,text}=require('./parity-b2-helper.cjs');
const root=path.resolve(__dirname,'../..');
function contract(html) {
  const blocks=[...html.matchAll(/<!-- parity-b1:start -->\r?\n([\s\S]*?)<!-- parity-b1:end -->/g)];
  assert.equal(blocks.length,1,'one marked script block');
  assert.match(blocks[0][1],/^(?:<script src="parity-[a-z0-9-]+\.js"><\/script>\r?\n)+$/);
  assert.equal((blocks[0][1].match(/src="parity-b2.js"/g)||[]).length,1);
  assert.ok(!html.replace(blocks[0][0],'').includes('parity-b2'),'nothing else references module');
  assert.ok(html.indexOf(blocks[0][0])>html.indexOf('</main>'));
  return html.replace(/<script src="parity-b2.js"><\/script>\r?\n/,'');
}
function page() {
  const e={},inserted=[];
  function element(tag='div') {return {tag,innerHTML:'',textContent:'',value:'',style:{},attrs:{},events:{},
    setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,f){(this.events[k]||=[]).push(f);},
    fire(k){for(const f of this.events[k]||[])f();},parentNode:{insertBefore(el){inserted.push(el);}},appendChild(){}};}
  const document={createElement:element,body:element('body'),getElementById(id){return e[id]||=element();}};
  const ctx={document,console};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
  const html=fs.readFileSync(path.join(root,'spec-collapse/index.html'),'utf8'),baseline=contract(html);
  const run=file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx);
  for(const f of ['ma-core','trimfill','spec-collapse'])run(`shared/${f}.js`);
  run('spec-collapse/input.js');e.scheme=document.getElementById('scheme');e.scheme.value='uniform';
  for(const match of baseline.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(match[1],ctx);
  for(const name of ['b1','funnel','loo','cumulative'])run(`spec-collapse/parity-${name}.js`);
  e['parity-run'].fire('click');
  const snapshot=()=>JSON.stringify(Object.fromEntries(Object.entries(e).filter(([id])=>!id.startsWith('b2-')).map(([id,v])=>[id,[v.innerHTML,v.textContent,v.value]])));
  const before=snapshot(),original=JSON.stringify(ctx.__lastSpec);
  for(const id of ['test','level','input','subset','tau','output','status','run'])document.getElementById('b2-'+id);
  let source=fs.readFileSync(path.join(root,'spec-collapse/parity-b2.js'),'utf8');
  if(process.env.B2_MUTATION==='stale')source=source.replace('get(id).addEventListener(\'input\',invalidate);get(id).addEventListener(\'change\',invalidate);','');
  vm.runInContext(source,ctx);
  e['b2-test'].value='knha';e['b2-level'].value='95';e['b2-input'].value='se';
  return {e,ctx,before,snapshot,original,inserted,html};
}
test('one marked script block; unchanged original output and previous diagnostics before and after opt-in Run',()=>{
  const p=page();assert.equal(p.snapshot(),p.before);assert.equal(p.e['b2-output'].textContent,'');
  p.e['b2-run'].fire('click');assert.match(p.e['b2-output'].textContent,/Effect/);
  assert.equal(p.snapshot(),p.before);assert.equal(JSON.stringify(p.ctx.__lastSpec),p.original);
  const panel=p.inserted.find(v=>v.attrs['aria-label']==='Optional model sensitivity');
  assert.equal(panel.attrs.role,'region');assert.ok(panel.innerHTML.startsWith('<details>'));
  assert.throws(()=>contract(p.html.replace('</main>','</main><script src="parity-b2.js"></script>')),/nothing else/);
});
test('ADVANTAGE: every model control withdraws stale output until explicit Run (metafor/meta objects retain it)',()=>{
  const {e}=page();
  for(const id of ['data','b2-test','b2-level','b2-input','b2-subset','b2-tau'])for(const event of ['input','change']) {
    e['b2-run'].fire('click');assert.match(e['b2-output'].textContent,/Effect/);
    e[id].fire(event);assert.equal(e['b2-output'].textContent,'',id+' '+event);assert.match(e['b2-status'].textContent,/Inputs changed/);
  }
  e['b2-run'].fire('click');e['btn-example'].fire('click');assert.equal(e['b2-output'].textContent,'');
});
test('combined controls use oracle values and refuse bad rows without stale results or HTML injection',()=>{
  const {e,ctx}=page(),c=oracle.combined;
  e.data.value=text(c,true);e['b2-input'].value='vi';e['b2-level'].value='90';e['b2-test'].value='adhoc';e['b2-tau'].value='.04';e['b2-subset'].value='1,3,6';
  e['b2-run'].fire('click');assert.match(e['b2-output'].textContent,/90% CI/);assert.match(e['b2-status'].textContent,/Included input rows: 1, 3, 6/);
  compare(ctx.AlmSpecParityB2.analyze(e.data.value,{input:'vi',level:90,test:'adhoc',tau2:.04,subset:'1,3,6'}).fit,c.expected);
  e['b2-subset'].value='<img src=x onerror=alert(1)>';e['b2-run'].fire('click');
  assert.equal(e['b2-output'].textContent,'');assert.match(e['b2-status'].textContent,/<img/);assert.equal(e['b2-status'].innerHTML,'');
});
