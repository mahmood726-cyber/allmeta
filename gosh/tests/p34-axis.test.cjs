'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./fixtures/p34-axis.json');
const api=require('../parity-p34.js');
const symbols={'I^2':'I²','H^2':'H²','tau^2':'τ²',tau:'τ'};
test('plot.gosh.rma labels: exact text equivalence (math expressions rendered as Unicode)',()=>{
 assert.equal(fixture.version,'5.2.1');
 for(const c of fixture.cases)assert.deepEqual(api.axisLabels(c.measure,c.het,c.labels),
  [c.expected.x,symbols[c.expected.y]||c.expected.y]);
 for(const c of fixture.errors)assert.throws(()=>api.axisLabels('GEN',c.het),e=>e.message.includes(JSON.stringify(c.het)));
});
test('optional scatter retains R data; |app-R|/max(1,|R|) <= 1e-6',()=>{
 for(const het of ['QE','I2','H2','tau2','tau']){
  const plot=api.scatter(fixture.rows,het);
  fixture.rows.forEach((r,i)=>{for(const [v,ref] of [[plot.points[i].x,r.estimate],[plot.points[i].y,r[het]]])assert.ok(Math.abs(v-ref)/Math.max(1,Math.abs(ref))<=1e-6);});
 }
});
test('page integration is one marked block after all existing plots; no other module references',()=>{
 const html=fs.readFileSync(process.env.P34_PAGE||path.join(__dirname,'../index.html'),'utf8');
 const block=/<!-- P34 optional workspace begin -->[\s\S]*?<!-- P34 optional workspace end -->\r?\n/g;
 assert.equal([...html.matchAll(block)].length,1);
 const baseline=html.replace(block,'');
 assert.ok(!baseline.includes('parity-p34')&&!baseline.includes('alm-parity-p34'));
 assert.ok(html.indexOf('<!-- P34')>html.lastIndexOf('id="plot"'));
 assert.match(html.match(block)[0],/<section[^>]+aria-label=/);
});
test('existing page engine outputs are byte-identical with the marked opt-in block removed',()=>{
 const os=require('node:os'),cp=require('node:child_process');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gosh-p34-'));
 try{
  const current=path.join(__dirname,'../index.html'),baseline=path.join(dir,'baseline.html');
  fs.writeFileSync(baseline,fs.readFileSync(current,'utf8').replace(/<!-- P34 optional workspace begin -->[\s\S]*?<!-- P34 optional workspace end -->\r?\n/,''),'utf8');
  const probe=p=>{
   const data=JSON.parse(cp.execFileSync(process.execPath,[path.join(__dirname,'page-probe.cjs'),p],{encoding:'utf8',timeout:45000,maxBuffer:32*1024*1024}));
   // The existing probe also returns its entire input source for structural
   // pytest checks. Compare all recorded engine/DOM outputs, not that source.
   delete data.html;return JSON.stringify(data);
  };
  assert.equal(probe(current),probe(baseline));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
// Minimal DOM contract; no browser, server, dependencies or fixture writes.
function boot(){
 const vm=require('node:vm'),nodes=new Map(),timers=[];let captures=0,source='original';
 class Element {
  constructor(tag='div'){this.tagName=tag;this.children=[];this.attrs={};this.events={};this.value='';this.checked=false;this.textContent='';}
  setAttribute(k,v){this.attrs[k]=v;}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  addEventListener(event,fn){this.events[event]=fn;}
  set innerHTML(text){assert.equal(this,nodes.get('alm-parity-p34'),'user text must use textContent');for(const m of text.matchAll(/id="([^"]+)"/g))nodes.set(m[1],new Element());}
 }
 for(const id of ['alm-parity-p34','src','model','n-sample'])nodes.set(id,new Element());
 const document={getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};
 const window={AlmGoshSummary:{inputsKey:()=>source,capture:()=>{captures++;return {rows:fixture.rows,model:'DL',n:fixture.rows.length,sampled:false};}}};
 vm.runInNewContext(fs.readFileSync(process.env.P34_MODULE||path.join(__dirname,'../parity-p34.js'),'utf8'),{document,window,setInterval:fn=>timers.push(fn)});
 nodes.get('p34-het').value='I2';
 return {nodes,timers,document,get captures(){return captures;},edit:()=>{source='edited without an event';}};
}
test('opt-in DOM flow uses page capture, literal user text, and finite plot coordinates',()=>{
 const h=boot(),n=id=>h.nodes.get(id);
 assert.equal(h.captures,0);assert.equal(n('p34-plot').children.length,0);
 n('p34-custom').checked=true;n('p34-x').value='<img src=x onerror=alert(1)>&';n('p34-y').value='';
 n('p34-run').events.click();assert.equal(h.captures,1);
 const svg=n('p34-plot').children[0];
 assert.equal(svg.attrs.role,'img');
 assert.ok(svg.children.some(c=>c.tagName==='text'&&c.textContent===n('p34-x').value));
 const circles=svg.children.filter(c=>c.tagName==='circle');assert.equal(circles.length,fixture.rows.length);
 for(const c of circles)for(const coord of ['cx','cy'])assert.ok(Number.isFinite(Number(c.attrs[coord])));
});
test('ADVANTAGE: programmatic input changes invalidate the old labelled plot',()=>{
 const h=boot(),n=id=>h.nodes.get(id);n('p34-run').events.click();
 assert.equal(n('p34-plot').children.length,1);
 h.edit();for(const tick of h.timers)tick();
 assert.equal(n('p34-plot').children.length,0);
 assert.match(n('p34-status').textContent,/Inputs changed/);
 assert.equal(h.captures,1,'invalidation must not silently rerun analysis');
});
