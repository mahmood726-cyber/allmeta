const {test}=require('node:test');
const {check}=require('./parity-b3-helper.cjs');
test('F50 black-box R parity, normalized tolerance 1e-6',()=>check('F50'));
