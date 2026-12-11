const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('completed and pending R verdicts are invalidated by render',async()=>{
 const h=load(); h.rcheck(); h.c.AlmWebR={runR:async()=>({ok:true,stdout:'MATCH 7/7',versions:{}})};
 const btn=h.el('btn-r-webr'); await btn.listeners.click.call(btn); assert.equal(h.c.__almRCheckLast.verdict,'MATCH 7/7');
 h.api.render(); assert.equal(h.c.__almRCheckLast,null); assert.equal(h.el('r-check-out').hidden,true); assert.doesNotMatch(h.el('r-check-status').textContent,/MATCH/);
 let resolve; h.c.AlmWebR.runR=()=>new Promise(r=>resolve=r); const pending=btn.listeners.click.call(btn);
 h.api.render(); resolve({ok:true,stdout:'MATCH 7/7'}); await pending; assert.equal(h.c.__almRCheckLast,null); assert.doesNotMatch(h.el('r-check-status').textContent,/MATCH/);
});
