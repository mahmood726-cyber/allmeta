const {test}=require('node:test');
test('F29 HE against fragility::frag.ma and metafor::rma.uni',()=>require('./parity-helper.cjs').check('F29'));
