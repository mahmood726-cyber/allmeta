const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('GRADE model flag follows the analysed strategy, not stale current controls',()=>{
 const h=load(); const vm=require('node:vm'); let config;
 h.c.GradePush={attach:c=>config=c}; h.c.MaPooled={};
 const script=[...h.html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1]; vm.runInContext(script,h.c);
 h.el('f-tau-method').value='0'; h.api.render(); assert.equal(config.getPooled().model,'fixed');
 h.el('f-tau-method').value='PM'; assert.equal(config.getPooled().model,'fixed');
 h.api.render(); assert.equal(config.getPooled().model,'random');
});
