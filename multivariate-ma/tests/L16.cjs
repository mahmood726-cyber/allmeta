const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L16 only completed current grids are exported, and edits invalidate a sweep',()=>{
 const {w,d}=page(); assert.match(w.AlmMvPlusUI.rScript(),/grid <- c\(\)/);
 d.getElementById('plus-from').value='0'; d.getElementById('plus-to').value='0';
 for(const id of ['plus-from','plus-to','plus-step']) {
  w.AlmMvPlusUI.runSweep(); assert.match(w.AlmMvPlusUI.rScript(),/grid <- c\(0\)/);
  d.getElementById(id).dispatch('input'); assert.equal(w.AlmMvPlusUI.state().sweep,null);
  assert.equal(w.AlmMvPlusUI.resultsJSON().sweep,null); assert.match(w.AlmMvPlusUI.rScript(),/grid <- c\(\)/);
  assert.equal(d.getElementById('plus-sweep-plot').innerHTML,'');
 }
});
