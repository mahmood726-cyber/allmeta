const {test}=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const {load,root}=require('./worker-harness.cjs');
const D=require('../../shared/canonical-datasets.js');
// Counts from P47_REFROZEN_2026-11-13.md, V47-28; no claim to recheck the original figure.
const rows=[[30,50,31,49],[2,16,5,8],[54,85,67,92],[26,89,26,91],[15,63,12,28],[0,18,3,9],[34,98,40,99],[85,151,91,148],[33,139,50,138]];
function lin(){return rows.map(([a,n,c,m],i)=>{let b=n-a,d=m-c;if([a,b,c,d].includes(0)){a+=.5;b+=.5;c+=.5;d+=.5;}return `pack-row-${i+1}, ${Math.log(a*d/(b*c))}, ${Math.sqrt(1/a+1/b+1/c+1/d)}`;}).join('\n');}
function numbers(h){
 const cards=[...h.el('stats-wrap').innerHTML.matchAll(/<span class="k">(.*?)<\/span><span class="v">(.*?)<\/span>/g)].filter(m=>!m[1].includes('caveat')).map(m=>[m[1],m[2]]);
 const plot=[...h.el('svg-host').innerHTML.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(m=>m[1]);
 return {cards,plot};
}
test('default and BCG built-ins retain every numeric card and plot label; Lin retains pack results',()=>{
 const baseline=require('./fixtures/numeric-freeze.json').cases;
 for(const [name,data,tau] of [['default',null,'1'],['BCG',D.toForestPlotText(D.get('bcg')),'1'],['Lin',lin(),'100']]) {
  const now=load();
  if(data)now.el('f-data').value=data;now.el('f-tau0').value=tau;now.api.render();
  assert.deepEqual(numbers(now),{cards:baseline[name].cards,plot:baseline[name].plot},name);
  const a=baseline[name].page,b=now.c.__almRCheckInputs().page;
  for(const k of ['k','tau2','mu','lo','hi','pLess'])assert.equal(b[k],a[k],name+' '+k);
  assert.equal(b.pInside.toFixed(3),a.pInside.toFixed(3));
  console.log(name,JSON.stringify(b));
  if(name==='Lin') {assert.equal(b.tau2.toFixed(4),'0.1386'); assert.deepEqual([b.mu,b.lo,b.hi].map(x=>Math.exp(x).toFixed(3)),['0.653','0.456','0.936']);}
 }
});
module.exports={lin,numbers};
