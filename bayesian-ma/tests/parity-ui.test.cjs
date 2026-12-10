const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../parity-b1.js');
function panel() {
  const nodes=new Map();
  function node(id) {
    if(!nodes.has(id)) {
      let html='',text='';
      nodes.set(id,{id,value:'',checked:false,attributes:{},events:{},
        get innerHTML(){return html;},set innerHTML(v){html=v;text='';},
        get textContent(){return text;},set textContent(v){text=v;html='';},
        setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,f){this.events[k]=f;}});
    }
    return nodes.get(id);
  }
  let section;
  const document={createElement:()=>node('section'),getElementById:node,body:{appendChild:s=>{section=s;}}};
  P.mount(document);
  const defaults={'f-data':'A, .2, .1\nB, -.3, .2\nC, .7, .4','px-tau':'0.2','px-mu0':'0','px-priorSD':'1','px-level':'.95','px-probability':'.5','px-sizes':''};
  for(const [key,value] of Object.entries(defaults)) node(key).value=value;
  return {node,section,run:()=>node('px-run').events.click()};
}
test('opt-in UI requires a click, is a landmark, renders all eight features and escapes labels',()=>{
  const h=panel();
  assert.equal(h.section.attributes['aria-label'],'Optional conditional tools');
  assert.equal(h.node('px-result').innerHTML,'');
  assert.ok(!h.section.innerHTML.includes('<details open'));
  h.node('px-flat').checked=true;
  h.node('px-exponentiate').checked=true;
  h.node('px-forest').checked=true;
  h.node('px-sizes').value='12.5,25,37.5';
  h.node('f-data').value='<img onerror=evil()>, .2, .1\nB, -.3, .2\nC, .7, .4';
  h.run();
  const output=h.node('px-result').innerHTML;
  for(const label of ['Conditional posterior mean','Conditional posterior SD','Conditional central interval','Conditional quantile','Conditional ratio median','Study-only','Pooled unit information SD','Individual unit information SDs']) assert.ok(output.includes(label),label);
  assert.ok(output.includes('&lt;img')); assert.ok(!output.includes('<img'));
  h.node('px-sizes').value='12.5,0,37.5'; h.run();
  assert.match(h.node('px-result').textContent,/Row 2 n = 0/);
  assert.equal(h.node('px-result').innerHTML,'','No partial results on invalid input');
});
test('ADVANTAGE: changed inputs invalidate the visible optional fit until explicit rerun',()=>{
  const oracle=require('./fixtures/parity-advantage.json');
  assert.equal(oracle.version,'3.5'); assert.equal(oracle.before,oracle.after);
  const h=panel(); h.run(); assert.match(h.node('px-result').innerHTML,/Conditional posterior mean/);
  h.node('f-data').value='different, 1, 1'; h.node('f-data').events.input?.();
  assert.equal(h.node('px-result').innerHTML,'');
  assert.match(h.node('px-result').textContent,/Inputs changed/);
  h.run(); assert.match(h.node('px-result').innerHTML,/Conditional posterior mean/);
  h.node('px-tau').value='.9'; h.section.events.input();
  assert.equal(h.node('px-result').innerHTML,'');
});
test('ADVANTAGE: refused data identify the study row and offending value',()=>{
  const F=require('./fixtures/parity-oracle.json');
  assert.equal(F.validation.negativeSE.accepted,false);
  assert.ok(!F.validation.negativeSE.message.includes('Row 2'));
  assert.throws(()=>P.parse('A, .2, .1\nB, .3, -.2'),/Row 2 \(B\): SE = -0.2/);
});
module.exports={panel};
