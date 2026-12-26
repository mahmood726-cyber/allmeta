const {test}=require('node:test');const assert=require('node:assert/strict');const format=require('../src/ui/outputFormat');
test('currency labels follow project settings with the engine default',()=>{
 assert.equal(format.currencyCode({currency:'USD'}),'USD');assert.equal(format.currencyCode({currency:'GBP'}),'GBP');assert.equal(format.currencyCode({}),'OMR');
});

test('R display check retains negative values after a currency code',()=>{
 const {digitsOf}=require('../src/utils/rCheck');assert.equal(digitsOf('USD -1,234'),-1234);
});
