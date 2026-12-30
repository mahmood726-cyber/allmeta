import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/poisson-tte.js');
const near=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,msg+': '+a+' vs '+b);
// White et al., RSM 2026 (CC BY 4.0), Table 1 (hypothetical) / Table 2 / Table 3
const T1=[{d1:10,d0:40,b:Math.log(10/40),se:Math.sqrt(1/10+1/40)},{d1:60,d0:60,b:0,se:Math.sqrt(1/60+1/60)}];
test('Table 2: Poisson -0.357 (-0.662, -0.051); Normal -0.292 (-0.610, 0.026)',()=>{
  const p=m.poissonTTE(T1),n=m.normalCommon(T1);
  near(p.est,-0.357,0.001,'est');near(p.lo,-0.662,0.001,'lo');near(p.hi,-0.051,0.001,'hi');
  near(n.est,-0.292,0.001,'normal est');near(n.lo,-0.610,0.001,'normal lo');near(n.hi,0.026,0.001,'normal hi');
});
test('with equal exact data the pseudo-data reproduce the true Poisson fit (person-years 1000 each arm)',()=>{
  const a=m.poissonTTE([{d1:10,d0:40,p1:1000,p0:1000},{d1:60,d0:60,p1:1000,p0:1000}].map(s=>({...s,b:Math.log((s.d1/s.p1)/(s.d0/s.p0)),se:Math.sqrt(1/s.d1+1/s.d0)})));
  near(a.est,-0.357,0.001,'est');
});
// Table 5 (25 siloes of the German breast cancer data; CC BY): Table 6 two-stage rows
const T5=[[-0.064,0.544,5,11],[-0.225,0.657,4,6],[0.661,0.473,9,9],[-0.822,0.674,3,11],[0.714,0.614,5,6],[-0.154,0.562,5,9],[0.972,0.837,6,2],[0.270,0.603,4,9],[-0.870,0.617,4,9],[-0.816,0.839,2,5],[-1.364,0.791,2,10],[-0.620,1.061,1,9],[-0.387,0.622,4,8],[0.347,0.561,7,6],[-0.308,0.598,4,11],[-0.730,0.770,2,12],[-0.647,0.523,5,14],[-0.697,0.708,3,6],[-1.388,0.806,2,7],[0.053,1.065,1,8],[-0.527,0.653,3,11],[-1.083,0.820,2,6],[-0.485,0.838,2,6],[-0.704,0.678,4,8],[-0.165,0.608,5,6]].map(r=>({b:r[0],se:r[1],d1:r[2],d0:r[3]}));
test('Table 6: Normal -0.271 (SE 0.132), Poisson unweighted -0.319 (0.127), weighted -0.314 (0.129)',()=>{
  const n=m.normalCommon(T5),u=m.poissonTTE(T5),w=m.poissonTTE(T5,{weighted:true});
  near(n.est,-0.271,0.001,'N');near(n.se,0.132,0.0006,'N se');
  near(u.est,-0.319,0.001,'PU');near(u.se,0.127,0.0006,'PU se');
  near(w.est,-0.314,0.001,'PW');near(w.se,0.129,0.0006,'PW se');
});
test('H diagnostic is larger for the spread-out data than for identical estimates',()=>{
  assert.ok(m.hDiagnostic(T5)>0.3);
  assert.equal(m.hDiagnostic([{b:-.3,se:.2,d1:10,d0:10},{b:-.3,se:.3,d1:5,d0:5}]),0);
});
test('single-zero study uses person-time; double-zero is dropped; bad input throws',()=>{
  const r=m.poissonTTE([...T1,{d1:0,d0:3,p1:100,p0:100},{d1:0,d0:0,p1:50,p0:50}]);
  assert.equal(r.k,3);assert.ok(Number.isFinite(r.est)&&r.se>0);
  assert.throws(()=>m.poissonTTE([{d1:0,d0:3},{d1:2,d0:2,b:0,se:1}]),RangeError);
  assert.throws(()=>m.poissonTTE([{d1:1.5,d0:3,b:0,se:1},{d1:2,d0:2,b:0,se:1}]),RangeError);
  assert.throws(()=>m.poissonTTE([T1[0]]),RangeError);
});
test('scale check: same ratios with 10x events give the same estimate',()=>{
  const a=m.poissonTTE(T1).est,b=m.poissonTTE([{d1:100,d0:400,b:Math.log(.25),se:Math.sqrt(1/100+1/400)},{d1:600,d0:600,b:0,se:Math.sqrt(2/600)}]).est;
  near(a,b,1e-9,'est');
});
test('no events at all in one arm is refused; far offsets still reach the maximum',()=>{
  assert.throws(()=>m.poissonTTE([{d1:0,d0:4,p1:100,p0:100},{d1:0,d0:6,p1:90,p0:95}]),/no events/);
  // Two studies with the same log ratio 4 (or 60): the estimate must be that ratio, whatever the event counts
  for(const b of [4,-4,60])near(m.poissonTTE([{d1:50,d0:5000,b,se:.2},{d1:60,d0:4000,b,se:.2}]).est,b,1e-9,'est');
  assert.throws(()=>m.normalCommon([{b:1}]),RangeError);assert.equal(m.normalCommon([...T1,{d1:0,d0:3,p1:1,p0:1}]).k,2);
});
