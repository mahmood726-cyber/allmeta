const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b2.js');
function panel(){
 const nodes=new Map();
 function node(id){if(!nodes.has(id)){let html='',text='';nodes.set(id,{id,value:'',checked:false,events:{},attributes:{},
 get innerHTML(){return html;},set innerHTML(v){html=v;text='';},get textContent(){return text;},set textContent(v){text=v;html='';},
 setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}});}return nodes.get(id);}
 const events={},d={createElement:()=>node('section'),getElementById:node,addEventListener:(k,f)=>events[k]=f,body:{appendChild(){}}};
 P.mount(d);
 for(const [id,v] of Object.entries({'f-data':'A,.2,.1\nB,-.3,.2\nC,.7,.4','b2-feature':'sensitivity','b2-grid':'0,.2,1','b2-mu':'0','b2-sd':'1','b2-tau':'.2','b2-method':'DL'}))node(id).value=v;
 return {node,events,run:()=>node('b2-run').events.click()};
}
test('all nine features require explicit run, isolated landmark and escaped errors',()=>{
 const h=panel();assert.ok(h.node('section').attributes['aria-label']);assert.doesNotMatch(h.node('section').innerHTML,/<details open/);
 assert.equal(h.node('b2-result').innerHTML,'');assert.equal(P.features.length,9);
 for(const f of P.features){h.node('b2-feature').value=f.id;h.run();assert.match(h.node('b2-result').innerHTML,/<table>/,f.id);}
 h.node('b2-feature').value='sensitivity';h.node('b2-grid').value='<img onerror=evil()>';h.run();
 assert.equal(h.node('b2-result').innerHTML,'');assert.match(h.node('b2-result').textContent,/Tau grid value 1/);
});
test('ADVANTAGE: invalidate stale results when settings, studies, or example buttons change',()=>{
 const oracle=require('./fixtures/parity-b2-oracle.json');assert.deepEqual(oracle.staleFit.before,oracle.staleFit.after);
 const h=panel();
 for(const invalidate of [()=>h.node('section').events.input(),()=>h.node('section').events.change(),()=>h.node('f-data').events.input(),()=>h.events.click({target:{id:'btn-example'}})]){
  h.run();assert.match(h.node('b2-result').innerHTML,/<svg/);invalidate();assert.equal(h.node('b2-result').innerHTML,'');assert.match(h.node('b2-result').textContent,/Inputs changed/);
 }
});
test('row/value validation and signed SE in frequentist comparisons',()=>{
 assert.throws(()=>P.rows('A,.2,.1\nB,no,.2'),/Row 2 estimate = no/);
 assert.throws(()=>P.DL([{est:1,se:0},{est:2,se:1}]),/Row 1 SE = 0/);
 assert.throws(()=>P.curve([{est:1,se:-.1}], [0],{flat:true}),/Row 1.*SE = -0.1/);
 assert.deepEqual(P.curve([{est:1,se:1}], [-1],{flat:true}).map(p=>[p.mean,p.sd]),P.curve([{est:1,se:1}], [1],{flat:true}).map(p=>[p.mean,p.sd]));
 assert.throws(()=>P.I2([{est:1,se:1}],1),/two study/);
 const r=[{est:.2,se:-.1},{est:-.3,se:.2}];assert.equal(P.DL(r),P.DL(r.map(x=>({...x,se:Math.abs(x.se)}))));
});
test('single-study frequentist fits agree with R',()=>{const F=require('./fixtures/parity-b2-oracle.json');for(const m of ['DL','HE','HS','HSk','SJ','EB']){assert.equal(P[m]([{est:1,se:.2}]),F.single[m].tau2);const p=P.pooled([{est:1,se:.2}],m);assert.equal(p.mean,F.single[m].mean);assert.equal(p.se,F.single[m].se);}});
test('signed conditional tau and negative I2 follow bayesmeta oracle semantics',()=>{
 const F=require('./fixtures/parity-b2-oracle.json'),r=[{est:.2,se:.1},{est:.3,se:.2}],p=P.curve(r,[-.2],{flat:true})[0];
 for(const [i,k] of ['mean','sd'].entries())assert.ok(Math.abs(p[k]-F.negativeTau.moment[0][i])/Math.max(1,Math.abs(F.negativeTau.moment[0][i]))<=1e-6);
 assert.equal(F.negativeTau.I2,'NA');assert.ok(Number.isNaN(P.I2(r,-.2)));
});
