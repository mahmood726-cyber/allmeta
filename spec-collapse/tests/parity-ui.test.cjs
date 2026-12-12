const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const block=/<!-- parity-b1:start -->\r?\n([\s\S]*?)<!-- parity-b1:end -->\r?\n/g;
function contract(html) {
  const blocks=[...html.matchAll(block)];assert.equal(blocks.length,1,'one marked script block');
  assert.match(blocks[0][1],/^(?:<script src="parity-[a-z0-9-]+\.js"><\/script>\r?\n)+$/);
  const baseline=html.replace(block,'');
  assert.ok(!/parity-(b1|funnel|loo|cumulative)/.test(baseline),'nothing outside the marked block refers to new modules');
  assert.ok(html.indexOf('<!-- parity-b1:start -->')>html.indexOf('</main>'));
  return {baseline,scripts:[...blocks[0][1].matchAll(/src="([^"]+)"/g)].map(m=>m[1])};
}
function page() {
  const elements={}, appended=[];
  function element(tag='div') {
    return {tag,innerHTML:'',textContent:'',value:'',style:{},attrs:{},events:{},
      setAttribute(k,v){this.attrs[k]=v;},
      addEventListener(k,fn){(this.events[k] ||= []).push(fn);},
      fire(k){for(const f of this.events[k]||[]) f();},
      parentNode:{insertBefore(){}},appendChild(el){appended.push(el);}};
  }
  const document={createElement:element,body:element('body'),getElementById(id){return elements[id] ||= element();}};
  document.getElementById('scheme').value='uniform';
  const ctx={document,console};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
  const html=fs.readFileSync(path.join(root,'spec-collapse/index.html'),'utf8');
  const {baseline,scripts}=contract(html);
  for(const name of ['shared/ma-core.js','shared/trimfill.js','shared/spec-collapse.js','spec-collapse/input.js']) vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),ctx);
  for(const m of baseline.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1],ctx);
  const snapshot=()=>JSON.stringify(Object.fromEntries(['data','cards','specs','banner','curve-n','leftout'].map(id=>[id,{html:elements[id].innerHTML,text:elements[id].textContent,value:elements[id].value}])));
  const before=snapshot(), original=JSON.stringify(ctx.__lastSpec);
  for(const name of scripts) {
    let source=fs.readFileSync(path.join(root,'spec-collapse',name),'utf8');
    // In-memory mutation only: no test rewrites a committed file or writes logs.
    if(process.env.PARITY_MUTATION==='stale') source=source.replace("input.addEventListener('input',invalidate);",'');
    vm.runInContext(source,ctx);
  }
  return {elements,ctx,appended,before,original,snapshot};
}
test('page isolation: only one script block; no original output or snapshot changes',()=>{
  const p=page();assert.equal(p.snapshot(),p.before);assert.equal(JSON.stringify(p.ctx.__lastSpec),p.original);
  assert.equal(p.elements['parity-output'].innerHTML,'');
  assert.equal(p.appended.length,1);assert.equal(p.appended[0].tag,'section');
  assert.equal(p.appended[0].attrs['aria-label'],'Optional single-model diagnostics');
  assert.ok(p.appended[0].innerHTML.startsWith('<details>'));
  p.elements['parity-run'].fire('click');
  assert.equal(p.snapshot(),p.before);assert.equal(JSON.stringify(p.ctx.__lastSpec),p.original);
  assert.match(p.elements['parity-output'].innerHTML,/Forest plot/);
  assert.match(p.elements['parity-output'].innerHTML,/Funnel plot/);
  assert.match(p.elements['parity-output'].innerHTML,/Complete leave-one-out/);
  assert.match(p.elements['parity-output'].innerHTML,/Ordered cumulative/);
});
test('ADVANTAGE: input edits immediately withdraw all stale diagnostics until explicit Run',()=>{
  const p=page(), e=p.elements;e['parity-run'].fire('click');assert.ok(e['parity-output'].innerHTML.length>100);
  e.data.value='0.1,0.2,A\n0.8,0.3,B';e.data.fire('input');
  assert.equal(e['parity-output'].innerHTML,'');assert.match(e['parity-status'].textContent,/Inputs changed/);
  e['parity-run'].fire('click');assert.ok(e['parity-output'].innerHTML.length>100);
  e['parity-order'].value='2,1';e['parity-order'].fire('input');assert.equal(e['parity-output'].innerHTML,'');
  e['parity-run'].fire('click');assert.ok(e['parity-output'].innerHTML.length>100);
  e['parity-order'].value='1,1';e['parity-run'].fire('click');assert.equal(e['parity-output'].innerHTML,'');assert.match(e['parity-status'].textContent,/order.*row/i);
  e['btn-example'].fire('click');assert.equal(e['parity-output'].innerHTML,'');
});
test('invalid row prevents all diagnostics, names raw value, and escapes hostile labels',()=>{
  const p=page(),e=p.elements;
  e.data.value='0.2,0,A\n0.1,0.3,B';e['parity-run'].fire('click');
  assert.equal(e['parity-output'].innerHTML,'');assert.match(e['parity-status'].textContent,/Row 1.*0/);
  e.data.value='NA,0.2,Missing\n0.2,-0.3,"<script>alert(1)</script>"';e['parity-run'].fire('click');
  assert.match(e['parity-status'].textContent,/Omitted NA rows: 1/);
  assert.ok(!e['parity-output'].innerHTML.includes('<script>'));
  assert.match(e['parity-output'].innerHTML,/&lt;script&gt;/);
});
test('isolation contract demonstrably rejects an unmarked module reference',()=>{
  const html=fs.readFileSync(path.join(root,'spec-collapse/index.html'),'utf8');
  assert.throws(()=>contract(html.replace('</main>','</main><script src="parity-b1.js"></script>')),/nothing outside/);
});
module.exports={contract};
