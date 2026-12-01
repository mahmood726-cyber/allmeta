const {test}=require('node:test');
test('F26 configurable alpha against fragility::frag.ma(alpha)',()=>require('./parity-helper.cjs').check('F26'));
