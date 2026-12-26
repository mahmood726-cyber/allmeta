const test=require('node:test'),assert=require('node:assert/strict');
const {load}=require('./limitations-helper.cjs');
test('accepted UI policies are loaded and enforced by the actual page init',async()=>{
 const p=await load();
 for(const id of ['useKnappHartung','showPredictionInterval','runExactCI','covariateColumns','detectCovariatesButton','exportAll','exportArchive']) {
  const el=p.document.getElementById(id);assert.ok(el,id);assert.equal(el.disabled,true,id);assert.match(el.title,/Not available:/,id);
 }
 assert.equal(typeof p.ctx.nmaCsvRecord,'function');assert.equal(typeof p.ctx.NmaKeyboard.panelKey,'function');
 assert.ok(p.ctx.__p61.state.lastStats.length>0);
});
