import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
require('../../../../shared/km-guyot-v1.js'); require('../../../../shared/km-total-events-calibrate.js');
const G=globalThis.AlmKmGuyot, K=globalThis.AlmKmCalibrate;
function rng(seed){let a=seed>>>0;return()=>{a|=0;a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
const T=36;
function trial(seed,n,dropout){ // Weibull(1) events (median 30 mo), administrative censoring at T, optional uniform dropout; returns individual data + digitised KM at monthly steps
  const r=rng(seed), ipd=[]; for(let i=0;i<n;i++){const e=-30/Math.LN2*Math.log(1-r()),c=Math.min(T,dropout&&r()<0.4?r()*T:Infinity); ipd.push(e<=c?{time:e,event:1}:{time:c,event:0});}
  const ev=[...new Set(ipd.filter(x=>x.event).map(x=>x.time))].sort((a,b)=>a-b); let s=1,atRisk=n,idx=0; const sorted=ipd.slice().sort((a,b)=>a.time-b.time), curve=[{t:0,s:1}];
  for(const t of ev){while(idx<sorted.length&&sorted[idx].time<t){idx++;atRisk--;} const d=ipd.filter(x=>x.time===t&&x.event).length; s*=(atRisk-d)/atRisk; curve.push({t,s});}
  const at=(t)=>{let v=1;for(const p of curve){if(p.t<=t)v=p.s;else break;}return v;}, pts=[{t:0,s:1}]; for(let t=1;t<=T;t++) pts.push({t,s:+at(t).toFixed(4)});
  return {ipd,pts,N:n,E:ipd.filter(x=>x.event).length};
}
const evs=(ipd)=>ipd.filter(x=>x.event===1).length;

test('with only N and the reported total, plain Guyot misses the total by more than 5%; calibration reproduces it exactly',()=>{
  const d=trial(11,500,false);
  const plain=G.reconstruct(d.pts,[{t:0,n:d.N}],d.E,1), cal=K.reconstructCalibrated(d.pts,[{t:0,n:d.N}],d.E,1);
  assert.ok(Math.abs(evs(plain.ipd)-d.E)/d.E>0.05,'plain '+evs(plain.ipd)+' vs '+d.E);   // fails without the calibration: this is the fault being fixed
  assert.equal(evs(cal.ipd),d.E); assert.equal(cal.calibrated,true); assert.ok(cal.note.includes(String(d.E)));
});
test('the calibrated result is exactly getIPD with tot.events = N - censored, so R IPDfromKM reproduces it row by row',()=>{
  const d=trial(12,400,true), cal=K.reconstructCalibrated(d.pts,[{t:0,n:d.N}],d.E,1);
  const same=G.reconstruct(d.pts,[{t:0,n:d.N}],d.N-cal.censoredAssumed,1);
  assert.deepEqual(cal.ipd,same.ipd);
});
test('calibration reaches the reported total in at least 95% of 40 seeded trials, with and without dropout, and never changes the number of patients',()=>{
  let hit=0; for(let s=0;s<40;s++){const d=trial(100+s,150+(s%3)*150,s%2===1), c=K.reconstructCalibrated(d.pts,[{t:0,n:d.N}],d.E,1); if(evs(c.ipd)===d.E) hit++; assert.ok(c.ipd.length<=d.N);}
  assert.ok(hit>=38,'matched '+hit+'/40');
});
test('not applicable (an at-risk table with several rows, or no total) returns exactly the plain Guyot result',()=>{
  const d=trial(13,300,true), risk=[0,12,24,36].map(t=>({t,n:d.ipd.filter(x=>x.time>=t).length}));
  assert.deepEqual(K.reconstructCalibrated(d.pts,risk,d.E,1).ipd,G.reconstruct(d.pts,risk,d.E,1).ipd);
  assert.deepEqual(K.reconstructCalibrated(d.pts,[{t:0,n:d.N}],NaN,1).ipd,G.reconstruct(d.pts,[{t:0,n:d.N}],NaN,1).ipd);
  assert.equal(K.reconstructCalibrated(d.pts,risk,d.E,1).calibrated,false);
});
test('a reported total the curve cannot reach is not faked: the nearest result is returned with a message and calibrated=false',()=>{
  const d=trial(14,300,false), r=K.reconstructCalibrated(d.pts,[{t:0,n:d.N}],d.N,1); // everyone had the event: impossible for a curve that ends above zero
  assert.equal(r.calibrated,false); assert.ok(r.note.length>0); assert.ok(evs(r.ipd)<d.N);
});
