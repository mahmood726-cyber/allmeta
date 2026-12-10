const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const load=require('./input-harness.cjs');
function setup() {
 const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
 const block=/<!-- P31 optional workspace begin -->[\s\S]*?<!-- P31 optional workspace end -->\r?\n/;
 assert.equal((html.match(/<!-- P31 optional workspace begin -->/g)||[]).length,1);
 const temp=fs.mkdtempSync(path.join(__dirname,'p31-baseline-'));
 let base;
 try { const file=path.join(temp,'index.html');fs.writeFileSync(file,html.replace(block,''));base=load(file); }
 finally {fs.rmSync(temp,{recursive:true});}
 const h=load(path.join(__dirname,'../index.html'));
 const initial=()=>JSON.stringify({result:h.window._almLastGosh(),plot:h.nodes.plot.innerHTML});
 assert.equal(initial(),JSON.stringify({result:base.window._almLastGosh(),plot:base.nodes.plot.innerHTML}));
 const before=initial();
 const handlers={};
 for(const id of ['alm-parity-p31','p31-draws','p31-seed','p31-run','p31-cancel','p31-status','p31-summary','p31-density','p31-range']) {
  h.nodes[id]={value:'',innerHTML:'',textContent:'',hidden:true,disabled:false,
   addEventListener(ev,fn){handlers[id+':'+ev]=fn;},
   getContext(){return {clearRect(){},fillRect(){}};}};
 }
 h.window.AlmGoshP30=require('../parity-p30.js');
 let timer;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../parity-p31.js'),'utf8'),{
  window:h.window,document:{getElementById:id=>h.nodes[id]},setTimeout,setInterval:fn=>{timer=fn;}
 });
 return {h,handlers,initial,before,timer};
}
test('UI default baseline: appended block has no effect on existing numbers or plot bytes',()=>{
 const {initial,before,h}=setup();assert.equal(initial(),before);assert.equal(h.nodes['p31-summary'].textContent,'');
});
test('UI explicit run, hostile labels, stale programmatic loads, error and existing plot isolation',async()=>{
 const {h,handlers,initial,before,timer}=setup();
 h.nodes.src.value='-.7,.2,<img src=x onerror=alert(1)>\n.1,.3,B';
 h.nodes['p31-draws'].value='3';h.nodes['p31-seed'].value='42';
 await handlers['p31-run:click']();
 assert.match(h.nodes['p31-status'].textContent,/exact; 3 fits/);
 assert.match(h.nodes['p31-summary'].textContent,/estimate:.*mean/);
 assert.equal(h.nodes['p31-summary'].innerHTML,'');assert.equal(initial(),before);
 assert.equal(h.nodes['p31-density'].hidden,false);
 h.nodes.src.value='1,.1,A\n2,0,B';timer();
 assert.equal(h.nodes['p31-summary'].textContent,'');assert.equal(h.nodes['p31-density'].hidden,true);
 await handlers['p31-run:click']();assert.match(h.nodes['p31-status'].textContent,/line 2|row 2/i);
 assert.equal(initial(),before);assert.equal(h.nodes['p31-run'].disabled,false);
});
test('UI cancel does not publish results after a yielded batch',async()=>{
 const {h,handlers}=setup();
 h.nodes['p31-draws'].value='3';h.nodes['p31-seed'].value='42';
 const pending=handlers['p31-run:click']();handlers['p31-cancel:click']();await pending;
 assert.match(h.nodes['p31-status'].textContent,/Cancelled/);
 assert.equal(h.nodes['p31-summary'].textContent,'');assert.equal(h.nodes['p31-density'].hidden,true);
});
