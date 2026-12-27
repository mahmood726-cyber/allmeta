const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('shared import refuses mixed measures and injected rows without replacing data',()=>{
 const h=load(); const original=h.el('f-data').value;
 for(const rows of [[{label:'A',est:1,se:1,measure:'OR'},{label:'B',est:2,se:1,measure:'RR'}],[{label:'A\nInjected, 2, .2',est:1,se:1}]]) {
  h.c.MaStudies={read:()=>rows,lineLabel:x=>x}; h.api.onBusLoad(); assert.equal(h.el('f-data').value,original);
 }
 h.c.MaStudies={read:()=>[{label:'A',est:1,se:1,measure:'OR'},{label:'B',est:2,se:1,measure:'OR'}],lineLabel:x=>x}; h.api.onBusLoad(); assert.equal(h.c.__almRCheckInputs().page.k,2);
});
