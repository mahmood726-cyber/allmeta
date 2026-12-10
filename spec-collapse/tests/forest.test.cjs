const {test}=require('node:test'), assert=require('node:assert/strict');
const {csv,rows,cases,near,fit}=require('./parity-helper.cjs');
const P=require('../parity-b1.js');
for(const name of cases) test('forest vs metafor::forest: '+name,()=>{
  const data=rows(name), out=P.forest(data), ref=csv(name+'-plots');
  fit(out.fit,csv(name+'-fit')[0]);
  out.points.forEach((p,i)=>{
    near(p.effect,ref[i].y);near(p.lo,ref[i].lo);near(p.hi,ref[i].hi);
    near(p.x,P.xScale(ref[i].y,out.domain));near(p.xLo,P.xScale(ref[i].lo,out.domain));near(p.xHi,P.xScale(ref[i].hi,out.domain));
    assert.equal(p.y,40+i*28);
  });
  const svg=P.forestSVG(out);
  for(const p of out.points) assert.ok(svg.includes(`cx="${p.x}" cy="${p.y}"`));
  assert.ok(svg.includes(`data-effect="${out.fit.mu}"`));
});
test('forest escapes labels and names refused values; R accepts negative SE',()=>{
  const d=rows('pair');d[0].label='<script>"&';
  assert.ok(P.forestSVG(P.forest(d)).includes('&lt;script&gt;&quot;&amp;'));
  assert.ok(!P.forestSVG(P.forest(d)).includes('<script>'));
  d[0].se=-d[0].se;fit(P.forest(d).fit,csv('pair-fit')[0]);
  d[0].se=0;assert.throws(()=>P.forest(d),/row 1.*0/i);
});
