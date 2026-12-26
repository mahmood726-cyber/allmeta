const {test}=require('node:test');
const {check}=require('./p31-helpers.cjs');
test('tau: print.gosh.rma exact and sampled summaries',async()=>{ await check('tau2'); await check('tau'); });
