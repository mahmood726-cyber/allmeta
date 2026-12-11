const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const load=require('./input-harness.cjs');
function setup(){
 const page=path.join(__dirname,'../index.html'),html=fs.readFileSync(page,'utf8');
 const block=/<!-- P32 optional workspace begin -->[\s\S]*?<!-- P32 optional workspace end -->\r?\n/;
 assert.match(html,block);assert.match(html,/<section id="alm-parity-p32" aria-label=/);
 const temp=fs.mkdtempSync(path.join(__dirname,'p32-baseline-'));let base;
 try{const p=path.join(temp,'index.html');fs.writeFileSync(p,html.replace(block,''));base=load(p);}finally{fs.rmSync(temp,{recursive:true});}
 const h=load(page),snapshot=o=>JSON.stringify({result:o.window._almLastGosh(),nodes:Object.fromEntries(Object.entries(o.nodes).map(([k,v])=>[k,{text:v.textContent,html:v.innerHTML}]))});
 // The added empty mount is the only new node; compare every pre-existing node.
 delete h.nodes['alm-parity-p32'];
 const before=snapshot(h);assert.equal(before,snapshot(base));
 const handlers={};
 function node(){return {value:'',textContent:'',innerHTML:'',children:[],attrs:{},setAttribute(k,v){this.attrs[k]=v;},append(...v){this.children.push(...v);},replaceChildren(){this.children=[];},addEventListener(){}};}
 const extras={};for(const id of ['alm-parity-p32','p32-run','p32-adjust','p32-status','p32-plots']){extras[id]=node();extras[id].addEventListener=(e,f)=>handlers[id+':'+e]=f;}
 extras['p32-adjust'].value='1';let sourceKey='first',timer;
 h.window.AlmGoshSummary={inputsKey:()=>sourceKey,capture:()=>({n:3,sampled:false,rows:[{estimate:-1,I2:0},{estimate:0,I2:50},{estimate:2,I2:70}]})};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../parity-p32.js'),'utf8'),{window:h.window,document:{getElementById:id=>extras[id]||h.nodes[id],createElementNS:()=>node()},setInterval:f=>{timer=f;}});
 return {extras,handlers,h,before,snapshot,timer,change:()=>sourceKey='second'};
}
test('opt-in only; original output byte-identical before and after density draw; stale values cleared',()=>{
 const s=setup();assert.equal(s.snapshot(s.h),s.before);assert.equal(s.extras['p32-plots'].children.length,0);
 s.handlers['p32-run:click']();assert.equal(s.extras['p32-plots'].children.length,2);assert.equal(s.snapshot(s.h),s.before);
 s.change();s.timer();assert.equal(s.extras['p32-plots'].children.length,0);assert.match(s.extras['p32-status'].textContent,/changed/);
 s.extras['p32-adjust'].value='0';s.handlers['p32-run:click']();assert.match(s.extras['p32-status'].textContent,/Refused.*adjust/);
 assert.equal(s.extras['p32-plots'].children.length,0);
});
