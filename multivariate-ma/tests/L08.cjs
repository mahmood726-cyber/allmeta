const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L08 blanks are refused in assumed correlation and each grid control',()=>{
 const {w,d}=page();
 w.AlmMvPage.load('a,1,2,3,4\nb,2,2,4,4','rhoW','A','B');
 d.getElementById('f-rhow').value=' '; w.AlmMvPage.run();
 assert.equal(w.AlmMvPlusUI.state().res.status,'refused'); assert.equal(w._almLastMultivariate(),null);
 for(const id of ['plus-from','plus-to','plus-step']) {
  const e=d.getElementById(id), old=e.value; e.value='';
  assert.equal(w.AlmMvPlusUI.runSweep(),null,id); assert.match(d.getElementById('plus-status').textContent,/must be numbers/); e.value=old;
 }
});
