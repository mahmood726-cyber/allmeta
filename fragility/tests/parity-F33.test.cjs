const {test}=require('node:test');
test('F33 PM against fragility::frag.ma and metafor::rma.uni',()=>require('./parity-helper.cjs').check('F33'));
