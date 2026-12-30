import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/ce-meta.js');
// Study-level inputs from Table 1 of Bang et al., Stat Med 2026 (doi:10.1002/sim.70352): dC, dE, N (and SEs for the five Dewa studies with both).
const mk=r=>r.map(x=>({dC:x[0],dE:x[1],N:x[2]}));
const tricco=mk([[-3362,.025,25],[-601,.033,38],[-213,.01,434],[-566,.02,387],[183,.0002,213],[44,.11,233],[371,-.009,337],[395,.009,424],[-13883,.24,240],[-835,.054,83],[195,.011,267],[2137,.609,126],[-7625,2.97,119],[-822,.12,402],[-9337,.63,305],[-25,.005,39]]);
const dewa=mk([[-234,.056,194],[-520,-.0027,240],[-184,.02,433],[3874,-.05,126],[-1141,-.052,177],[443,-.01,145],[1358,.15,158],[1254,-.01,186],[-503,.044,126]]);
const near=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,msg+': '+a+' vs '+b);
test('Tricco example reproduces the paper (Table 2): Ratio and Ratio-constant limits, ICER, quadrants',()=>{
  const r=m.ceMeta(tricco);
  near(r.cost.est,-1973,1,'cost');near(r.cost.lo,-4492,1,'cost lo');near(r.cost.hi,547,1,'cost hi');
  near(r.effectiveness.est,0.21,0.005,'eff');near(r.effectiveness.lo,-0.03,0.005,'eff lo');near(r.effectiveness.hi,0.45,0.005,'eff hi');
  near(r.costConstant.lo,-4689,1,'const lo');near(r.costConstant.hi,744,1,'const hi');near(r.effectivenessConstant.lo,-0.25,0.005,'effC lo');near(r.effectivenessConstant.hi,0.67,0.005,'effC hi');
  near(r.icer,-9332,1,'ICER');assert.deepEqual(r.quadrants,{NE:5,NW:1,SE:10,SW:0});
});
test('Dewa example reproduces the paper (Table 2)',()=>{
  const r=m.ceMeta(dewa);
  near(r.cost.est,272,1,'cost');near(r.cost.lo,-646,1,'lo');near(r.cost.hi,1189,1,'hi');near(r.effectiveness.est,0.016,0.0005,'eff');
  near(r.costConstant.lo,-1009,1,'cl');near(r.costConstant.hi,1552,1,'ch');near(r.effectivenessConstant.lo,-0.04,0.005,'el');near(r.effectivenessConstant.hi,0.07,0.005,'eh');
  near(r.icer,16548,1,'ICER');assert.deepEqual(r.quadrants,{NE:1,NW:3,SE:3,SW:2});
});
test('Scenario 2 on the five Dewa studies with both SEs reproduces Q and I2 (paper: effect 8.9 / 0.55, cost 33 / 0.88)',()=>{
  const s5=[[-520,-.0027,240,235,.03],[-184,.02,433,763,.018],[3874,-.05,126,750,.028],[443,-.01,145,539,.026],[1358,.15,158,1488,.072]].map(x=>({dC:x[0],dE:x[1],N:x[2],seC:x[3],seE:x[4]}));
  const r=m.ceMeta(s5,{scenario:2});near(r.effectiveness.Q,8.9,0.05,'Qe');near(r.effectiveness.I2,0.55,0.005,'I2e');near(r.cost.Q,33,0.5,'Qc');near(r.cost.I2,0.88,0.005,'I2c');
});
test('wedge arc is reproducible and in the right region; Tricco is almost all south-east',()=>{
  const a=m.ceMeta(tricco,{arc:true,B:500,seed:3}).arc,b=m.ceMeta(tricco,{arc:true,B:500,seed:3}).arc;assert.deepEqual(a,b);
  assert.ok(a.replicateQuadrants.SE/a.B>0.9);assert.ok(Number.isFinite(a.ccb)&&Number.isFinite(a.cb));  // paper: CCB -498, CB -27354 (bootstrap noise; seed not given)
});
test('t quantile and input checks',()=>{
  near(m._tQuantile(0.975,14),2.1448,1e-4,'t14');near(m._tQuantile(0.975,7),2.3646,1e-4,'t7');
  assert.throws(()=>m.ceMeta([{dC:1,dE:1,N:5}]),RangeError);
  assert.throws(()=>m.ceMeta(tricco,{scenario:2}),RangeError);
  assert.throws(()=>m.ceMeta([{dC:1,dE:NaN,N:5},{dC:1,dE:1,N:5},{dC:1,dE:1,N:5}]),RangeError);
});
