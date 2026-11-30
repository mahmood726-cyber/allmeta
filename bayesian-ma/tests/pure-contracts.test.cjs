const {test}=require('node:test');const assert=require('node:assert/strict');const {load}=require('./worker-harness.cjs');
test('pure presentation/transfer helpers implement the page contracts',()=>{
 const h=load(),u=h.c.BayesUI,i=h.c.BayesInput;
 assert.equal(u.priorSlider('100').value,2);
 assert.equal(u.priorSlider('0').text,'invalid prior');
 assert.equal(u.gradeModel('0'),'fixed');assert.equal(u.gradeModel('manual'),'random');
 const guard=u.revisionGuard(),ticket=guard.invalidate(); assert.equal(guard.current(ticket),true);guard.invalidate();assert.equal(guard.current(ticket),false);
 assert.throws(()=>u.sharedInput([{label:'A\nB',est:1,se:.2}]),/line breaks/);
 assert.throws(()=>u.sharedInput([{label:'A',est:1,se:.2,measure:'OR'},{label:'B',est:2,se:.2,measure:'RR'}]),/Mixed/);
 assert.equal(i.targetError('','0'),'');assert.match(i.targetError('0','-1'),/ROPE/);
 assert.equal(i.intervalMass(1,1,h.api.normCDF),0);
 const build={sha:'test-build'},exported=u.analysisExport({},h.c.__almRCheckInputs(),build);
 assert.equal(exported.producedBy.sha,'test-build');
});
