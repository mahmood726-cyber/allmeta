// Contract tests use hand-constructed records, not benchmark simulations.
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { CONDITIONS, JS_ARMS, R_ARMS, BAR_ARMS, normalise, args } = require('./run-round2.cjs');
const { score, inBand, aggregate, compare, validateRecords, load, report } = require('./score-round2.cjs');
test('exact Cartesian grids, IDs, unchanged generator parameters', () => {
  const expected=[];
  for (const [grid,start,ks,ps,ths,ts] of [
    ['A',5001,[3,5,10,20],[.005,.02,.10],[0,Math.log(.5)],[0,.3,.7]],
    ['B',5201,[6,12,25],[.0075,.03],[Math.log(.6),Math.log(1.25)],[.1,.4]]]) {
    let id=start;
    for(const k of ks) for(const p0 of ps) for(const theta of ths) for(const tau of ts) for(const alloc of [4,.25])
      expected.push({id:id++,grid,k,p0,theta,tau,alloc,sdBase:.5,re:'normal'});
  }
  assert.deepEqual(CONDITIONS,expected);
  assert.equal(new Set(CONDITIONS.map(c=>c.id)).size,192);
  assert.equal(R_ARMS.length,6); assert.equal(BAR_ARMS.length,5);
  assert.ok(!BAR_ARMS.includes('rma_knha'));
});
test('metrics distinguish failures from coverage misses and compute median for even n', () => {
  const s=score([{ok:true,est:1,lo:-1,hi:1},{ok:true,est:3,lo:1,hi:5},{ok:false,reason:'failed'}],0);
  assert.equal(s.n,3); assert.equal(s.fail,1/3); assert.equal(s.coverage,.5);
  assert.equal(s.coverageOfAll,1/3); assert.equal(s.bias,2); assert.equal(s.rmse,Math.sqrt(5));
  assert.equal(s.width,3); assert.equal(s.mcse.bias,1);
  assert.equal(score([{ok:false,reason:'failed'}],0).coverage,null);
  assert.equal(score([],0).fail,null);
});
test('band includes both endpoints and exactly 1% failures; min excludes unreliable cells', () => {
  for(const coverage of [.93,.97]) assert.ok(inBand({n:100,coverage,fail:.01}));
  for(const [coverage,fail] of [[.92999,0],[.97001,0],[.95,.01001],[null,0]])
    assert.equal(inBand({n:100,coverage,fail}),false);
  const s=score(Array.from({length:100},(_,i)=>i===0?{ok:false,reason:'failed'}:{ok:true,est:0,lo:-1,hi:1}),0);
  assert.equal(s.fail,.01);
  const a=aggregate([{n:500,coverage:.5,fail:.02,width:1},{n:500,coverage:.94,fail:0,width:2}]);
  assert.equal(a.minCoverage,.94); assert.equal(a.below90,1);
  assert.equal(aggregate([{n:500,coverage:null,fail:1,width:null}]).minCoverage,null);
});
test('all three bar rules, strict lowest coverage, inclusive below90 comparison, both grid margins', () => {
  const r={inBand:40,minCoverage:.90,below90:2};
  const c={inBand:50,minCoverage:.91,below90:2};
  assert.equal(compare(c,r,10,true).pass,true);
  assert.equal(compare({...c,inBand:49},r,10,true).pass,false);
  assert.equal(compare({...c,inBand:44},r,4,true).pass,true);
  assert.equal(compare({...c,inBand:43},r,4,true).pass,false);
  assert.equal(compare({...c,minCoverage:.90},r,10,true).rule2,false);
  assert.equal(compare({...c,minCoverage:null},r,10,true).rule2,false);
  assert.equal(compare({...c,below90:3},r,10,true).rule3,false);
  assert.equal(compare(c,r,10,false).pass,null);
});
test('missing, duplicate, malformed fits fail closed; explicit failed fits are retained', () => {
  const c=[{id:5001}], good={id:5001,rep:1,arm:'mh_jk',ok:true,est:0,lo:-1,hi:1};
  assert.equal(validateRecords([good],c,[1],['mh_jk']).size,1);
  assert.throws(()=>validateRecords([],c,[1],['mh_jk']),/Missing/);
  assert.throws(()=>validateRecords([good,good],c,[1],['mh_jk']),/duplicate/);
  assert.throws(()=>validateRecords([{...good,lo:null}],c,[1],['mh_jk']),/Malformed/);
  assert.equal(normalise({est:null,lo:null,hi:null}).ok,false);
  assert.equal(normalise({est:0,lo:2,hi:1}).ok,false);
  assert.throws(()=>args(['--seedBase','20260101']),/Unknown/);
});
test('scorer integration on the tiny development smoke export, when explicitly supplied', {skip: !process.env.ROUND2_SMOKE_DIR}, () => {
  const bundle=load(process.env.ROUND2_SMOKE_DIR), o=report(bundle);
  assert.equal(o.seedBase,20260101); assert.equal(o.pass,null);
  assert.match(o.verdict,/SMOKE ONLY/);
  assert.equal(o.checks.length,2*3*5);
  for(const c of o.checks) assert.equal(c.pass,null);
  assert.deepEqual(new Set(o.summaries.map(s=>s.window)),new Set(['first','second','all']));
  for(const s of o.summaries) assert.equal(s.nMin,s.window==='all'?4:2);
  assert.equal(o.cells.length,4*3*(JS_ARMS.length+R_ARMS.length));
  const truncated = { ...bundle, r: { ...bundle.r, rReps: 300 }, map: new Map([...bundle.map].filter(([,f]) => !R_ARMS.includes(f.arm) || f.rep <= 300)) };
  const partial = report(truncated);
  assert.equal(partial.pass,null);
  for(const s of partial.summaries.filter(s => s.window === 'second' && R_ARMS.includes(s.arm))) {
    assert.equal(s.nMin,0); assert.equal(s.minCoverage,null); assert.equal(s.maxFail,null);
  }
  // Same exported counts: descriptive JS MH-RBG and native rma.mh on common successful fits.
  for(const c of bundle.m.conditions) for(const rep of bundle.m.reps) {
    const j=bundle.map.get(`${c.id}/${rep}/mh_rbg`),r=bundle.map.get(`${c.id}/${rep}/rma_mh`);
    if(j.ok && r.ok) for(const key of ['est','lo','hi']) assert.ok(Math.abs(j[key]-r[key])<1e-8,`${c.id}/${rep}/${key}`);
  }
});
