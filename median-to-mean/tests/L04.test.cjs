const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./page-harness.cjs');
for(const scenario of ['C1','C2','C3']) for(const values of [
  {a:-1e308,q1:-1e308,m:0,q3:1e308,b:1e308},
  {a:1e308,q1:1e308,m:1e308,q3:1e308,b:1e308}
]) test(`${scenario} refuses non-finite estimates from ${values.a < 0?'range':'sum'} overflow`,()=>{
  const p=page();p.set({scenario,...values});
  assert.equal(p.ctx.__almLastM2M().refused,true);
  assert.equal(p.ctx.__almLastM2M().estimates.length,0);
  assert.equal(p.document.getElementById('results-body').children.length,0);
  assert.equal(p.document.getElementById('plot').children.length,0);
  assert.match(p.document.getElementById('warn-slot').innerHTML,/not finite in double precision.*No estimate is shown/);
});
