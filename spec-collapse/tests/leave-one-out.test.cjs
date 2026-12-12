const {test}=require('node:test'), assert=require('node:assert/strict');
const {csv,rows,cases,fit}=require('./parity-helper.cjs');
const P=require('../parity-b1.js');require('../parity-loo.js');
for(const name of cases) test('complete leave-one-out vs metafor::leave1out: '+name,()=>{
  const d=rows(name), copy=JSON.stringify(d), out=P.leaveOneOut(d), ref=csv(name+'-loo');
  assert.equal(out.length,d.length);
  out.forEach((p,i)=>{fit(p,ref[i]);assert.equal(p.omittedRow,d[i].row);assert.equal(p.label,d[i].label);assert.equal(p.k,d.length-1);});
  assert.equal(JSON.stringify(d),copy);
});
test('leave-one-out table includes every omitted row and escapes labels',()=>{
  const d=rows('pair');d[0].label='<b>bad</b>';
  const html=P.leaveOneOutHTML(d);assert.ok(html.includes('&lt;b&gt;bad&lt;/b&gt;'));assert.ok(!html.includes('<b>bad'));
  assert.equal((html.match(/<tr>/g)||[]).length,3);
  assert.throws(()=>P.leaveOneOut([d[0]]),/at least 2/);
});
