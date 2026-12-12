const {test}=require('node:test');
test('F27 custom null against fragility::frag.ma(OR,RR,RD)',()=>require('./parity-helper.cjs').check('F27'));
