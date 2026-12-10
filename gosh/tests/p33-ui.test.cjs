const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const load=require('./input-harness.cjs');
function setup(){
 const page=path.join(__dirname,'../index.html'),html=fs.readFileSync(page,'utf8');
 // Contract: exactly one marked mount/script block; no other reference to P33.
 const block=/<!-- P33 optional workspace begin -->[\s\S]*?<!-- P33 optional workspace end -->\r?\n/g;
 assert.equal([...html.matchAll(block)].length,1);
 assert.match(html,/<section id="alm-parity-p33" aria-label=/);
 const stripped=html.replace(block,'');assert.doesNotMatch(stripped,/parity-p33/);
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'p33-baseline-'));let base;
 try{const p=path.join(temp,'index.html');fs.writeFileSync(p,stripped);base=load(p);}finally{fs.rmSync(temp,{recursive:true,force:true});}
 const h=load(page),snapshot=o=>JSON.stringify({result:o.window._almLastGosh(),nodes:Object.fromEntries(Object.entries(o.nodes).map(([k,v])=>[k,{text:v.textContent,html:v.innerHTML}]))});
 delete h.nodes['alm-parity-p33'];const before=snapshot(h);assert.equal(before,snapshot(base));
 const handlers={};
 function node(tag){return {tag,value:'',textContent:'',innerHTML:'',children:[],attrs:{},setAttribute(k,v){this.attrs[k]=v;},append(...v){this.children.push(...v);},replaceChildren(){this.children=[];},addEventListener(){}};}
 const extras={};for(const id of ['alm-parity-p33','p33-run','p33-study','p33-axis','p33-status','p33-plots','p33-data','p33-xborder','p33-yborder','p33-no-border','p33-width']){extras[id]=node();extras[id].addEventListener=(e,f)=>handlers[id+':'+e]=f;}
 extras['p33-xborder'].value='#123456';extras['p33-yborder'].value='#abcdef';extras['p33-width'].value='2';
 extras['p33-study'].value='1';extras['p33-axis'].value='I2';let sourceKey='first',timer;
 const c=require('./fixtures/p33-split.json').cases[0];
 const s={model:'FE',k:c.k,n:c.rows.length,sampled:false,rows:c.rows.map(r=>({members:[r.members].flat(),estimate:r.value,I2:0}))};
 h.window.AlmGoshSummary={inputsKey:()=>sourceKey,capture:()=>s};
 h.window.AlmGoshParityB2=require('../parity-b2.js');
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../parity-p33.js'),'utf8'),{window:h.window,document:{getElementById:id=>extras[id]||h.nodes[id],createElementNS:(_,tag)=>node(tag)},setInterval:f=>{timer=f;}});
 return {extras,handlers,h,before,snapshot,timer,s,change:()=>sourceKey='second'};
}
test('opt-in only: default and drawn states preserve all original output; stale output cleared',()=>{
 const s=setup();assert.equal(s.snapshot(s.h),s.before);assert.equal(s.extras['p33-plots'].children.length,0);
 s.handlers['p33-run:click']();assert.equal(s.extras['p33-plots'].children.length,2);assert.equal(s.snapshot(s.h),s.before);
 for(const svg of s.extras['p33-plots'].children){assert.equal(svg.attrs.role,'img');assert.equal(svg.children.filter(n=>n.tag==='polyline').length,2);assert.ok(svg.children.some(n=>n.tag==='rect'));}
 assert.match(s.extras['p33-status'].textContent,/included.*excluded/);
 assert.ok(JSON.parse(s.extras['p33-data'].textContent).estimate.groups[0].n>0);
 s.extras['p33-width'].value='0,3.5';s.extras['p33-no-border'].checked=true;s.handlers['p33-run:click']();
 const plots=s.extras['p33-plots'].children;
 assert.equal(plots[0].children.filter(n=>n.tag==='polyline').length,0);
 assert.equal(plots[1].children.filter(n=>n.tag==='polyline').length,2);
 assert.ok(plots[1].children.filter(n=>n.tag==='polyline').every(n=>n.attrs['stroke-width']==='3.5'));
 assert.ok(plots[0].children.filter(n=>n.tag==='rect').every(n=>n.attrs.stroke==='none'));
 s.change();s.timer();assert.equal(s.extras['p33-plots'].children.length,0);assert.equal(s.extras['p33-data'].textContent,'');
 s.extras['p33-study'].value='99';s.handlers['p33-run:click']();assert.match(s.extras['p33-status'].textContent,/Refused.*study.*99/);
 s.extras['p33-study'].value='1';s.extras['p33-axis'].value='tau';s.handlers['p33-run:click']();assert.match(s.extras['p33-status'].textContent,/requires the DL/);
 s.extras['p33-axis'].value='I2';s.s.rows[0].estimate='<img onerror=alert(1)>';
 s.handlers['p33-run:click']();assert.match(s.extras['p33-status'].textContent,/row 1.*<img/);assert.equal(s.extras['p33-status'].innerHTML,'');assert.equal(s.extras['p33-plots'].children.length,0);
});
