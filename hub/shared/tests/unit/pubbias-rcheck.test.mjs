import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const load=(f,ctx)=>vm.runInContext(fs.readFileSync(new URL('../../../../'+f,import.meta.url),'utf8'),ctx);
const ctx=vm.createContext({console}); ctx.window=ctx;
load('shared/page-rcheck.js',ctx); load('pubbias-tests/pubbias-rcheck.js',ctx);
const base={k:6,studies:[0,1,2,3,4,5].map(i=>({te:0.2+0.05*i,se:0.1+0.02*i})),egger_t:2.1,egger_p:0.09,egger_b0:2.45942,egger_se_b0:0.5,begg_tau:0.4,begg_p:0.2,tf_k0:2,tf_est:0.3,tf_se:0.04,thompson_z:1.1,thompson_p:0.3};

test('Egger intercept is read from the slope on sei (Egger z-on-precision intercept), not the effect at se = 0',()=>{
  const s=ctx.AlmPubbiasRCheck.buildScript(base);
  assert.match(s,/coef\(eg\$fit\)\[2\]/); assert.match(s,/coefficients\[2, "Std. Error"\]/); assert.ok(!/coef\(eg\$fit\)\[1\]/.test(s));
});
test('every compared quantity carries the page value at full precision, and the script ends with a verdict',()=>{
  const s=ctx.AlmPubbiasRCheck.buildScript(base);
  assert.ok(s.includes('2.45942')); assert.match(s,/verdict\(\)\n$/);
  for(const q of ['Egger t','Begg Kendall tau','trim-and-fill imputed k0','Thompson-Sharp z']) assert.ok(s.includes(q),q);
});
test('a refused Thompson-Sharp is not compared and the script says so; no NaN or undefined leaks',()=>{
  const s=ctx.AlmPubbiasRCheck.buildScript({...base,thompson_z:null,thompson_p:null});
  assert.match(s,/Thompson-Sharp was refused/); assert.ok(!/undefined|NaN/.test(s));
});
test('what is not compared is stated',()=>{
  assert.match(ctx.AlmPubbiasRCheck.buildScript(base),/Not compared: Peters and Harbord/);
});
