'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const grid=require('./round4-grid.cjs'),{dataset}=require('./sim.cjs'),MH=require('./round4-mh.cjs'),{METHODS}=require('./methods.cjs');
const rows=[{e1:2,n1:100,e0:3,n0:180},{e1:12,n1:400,e0:4,n0:100},{e1:3,n1:220,e0:2,n0:80},{e1:20,n1:700,e0:11,n0:400}];
test('exact authorized grid and seed replay',()=>{
 assert.equal(grid.length,720);assert.deepEqual([...new Set(grid.map(c=>c.alloc))],[1,2,4,.25]);
 assert.deepEqual([...new Set(grid.map(c=>c.k))],[3,5,10,20,40]);
 assert.deepEqual([...new Set(grid.map(c=>c.p0))],[.005,.01,.03,.1]);
 assert.deepEqual([...new Set(grid.map(c=>c.tau))],[0,.3,.6]);
 assert.deepEqual([...new Set(grid.map(c=>c.theta))],[Math.log(.5),0,Math.log(1.5)]);
 grid.forEach((c,i)=>assert.equal(c.id,5001+i));
 assert.deepEqual(dataset(grid[0],1,20261226),dataset(grid[0],1,20261226));
 assert.notDeepEqual(dataset(grid[0],1,20261226),dataset(grid[0],2,20261226));
});
test('MH point estimate and binomial constrained margins',()=>{
 const p=MH.prepare(rows),m=METHODS.mh(rows);assert.ok(Math.abs(p.est-m.est)<1e-12);
 for(const r of rows){const x=MH.fitted(r,p.est);assert.ok(x.v>0&&Number.isFinite(x.d));}
 for(const f of Object.values(MH.intervals(rows)))assert.ok(f.lo<f.est&&f.hi>f.est);
});
test('arm exchange symmetry and row order invariance',()=>{
 const a=MH.intervals(rows),b=MH.intervals(rows.map(r=>({e1:r.e0,n1:r.n0,e0:r.e1,n0:r.n1}))),c=MH.intervals(rows.slice().reverse());
 for(const n in a)for(const [p,q] of [['est','est'],['lo','hi'],['hi','lo']]){
  assert.ok(Math.abs(a[n][p]+b[n][q])<1e-6,n);assert.ok(Math.abs(a[n][p]-c[n][p])<1e-6,n);
 }
});
test('separation uses the stated fallback and no events fail closed',()=>{
 const s=rows.map(r=>({...r,e1:0})),a=MH.intervals(s),r=MH.round3(s);
 for(const f of Object.values(a)){assert.equal(f.est,r.est);assert.equal(f.lo,r.lo);assert.ok(f.fallback);}
 assert.throws(()=>MH.intervals(rows.map(r=>({...r,e1:0,e0:0}))),/informative/);
});
test('profile likelihood contracts and Bartlett reference',()=>{
 const P=require('./round4-profile.cjs');
 assert.ok(Math.abs(P.bartlett(3)-3*(2-2*Math.log(2)))<1e-9);
 assert.ok(P.bartlett(40)>1&&P.bartlett(40)<1.05);
 for(const model of ['CM.EL','UM.FS']){
  const t=Date.now(),p=P.profiles(rows,model);console.log('profile smoke',model,Date.now()-t,p);
  assert.ok(p.plain.lo<p.plain.est&&p.plain.hi>p.plain.est);
  assert.ok(p.bartlett.lo<=p.plain.lo&&p.bartlett.hi>=p.plain.hi);
 }
 const f=P.beta(rows);assert.ok(f.lo<f.est&&f.hi>f.est);
});

test('accelerated density and profile match full likelihood',()=>{
 const P=require('./round4-profile.cjs'),gr=rows.map(r=>({events_T:r.e1,n_T:r.n1,events_C:r.e0,n_C:r.n0}));
 for(const theta of [-4,-1,0,1,4])for(const tau of [0,.3,1,3]){
  const params=[theta,tau===0?null:Math.log(tau*tau)];
  assert.ok(Math.abs(P.GL.objective('CM.EL',gr,params)-P.fullGL.objective('CM.EL',gr,params))<1e-9);
 }
 const a=P.profiles(rows,'CM.EL'),b=P.profiles(rows,'CM.EL',true);
 for(const n of ['plain','bartlett'])for(const k of ['est','lo','hi'])assert.ok(Math.abs(a[n][k]-b[n][k])<1e-6, n+' '+k);
});
