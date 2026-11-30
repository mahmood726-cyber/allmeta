const {test}=require('node:test');
test('F32 EB against fragility::frag.ma and metafor::rma.uni',()=>require('./parity-helper.cjs').check('F32'));
