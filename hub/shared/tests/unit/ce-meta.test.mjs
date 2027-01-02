import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/ce-meta.js');
// Bang et al., Stat Med 2026 (doi:10.1002/sim.70352) is CC BY-NC-ND and is not copied into the repository. Its Table 1 inputs are read from
// a JSON file whose path is in CE_TABLE1 (default /mnt/project-files/ce-meta-bang2026-table1.json); the paper-reproduction tests skip without it.
const path=process.env.CE_TABLE1||'/mnt/project-files/ce-meta-bang2026-table1.json';
const have=existsSync(path), T=have?JSON.parse(readFileSync(path,'utf8')):null, skip=have?false:'Table 1 file not found (set CE_TABLE1)';
const mk=r=>r.map(x=>({dC:x[0],dE:x[1],N:x[2]}));
const near=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,msg+': '+a+' vs '+b);
test('Tricco example reproduces the paper (Table 2): Ratio and Ratio-constant limits, ICER, quadrants',{skip},()=>{
  const r=m.ceMeta(mk(T.tricco));
  near(r.cost.est,-1973,1,'cost');near(r.cost.lo,-4492,1,'cost lo');near(r.cost.hi,547,1,'cost hi');
  near(r.effectiveness.est,0.21,0.005,'eff');near(r.effectiveness.lo,-0.03,0.005,'eff lo');near(r.effectiveness.hi,0.45,0.005,'eff hi');
  near(r.costConstant.lo,-4689,1,'const lo');near(r.costConstant.hi,744,1,'const hi');near(r.effectivenessConstant.lo,-0.25,0.005,'effC lo');near(r.effectivenessConstant.hi,0.67,0.005,'effC hi');
  near(r.icer,-9332,1,'ICER');assert.deepEqual(r.quadrants,{NE:5,NW:1,SE:10,SW:0});
});
test('Dewa example reproduces the paper (Table 2)',{skip},()=>{
  const r=m.ceMeta(mk(T.dewa));
  near(r.cost.est,272,1,'cost');near(r.cost.lo,-646,1,'lo');near(r.cost.hi,1189,1,'hi');near(r.effectiveness.est,0.016,0.0005,'eff');
  near(r.costConstant.lo,-1009,1,'cl');near(r.costConstant.hi,1552,1,'ch');near(r.effectivenessConstant.lo,-0.04,0.005,'el');near(r.effectivenessConstant.hi,0.07,0.005,'eh');
  near(r.icer,16548,1,'ICER');assert.deepEqual(r.quadrants,{NE:1,NW:3,SE:3,SW:2});
});
test('Scenario 2 on the five Dewa studies with both SEs reproduces Q and I2 (paper: effect 8.9 / 0.55, cost 33 / 0.88)',{skip},()=>{
  const s5=T.dewa5.map(x=>({dC:x[0],dE:x[1],N:x[2],seC:x[3],seE:x[4]}));
  const r=m.ceMeta(s5,{scenario:2});near(r.effectiveness.Q,8.9,0.05,'Qe');near(r.effectiveness.I2,0.55,0.005,'I2e');near(r.cost.Q,33,0.5,'Qc');near(r.cost.I2,0.88,0.005,'I2c');
});
// Always-on tests with made-up numbers
const toy=mk([[-100,0.05,50],[-250,0.04,80],[40,-0.01,60],[-10,0.02,120],[-300,0.08,45],[60,0.00,70]]);
test('Ratio pooled value equals the sample-size weighted mean; Ratio and Ratio-constant share the point estimate',()=>{
  const r=m.ceMeta(toy),sN=toy.reduce((s,x)=>s+x.N,0);
  near(r.cost.est,toy.reduce((s,x)=>s+x.N*x.dC,0)/sN,1e-9,'cost');near(r.cost.est,r.costConstant.est,1e-9,'same est');
  near(r.icer,r.cost.est/r.effectiveness.est,1e-9,'icer');assert.equal(r.cost.df,toy.length-2);assert.equal(r.costConstant.df,toy.length-1);
});
test('wedge arc is reproducible',()=>{
  const a=m.ceMeta(toy,{arc:true,B:300,seed:3}).arc,b=m.ceMeta(toy,{arc:true,B:300,seed:3}).arc;assert.deepEqual(a,b);assert.ok(Number.isFinite(a.ccb)&&Number.isFinite(a.cb));
});
test('inverse-variance pooling: equal SEs give the plain mean and tau2 0 when studies agree',()=>{
  const s=[1,2,3].map(i=>({dC:100,dE:0.5,N:10,seC:10,seE:0.1}));const r=m.ceMeta(s,{scenario:2});near(r.cost.est,100,1e-9,'est');assert.equal(r.cost.tau2,0);
});
test('t quantile and input checks',()=>{
  near(m._tQuantile(0.975,14),2.1448,1e-4,'t14');near(m._tQuantile(0.975,7),2.3646,1e-4,'t7');
  assert.throws(()=>m.ceMeta([{dC:1,dE:1,N:5}]),RangeError);
  assert.throws(()=>m.ceMeta(toy,{scenario:2}),RangeError);
  assert.throws(()=>m.ceMeta([{dC:1,dE:NaN,N:5},{dC:1,dE:1,N:5},{dC:1,dE:1,N:5}]),RangeError);
});
// Arc: made-up studies whose replicates fill all four quadrants, and studies that stay in NE and SE
const four=mk([[300,0.03,50],[-250,-0.04,80],[240,-0.05,60],[-210,0.04,120],[100,0.02,45],[-60,-0.01,70],[90,0.01,65]]);
const right=mk([[-900,0.05,50],[-700,0.09,80],[500,0.06,60],[-800,0.12,120],[-300,0.08,45],[60,0.03,70]]);
test('arc: the currency unit does not matter',()=>{
  for(const s of [four,right]){const a=m.icerArc(s,{B:400,seed:2});
    for(const k of [1e-5,1e-3,1e3]){const b=m.icerArc(s.map(x=>({...x,dC:x.dC*k})),{B:400,seed:2});near(b.ccb/k,a.ccb,1e-6*Math.abs(a.ccb),'ccb');near(b.cb/k,a.cb,1e-6*Math.abs(a.cb),'cb');assert.equal(b.ccbQuadrant,a.ccbQuadrant);assert.equal(b.cbQuadrant,a.cbQuadrant)}}
  assert.equal(m.icerArc(four,{B:400,seed:2}).quadrantsOccupied,4);
});
test('arc in NE and SE is the ordinary percentile interval: CB is the lower slope, CCB the higher',()=>{
  const a=m.icerArc(right,{B:1000,seed:2});assert.deepEqual([a.replicateQuadrants.NW,a.replicateQuadrants.SW],[0,0]);assert.ok(a.replicateQuadrants.NE>0);
  const pooled=m.ceMeta(right).icer;assert.ok(a.cb<pooled&&pooled<a.ccb);
});
test('scenario 2 needs no N, and its arc is around the inverse-variance ICER',()=>{
  const s=[[-100,0.1,10,0.01],[-110,0.11,12,0.01],[-95,0.09,9,0.01],[-105,0.1,11,0.012],[5000,0.9,1e6,1e3]].map(x=>({dC:x[0],dE:x[1],seC:x[2],seE:x[3]}));
  const r=m.ceMeta(s,{scenario:2,arc:true,B:300,seed:4});assert.ok(r.arc.cb<=r.icer&&r.icer<=r.arc.ccb);assert.ok(r.arc.ccb<-900&&r.arc.cb>-1300);
});
test('paper arcs: same quadrants and labels as Table 2; bounds near it (its seed is not given)',{skip},()=>{
  const t=m.icerArc(mk(T.tricco),{B:20000,seed:1});assert.deepEqual([t.ccbQuadrant,t.cbQuadrant],['SE','SE']);near(t.ccb,-498,500,'ccb');near(t.cb,-27354,1500,'cb');
  const d=m.icerArc(mk(T.dewa),{B:20000,seed:1});assert.equal(d.quadrantsOccupied,4);assert.deepEqual([d.ccbQuadrant,d.cbQuadrant],['SW','SE']);
});
