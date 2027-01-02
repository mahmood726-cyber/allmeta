import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const cp=require('../../../../shared/ma-conditional-power.js');
const seq=require('../../../../shared/sequential-ma.js');

// Hand-checkable case: 4 trials, known tau2, weights w=1/(v+tau2).
const yi=[-0.30,-0.55,-0.10,-0.40], vi=[0.04,0.05,0.03,0.06], tau2=0.02;

test('no new trial: power is 1 if the pooled result is already significant, else 0',()=>{
  const r=cp.conditionalPowerMA({yi,vi,tau2,theta:-0.3,newVi:[]});
  assert.equal(r.power, r.significantNow?1:0);
  assert.equal(r.nNew,0);
});
test('equals the closed form P(|Z_final| >= z) with Z_final=(S_old+S_new)/sqrt(W)',()=>{
  const w=vi.map(v=>1/(v+tau2)), Wo=w.reduce((a,b)=>a+b,0), So=w.reduce((a,x,i)=>a+x*yi[i],0);
  const newVi=[0.05,0.05,0.05], Wn=3/(0.05+tau2), W=Wo+Wn, theta=-0.25, zc=1.959963984540054;
  const Phi=seq._pnorm;
  const mean=(So+theta*Wn)/Math.sqrt(W), sd=Math.sqrt(Wn/W);
  const want=(1-Phi((zc-mean)/sd))+Phi((-zc-mean)/sd);
  const r=cp.conditionalPowerMA({yi,vi,tau2,theta,newVi});
  assert.ok(Math.abs(r.power-want)<1e-12,'got '+r.power+' want '+want);
});
test('heterogeneity lowers the power of a planned trial relative to ignoring it',()=>{
  const re=cp.conditionalPowerMA({yi,vi,tau2:0.15,theta:-0.3,newVi:[0.05,0.05]});
  const fe=cp.conditionalPowerMA({yi,vi,tau2:0,theta:-0.3,newVi:[0.05,0.05]});
  assert.ok(fe.power>re.power,'FE '+fe.power+' RE '+re.power);
});
const yiN=[-0.10,-0.20,0.05,-0.15], viN=[0.04,0.05,0.03,0.06]; // not significant now
test('a significant result is not safe: one new trial can pull it back (power < 1), so n=0 is a status, not a probability',()=>{
  const r1=cp.conditionalPowerMA({yi,vi,tau2,theta:-0.3,newVi:[0.05]});
  assert.ok(r1.significantNow && r1.power<1, 'power '+r1.power);
});
test('from a non-significant start, power rises with the number of identical new trials; trialsNeeded finds the smallest n',()=>{
  let prev=-1; for(let n=1;n<10;n++){const p=cp.conditionalPowerMA({yi:yiN,vi:viN,tau2,theta:-0.3,newVi:Array(n).fill(0.05)}).power; assert.ok(p>=prev-1e-12,'n='+n); prev=p;}
  const a={yi:yiN,vi:viN,tau2,theta:-0.3,newV:0.05,target:0.8};
  const t=cp.trialsNeeded(a);
  assert.ok(t.reached && t.n>=1 && cp.conditionalPowerMA({...a,newVi:Array(t.n).fill(0.05)}).power>=0.8);
  assert.ok(cp.conditionalPowerMA({...a,newVi:Array(t.n-1).fill(0.05)}).power<0.8);
});
test('with large heterogeneity the target may be unreachable and trialsNeeded says so rather than returning a number',()=>{
  const t=cp.trialsNeeded({yi:yiN,vi:viN,tau2:0.5,theta:-0.1,newV:0.05,target:0.99,maxTrials:50});
  assert.equal(t.reached,false);
});
test('refuses bad input instead of returning a number',()=>{
  assert.throws(()=>cp.conditionalPowerMA({yi:[],vi:[],tau2:0,theta:0,newVi:[0.1]}));
  assert.throws(()=>cp.conditionalPowerMA({yi,vi:[0.04,0.05,0,0.06],tau2,theta:0,newVi:[0.1]}));
  assert.throws(()=>cp.conditionalPowerMA({yi,vi,tau2:-1,theta:0,newVi:[0.1]}));
  assert.throws(()=>cp.conditionalPowerMA({yi,vi,tau2,theta:NaN,newVi:[0.1]}));
  assert.throws(()=>cp.conditionalPowerMA({yi,vi,tau2,theta:0,newVi:[0.1,-1]}));
});
