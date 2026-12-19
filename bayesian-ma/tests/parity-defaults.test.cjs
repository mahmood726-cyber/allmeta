const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const {load}=require('./worker-harness.cjs');
const D=require('../../shared/canonical-datasets.js');
test('default source and outputs remain byte-identical after removing only opt-in loader',()=>{
 const current=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const base=current.replace(/<!-- P47 opt-in start -->\r?\n[\s\S]*?<!-- P47 opt-in end -->\r?\n/,'');
 assert.notEqual(base,current);
 assert.equal(crypto.createHash('sha256').update(base.replace(/\r\n/g,'\n')).digest('hex'),'39bf899b315ab690f29ce68eeca07f4c482c03b9777c3a19133ce4d453d2c23a');
 for(const data of [null,D.toForestPlotText(D.get('bcg'))]) {
  const a=load(base),b=load(current);
  if(data) {a.el('f-data').value=data;b.el('f-data').value=data; a.api.render();b.api.render();}
  for(const id of ['stats-wrap','svg-host','warn-banner']) {
   assert.equal(b.el(id).innerHTML,a.el(id).innerHTML,id);
   assert.equal(b.el(id).textContent,a.el(id).textContent,id);
  }
  assert.equal(JSON.stringify(b.c.__almRCheckInputs()),JSON.stringify(a.c.__almRCheckInputs()));
 }
});
