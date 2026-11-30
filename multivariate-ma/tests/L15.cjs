const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L15 immediate actions flush pending data edits without rerunning a settled fit',()=>{
 for(const action of ['json','r','copy','sweep','svg']) {
  const {w,d,navigator}=page();
  d.getElementById('f-data').value='New A,1,2,3,4,0\nNew B,2,2,4,4,0'; d.getElementById('f-data').dispatch('input');
  if(action==='json') assert.equal(w.AlmMvPlusUI.resultsJSON().input.rows[0].label,'New A');
  if(action==='r') assert.match(w.AlmMvPlusUI.rScript(),/New A/);
  if(action==='copy') { let text; navigator.clipboard={writeText:t=>{text=t;return Promise.resolve();}}; d.getElementById('plus-copy-results').click(); assert.match(text,/k = 2 studies/); }
  if(action==='sweep') { d.getElementById('plus-from').value='0';d.getElementById('plus-to').value='0';assert.equal(w.AlmMvPlusUI.runSweep()[0].fit.k,2); }
  if(action==='svg') { let calls=0; w.AlmMvPage.download=()=>calls++; d.getElementById('plus-dl-sweep-svg').click(); assert.equal(calls,0); }
  assert.equal(w.AlmMvPage.current().parsed.rows[0].label,'New A');
 }
 const {w}=page(); w.AlmMvPlusUI.runSweep(); const sw=w.AlmMvPlusUI.state().sweep;
 w.AlmMvPlusUI.resultsJSON(); assert.equal(w.AlmMvPlusUI.state().sweep,sw);
});
