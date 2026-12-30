import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {harness} from '../../../../nma-inconsistency/tests/numerics-harness.mjs';
const ref=JSON.parse(readFileSync(new URL('./nma-dominant-dl.json',import.meta.url)));
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6*Math.max(1,Math.abs(b)),`${a} != ${b}`);
for(const scale of [1,1e-8,1e8]) test(`generalized DL dominant study, scale ${scale}`,()=>{
 const {c}=harness(); const rows=c.parse(ref.y.map((y,i)=>`B,A,${y*scale},${ref.se[i]*scale},s${i}`).join('\n'));
 const t=c.estimateTau2(rows,'DL'),r=c.fitNMA(rows,'A',t);
 near(t/scale/scale,ref.tau2);near(r.beta[0]/scale,ref.mu);near(Math.sqrt(r.cov[0][0])/scale,ref.se_mu);
});
