const {test}=require('node:test');
test('F31 SJ against fragility::frag.ma and metafor::rma.uni',()=>require('./parity-helper.cjs').check('F31'));
