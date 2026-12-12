const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
function contract(html) {
 const blocks=[...html.matchAll(/<!-- parity-b1:start -->\r?\n([\s\S]*?)<!-- parity-b1:end -->/g)];
 assert.equal(blocks.length,1,'one marked script block');
 assert.match(blocks[0][1],/^(?:<script src="parity-[a-z0-9-]+\.js"><\/script>\r?\n)+$/);
 assert.equal((blocks[0][1].match(/src="parity-b3.js"/g)||[]).length,1);
 assert.ok(!html.replace(blocks[0][0],'').includes('parity-b3'),'nothing else references module');
 assert.ok(html.indexOf(blocks[0][0])>html.indexOf('</main>'));
 return html.replace(/<script src="parity-b3.js"><\/script>\r?\n/,'');
}
function page() {
 const e={},appended=[];
 function element(){return {innerHTML:'',textContent:'',value:'',style:{},attrs:{},events:{},
  setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,f){(this.events[k]||=[]).push(f);},
  fire(k){for(const f of this.events[k]||[])f();},parentNode:{insertBefore(p){appended.push(p);}},appendChild(p){appended.push(p);}};}
 const document={createElement:element,body:element(),getElementById(id){return e[id]||=element();}};
 const ctx={document,console};ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
 const html=fs.readFileSync(path.join(root,'spec-collapse/index.html'),'utf8'),baseline=contract(html);
 const run=file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),ctx);
 for(const f of ['ma-core','trimfill','spec-collapse'])run(`shared/${f}.js`);
 run('spec-collapse/input.js');document.getElementById('scheme').value='uniform';
 for(const match of baseline.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(match[1],ctx);
 for(const m of baseline.matchAll(/src="(parity-[^"]+\.js)"/g))run('spec-collapse/'+m[1]);
 const snapshot=()=>JSON.stringify(Object.fromEntries(Object.entries(e).filter(([id])=>!id.startsWith('b3-')).map(([id,v])=>[id,[v.innerHTML,v.textContent,v.value]])));
 const before=snapshot(),original=JSON.stringify(ctx.__lastSpec);
 let source=fs.readFileSync(path.join(root,'spec-collapse/parity-b3.js'),'utf8');
 if(process.env.B3_MUTATION==='stale')source=source.replace('get(id).addEventListener(event,invalidate);','get(id);');
 if(process.env.B3_MUTATION==='default')source+='\ndocument.getElementById("cards").innerHTML="changed";';
 vm.runInContext(source,ctx);e['b3-side'].value='left';
 return {e,before,snapshot,original,ctx,appended,html};
}
test('one marked block; original and previous panel output unchanged before and after opt-in',()=>{
 const p=page();assert.equal(p.snapshot(),p.before);assert.equal(p.e['b3-output'].textContent,'');
 p.e['b3-run'].fire('click');assert.match(p.e['b3-output'].textContent,/Adjusted effect/);
 assert.equal(p.snapshot(),p.before);assert.equal(JSON.stringify(p.ctx.__lastSpec),p.original);
 assert.ok(p.appended.some(p=>p.attrs['aria-label']==='Optional explicit-side trim-and-fill'&&p.innerHTML.startsWith('<details>')));
 assert.throws(()=>contract(p.html.replace('</main>','</main><script src="parity-b3.js"></script>')),/nothing else/);
});
test('ADVANTAGE: withdraw stale result on side/data edits; R objects require manual refit',()=>{
 const {e}=page();
 for(const id of ['data','b3-side'])for(const event of ['input','change']) {
  e['b3-run'].fire('click');assert.match(e['b3-output'].textContent,/Adjusted effect/);
  e[id].fire(event);assert.equal(e['b3-output'].textContent,'');assert.match(e['b3-status'].textContent,/Inputs changed/);
 }
 e['b3-run'].fire('click');e['btn-example'].fire('click');assert.equal(e['b3-output'].textContent,'');
});
test('uses current page data and selected side; errors are text, without stale output',()=>{
 const {e,ctx}=page();e.data.value='0.1,0.2\n0.3,0.25';
 for(const side of ['left','right']) {
  e['b3-side'].value=side;e['b3-run'].fire('click');
  assert.ok(e['b3-output'].textContent.includes(String(ctx.AlmSpecParityB3.analyze(e.data.value,side).mu)));
  assert.match(e['b3-status'].textContent,new RegExp('side: '+side));
 }
 e.data.value='0.1,<img src=x onerror=alert(1)>';e['b3-run'].fire('click');
 assert.equal(e['b3-output'].textContent,'');assert.match(e['b3-status'].textContent,/Row 1/);assert.equal(e['b3-status'].innerHTML,'');
});
