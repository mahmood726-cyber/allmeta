const {test}=require('node:test'),assert=require('node:assert/strict');
const {oracle,compare,text}=require('./parity-b2-helper.cjs'),P=require('../parity-b2.js');
test('F170 numeric row subset matches R; tolerance 1e-6',()=>{
  for(const [id,c] of Object.entries(oracle)) if(id.startsWith('subset')) {
    if(c.error) assert.throws(()=>P.analyze(text(oracle.variance),{subset:[c.subset].flat().join(',')}),/subset.*row|row.*subset/i);
    else compare(P.analyze(text(c),{subset:c.options.subset.join(',')}).fit,c.expected);
  }
  const out=P.analyze('# comment\n.1,.2,A\n.2,0,excluded\n.3,.2,B',{subset:'2,4'});
  assert.deepEqual(out.rows.map(s=>s.row),[2,4]);
  assert.throws(()=>P.analyze(text(oracle.variance),{subset:'bad'}),/subset.*bad/i);
});
