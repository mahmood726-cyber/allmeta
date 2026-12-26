const {test}=require('node:test'), assert=require('node:assert/strict');
const {page,clone}=require('./page-harness.cjs');
test('L06 main covariance refusal does not conceal separate fits or replacement sweep',()=>{
 const {w,d}=page(); w.AlmMvPage.load('a,1,1,2,1,2\nb,2,1,3,1,2','cov','A','B');
 assert.equal(w.AlmMvPlusUI.state().res.status,'refused');
 assert.match(d.getElementById('plus-status').textContent,/sweep can replace/);
 assert.doesNotMatch(d.getElementById('plus-interpretation').textContent,/No model was fitted/);
 const cells=d.getElementById('plus-cmp-body').children.flatMap(r=>r.children.map(c=>c.textContent));
 assert.equal(cells.filter(t=>t==='Univariate (REML, same studies)').length,2);
 d.getElementById('plus-from').value='0'; d.getElementById('plus-to').value='0';
 assert.equal(w.AlmMvPlusUI.runSweep()[0].status,'ok');
});
