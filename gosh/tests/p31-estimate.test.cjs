const {test}=require('node:test');
const {check}=require('./p31-helpers.cjs');
test('estimate: print.gosh.rma exact and sampled summaries',async()=>{ await check('estimate'); });
