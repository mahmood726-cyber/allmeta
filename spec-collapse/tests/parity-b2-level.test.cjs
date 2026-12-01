const {test}=require('node:test'),assert=require('node:assert/strict');
const {oracle,compare,text}=require('./parity-b2-helper.cjs'),P=require('../parity-b2.js');
test('F168 level matches R including fraction, alpha and endpoints; tolerance 1e-6',()=>{
  for(const [id,c] of Object.entries(oracle)) if(id.startsWith('level-')) {
    if(c.error) assert.throws(()=>P.analyze(text(oracle.variance),{level:c.level}),new RegExp(String(c.level)));
    else compare(P.analyze(text(c),{test:'knha',level:c.options.level}).fit,c.expected);
  }
  assert.throws(()=>P.analyze(text(oracle.variance),{level:NaN}),/level.*NaN/i);
});
