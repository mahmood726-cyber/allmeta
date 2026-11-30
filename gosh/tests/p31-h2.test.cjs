const {test}=require('node:test');
const {check}=require('./p31-helpers.cjs');
test('h2: print.gosh.rma exact and sampled summaries',async()=>{ await check('H2'); });
