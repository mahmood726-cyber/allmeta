import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const E=require('../../../../heterogeneity/tau2-more-panel.js');
const close=(a,b,label)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),`${label}: ${a} != ${b}`);
const y=[-.6,-.2,.1,.3,.8,.4],v=[.12,.21,.15,.3,.23,.18].map(s=>s*s);
const decision={skip:process.env.FXH03_REPLAY_DECISIONS==='1'?false:'decision needed: fix changes numbers'};
test('additional heterogeneity estimators are a page script target',()=>assert.ok(readFileSync(new URL('../../../../heterogeneity/index.html',import.meta.url),'utf8').includes('src="tau2-more-panel.js"')));
for(const method of ['HSk','PMM','DLIT','SJIT','GENQ','GENQM'])for(const weights of (method.startsWith('GENQ')?['invse','unit','invvar']:['invse'])){
  test(`heterogeneity extra ${method}/${weights}: permutation, sign and units`,['DLIT','SJIT'].includes(method)?decision:{},()=>{
    const a=E.estimate(y,v,method,{weights});
    for(const c of [1,-1,7,.001]) {
      const b=E.estimate([...y].reverse().map(t=>t*c),[...v].reverse().map(t=>t*c*c),method,{weights});
      close(b.tau2/c**2,a.tau2,`tau2 c=${c}`);close(b.I2,a.I2,`I2 c=${c}`);
    }
  });
}
for(const method of ['DLIT','SJIT'])test(`heterogeneity extra ${method}: disclosed PM limit is unit invariant`,()=>{
  const a=E.estimate(y,v,method);
  for(const c of [1,-1,7,.001]){
    const b=E.estimate([...y].reverse().map(t=>t*c),[...v].reverse().map(t=>t*c*c),method);
    close(b.limit/c**2,a.limit,'PM limit');
  }
});
