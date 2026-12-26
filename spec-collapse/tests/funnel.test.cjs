const {test}=require('node:test'), assert=require('node:assert/strict');
const {csv,rows,cases,near}=require('./parity-helper.cjs');
const P=require('../parity-b1.js');require('../parity-funnel.js');
for(const name of cases) test('funnel vs metafor::funnel: '+name,()=>{
  const out=P.funnel(rows(name)), ref=csv(name+'-plots');
  near(out.center,csv(name+'-fit')[0].mu);
  out.points.forEach((p,i)=>{
    near(p.effect,ref[i].funnelX);near(p.se,ref[i].funnelY);
    near(p.x,P.xScale(ref[i].funnelX,out.domain));near(p.y,30+260*ref[i].funnelY/out.maxSE);
  });
  // Pseudo-CI funnel is centered on the pooled effect, not the null.
  out.bounds.forEach(p=>{near(p.lo,out.center-1.959963984540054*p.se);near(p.hi,out.center+1.959963984540054*p.se);});
  const svg=P.funnelSVG(out);
  out.points.forEach(p=>assert.ok(svg.includes(`cx="${p.x}" cy="${p.y}"`)));
  assert.match(svg,/Standard error/);
});
test('funnel labels cannot inject markup',()=>{
  const d=rows('pair');d[0].label='<img onerror="bad">';
  const svg=P.funnelSVG(P.funnel(d));assert.ok(!svg.includes('<img'));assert.ok(svg.includes('&lt;img'));
});
