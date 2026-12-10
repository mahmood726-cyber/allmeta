const {test}=require('node:test'); const assert=require('node:assert/strict'); const {load}=require('./worker-harness.cjs');
test('diffuse-prior plot samples the posterior peak and keeps analytic markers inside frame',()=>{
 const h=load(); const post={mu:.123,sd:.001,lo:.121,hi:.125};
 const s=h.api.buildSvg({threshold:'',rope:''},[],post,0,100);
 const paths=[...s.matchAll(/<polyline points="([^"]+)"/g)];
 const points=paths[1][1].split(' ').map(p=>p.split(',').map(Number));
 assert.ok(Math.min(...points.map(p=>p[1]))>=40);
 assert.ok(Math.min(...points.map(p=>p[1]))<60);
 assert.ok(points.filter(p=>p[1]<399).length>20);
 for(const m of s.matchAll(/y2="([^"]+)"[^>]*stroke="#2c5e8a"/g)) assert.ok(Number(m[1])>=40 && Number(m[1])<=400);
});
