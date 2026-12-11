const {test}=require('node:test');
test('F30 HS against fragility::frag.ma and metafor::rma.uni',()=>require('./parity-helper.cjs').check('F30'));
