const {test}=require('node:test');
test('F28 FE against fragility::frag.ma and metafor::rma.uni',()=>require('./parity-helper.cjs').check('F28'));
