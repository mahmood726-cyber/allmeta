const {test}=require('node:test');
test('combined interval, exclusion, correction and fixed variance R parity',()=>require('./parity-b2-helper.cjs').check('B2-combinations'));
