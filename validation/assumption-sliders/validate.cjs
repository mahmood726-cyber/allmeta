const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),os=require('node:os');
const S=require('../../assumption-sliders/engine.js'),grid=require('./grid.cjs');
const fixture=require('./fixtures.json'),dir=__dirname;
const models={effects:S.model(S.parse(fixture.effects)),binary:S.model(S.parse(fixture.binary)),cluster:S.model(S.parse(fixture.cluster))};
models.binary.prepareFragility();
const hkData=S.parse(fixture.effects);hkData.studies=hkData.studies.map(s=>({...s,yi:s.yi+fixture.hkEffectOffset}));models.hk=S.model(hkData);
const which=id=>['correction','imorE','imorC','events'].includes(id)?models.binary:id==='rho'?models.cluster:id==='hk'?models.hk:models.effects;
const six=x=>Number(x).toPrecision(6);
function compare(actual,expected,id){
 const keys=arr=>arr.map(p=>p.kind+':'+six(p.value)).sort();assert.deepEqual(keys(actual.points),keys(expected.points),id+' tipping points to six significant digits');
}
(async()=>{
 const reference=JSON.parse(fs.readFileSync(path.join(dir,'r-grid.json'),'utf8'));
 const checks=[],nodeResults={};
 for(const id of ['method','hk','leave','influence','correction','rob','selection','prior','rho','imorE','imorC','events']){
  const m=which(id),d=m.controls.find(x=>x.id===id),evaluate=x=>m.evaluate(id,x);
  const q=fixture.thresholds[id]??fixture.threshold;
  const actual=await S.findTips(evaluate,d,q);
  assert.equal(actual.status,'complete',id);
  const expected=reference.results[id]||await grid(evaluate,d,q);
  if(reference.results[id])assert.equal(expected.threshold,q,'Regenerate r-grid.json after changing fixture thresholds: '+id);
  compare(actual,expected,id);
  if(reference.results[id]){
   for(const sample of expected.samples){const f=evaluate(sample.x);for(const field of ['mu','lo','hi'])assert.ok(Math.abs(f[field]-sample[field])<=1e-6*Math.max(1,Math.abs(sample[field])),id+' fit '+field);}
  }else nodeResults[id]={threshold:q,...expected};
  checks.push({id,threshold:q,source:reference.results[id]?'R / metafor brute-force grid':'Node same-engine fine grid',sixSignificantDigits:true,tippingPoints:actual.points,gridPoints:expected.samples.length});
  console.log(id+': PASS ('+actual.points.length+' transitions)');
 }
 fs.writeFileSync(path.join(dir,'node-grid.json'),JSON.stringify({source:process.version,fixture:'fixtures.json',grid:'1025 global points, five successive 101-point bracket scans; discrete choices enumerated',results:nodeResults},null,2)+'\n');
 const timing=[];
 for(const k of [2,50]){
  const csv='study,yi,sei,rob\n'+Array.from({length:k},(_,i)=>`Artificial ${i},${i%3===0?.5:i%3===1?-.1:.2},${.1+(i%5)*.03},${i%3===0?'high':'low'}`).join('\n');
  const m=S.model(S.parse(csv));
  for(const d of m.controls.filter(d=>!d.disabled)){
   const times=[];for(let i=0;i<35;i++){const x=d.values?i%d.values.length:d.min+(d.max-d.min)*(i%11)/10,t=performance.now();m.evaluate(d.id,x);if(i>=5)times.push(performance.now()-t);}
   times.sort((a,b)=>a-b);timing.push({id:d.id,k,repetitions:times.length,medianMs:times[Math.floor(times.length/2)],p95Ms:times[Math.floor(.95*times.length)],maxMs:times.at(-1)});
  }
 }
 // Binary and clustered update paths at 50 rows; path preparation is timed separately.
 const bin='study,events1,n1,events0,n0,me,mc\n'+Array.from({length:50},(_,i)=>`Artificial ${i},${i===0?0:8+i%3},50,${9+i%3},50,10,5`).join('\n');
 const bm=S.model(S.parse(bin)),prep=performance.now();bm.prepareFragility();const fragilityPreparationMs=performance.now()-prep;
 const cluster='study,yi,sei,cluster\n'+Array.from({length:50},(_,i)=>`Artificial ${i},${.1+Math.sin(i)*.2},.2,c${Math.floor(i/2)}`).join('\n');
 const cm=S.model(S.parse(cluster));
 for(const [m,id] of [[bm,'correction'],[bm,'imorE'],[bm,'imorC'],[bm,'events'],[cm,'rho']]){
  const d=m.controls.find(d=>d.id===id),times=[];
  for(let i=0;i<35;i++){const x=d.values?i%d.values.length:d.min+(d.max-d.min)*(i%11)/10,t=performance.now();m.evaluate(id,x);if(i>=5)times.push(performance.now()-t);}
  times.sort((a,b)=>a-b);timing.push({id,k:50,repetitions:30,medianMs:times[15],p95Ms:times[28],maxMs:times.at(-1)});
 }
 const summary={source:process.version,platform:process.platform,cpu:os.cpus()[0].model,checks,timing,fragilityPreparationMs,allSliderUpdatesUnder100ms:timing.every(t=>t.maxMs<100)};
 fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify(summary,null,2)+'\n');
 assert.ok(summary.allSliderUpdatesUnder100ms,'Every measured warmed slider fit <100ms');
 console.log('PASS '+checks.length+' grid comparisons; '+timing.length+' latency series; max '+Math.max(...timing.map(x=>x.maxMs)).toFixed(2)+' ms');
})().catch(e=>{console.error(e);process.exitCode=1;});
