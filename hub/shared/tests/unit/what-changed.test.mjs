import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {CASES} from '../../../../validation/what-changed/cases.mjs';
const require=createRequire(import.meta.url);
const W=require('../../../../shared/what-changed.js'), X=require('../../../../analyse-my-data/examples.js');
const REF=JSON.parse(fs.readFileSync(new URL('../../../../validation/what-changed/metafor-shares.json',import.meta.url))).shares;
const KEYS=['mu','lo','hi','tau2'], bcg=X['binary-bcg'].text;

test('shares equal metafor averaged over every order of the changes (17 changes, 5 cases, 4 quantities)',()=>{
  let n=0;
  for(const c of CASES){const r=W.compare(c.old,c.now,{measure:c.measure,analyse:{knhaFloor:false}}); /* the stored shares use metafor's plain test = "knha" */ assert.equal(r.exact,true); assert.equal(r.changes.length,Object.keys(REF[c.name]).length,c.name);
    for(const ch of r.changes) for(const k of KEYS){const want=REF[c.name][ch.study][k]; assert.ok(Math.abs(ch.share[k]-want)<=1e-6*Math.max(1,Math.abs(want)),`${c.name} ${ch.study} ${k}: ${ch.share[k]} vs ${want}`); n++;}}
  assert.equal(n,68);
});
test('shares add up to the whole move; one-at-a-time differences do not',()=>{
  const r=W.compare(CASES[1].old,CASES[1].now,{measure:'RR'}), sum=f=>r.changes.reduce((a,c)=>a+f(c),0);
  for(const k of KEYS) assert.ok(Math.abs(sum(c=>c.share[k])-(r.after[k]-r.before[k]))<1e-10,k);
  assert.ok(Math.abs(sum(c=>c.alone.mu)-(r.after.mu-r.before.mu))>0.01);
});
test('added, removed and corrected studies are told apart, and a correction names the number that changed',()=>{
  const r=W.compare(CASES[0].old,CASES[0].now,{measure:'OR'}), by=Object.fromEntries(r.changes.map(c=>[c.study,c]));
  assert.equal(by['Made up'].kind,'removed'); assert.equal(by['Madras 1980'].kind,'added'); assert.equal(by['Aronson 1948'].kind,'corrected');
  assert.deepEqual(by['Aronson 1948'].cells,[{column:'events_treatment',from:'14',to:'4'}]); assert.equal(r.unchanged,9);
});
test('a changed conclusion is explained by the smallest set of changes that is enough',()=>{
  const c=CASES.find(x=>x.name==='continuous-md'), r=W.compare(c.old,c.now,{measure:'MD'});
  assert.equal(r.flipped,true); assert.equal(r.sideBefore,0); assert.equal(r.sideAfter,-1);
  assert.equal(r.minimal.changes.length,2); // neither change alone is enough
  for(const ch of r.changes) assert.notEqual(ch.alone.side,-1);
  assert.match(W.summary(r).join(' '),/2 changes together are enough/);
});
test('when one of three changes is enough, only that one is named',()=>{
  const H='study,yi,sei\nA,-0.50,0.1\nB,-0.48,0.1\nC,-0.55,0.1\nD,-0.45,0.1\nE,-0.52,0.1\n';
  const r=W.compare(H,H+'F,-0.49,0.1\nG,0.90,0.1\nH,-0.51,0.1\n',{});
  assert.equal(r.flipped,true); assert.equal(r.minimal.ways,1); assert.deepEqual(r.minimal.changes.map(j=>r.changes[j].study),['G']);
  assert.match(W.summary(r).join(' '),/One change is enough on its own to do that: G added/);
});
test('the order of the rows and the spelling of spaces, case and dashes do not count as changes',()=>{
  const L=bcg.trim().split('\n'), mixed=[L[0],...L.slice(1).reverse()].join('\n').replace('Frimodt-Moller 1973','FRIMODT\u2013MOLLER  1973');
  const r=W.compare(mixed,bcg,{}); assert.equal(r.changes.length,0); assert.match(W.summary(r)[0],/same numbers in both versions/);
});
test('with many changes the sampled shares still add up exactly and agree with the exact ones',()=>{
  const c=CASES[1], ex=W.compare(c.old,c.now,{measure:'RR'}), sm=W.compare(c.old,c.now,{measure:'RR',exactMax:2});
  assert.equal(sm.exact,false); assert.ok(sm.mcse>0);
  assert.ok(Math.abs(sm.changes.reduce((a,x)=>a+x.share.mu,0)-(sm.after.mu-sm.before.mu))<1e-10);
  sm.changes.forEach((x,i)=>assert.ok(Math.abs(x.share.mu-ex.changes[i].share.mu)<5*sm.mcse+1e-9,x.study));
  assert.equal(JSON.stringify(sm.changes.map(x=>x.share)),JSON.stringify(W.compare(c.old,c.now,{measure:'RR',exactMax:2}).changes.map(x=>x.share)));
});
test('versions that cannot be compared are refused in words',()=>{
  assert.throws(()=>W.compare(X.correlation.text,bcg,{}),/different kinds of data/);
  assert.throws(()=>W.compare('study,HR,lower,upper\nA,0.8,0.6,1.1\nB,0.9,0.7,1.2','study,OR,lower,upper\nA,0.8,0.6,1.1\nB,0.9,0.7,1.2',{}),/different effect measures/);
  assert.throws(()=>W.compare('study,yi,sei\nP,0.1,0.1\nQ,0.2,0.1','study,yi,sei\nR,0.1,0.1\nS,0.2,0.1',{}),/Fewer than two studies/);
  assert.throws(()=>W.compare('yi,sei\n0.1,0.1\n0.2,0.1','yi,sei\n0.1,0.1\n0.3,0.1',{}),/column of study names/);
  assert.throws(()=>W.compare('',bcg,{}),/earlier data are empty/);
});
test('a study that became unusable is reported as removed and as left out',()=>{
  const r=W.compare(bcg,bcg.replace('Rosenthal 1960,3,231','Rosenthal 1960,x,231'),{});
  assert.equal(r.changes[0].kind,'removed'); assert.match(W.summary(r).join(' '),/could not be used were left out: current version Rosenthal 1960/);
});
test('rows sharing a name are matched by their numbers and year, not by their position',()=>{
  const H='study,year,yi,sei\n', kinds=r=>r.changes.map(c=>c.study+' '+c.kind).sort();
  // Smith 2001 was taken out; it was reported as "Smith corrected (yi 0.1 -> 0.5)"
  const r=W.compare(H+'Smith,2001,0.1,0.1\nSmith,2005,0.5,0.1\nJones,2000,0.2,0.1',H+'Smith,2005,0.5,0.1\nJones,2000,0.2,0.1\nKhan,2010,0.2,0.1',{});
  assert.deepEqual(kinds(r),['Khan added','Smith removed']); assert.equal(r.changes.find(c=>c.kind==='removed').from.yi,0.1);
  const c=W.compare(H+'Smith,2001,0.1,0.1\nSmith,2005,0.5,0.1\nJones,2000,0.2,0.1',H+'Smith,2005,0.6,0.1\nSmith,2001,0.1,0.1\nJones,2000,0.2,0.1',{});
  assert.deepEqual(kinds(c),['Smith corrected']); assert.deepEqual(c.changes[0].cells,[{column:'yi',from:'0.5',to:'0.6'}]);
  assert.deepEqual(kinds(W.compare(H+'Smith,2001,0.1,0.1\nSmith,2005,0.5,0.1\nJones,2000,0.2,0.1',H+'Smith,2001,0.1,0.1\nSmith,2009,0.7,0.1\nJones,2000,0.2,0.1',{})),['Smith added','Smith removed']);
  // the same rows in another order, two of them alike in name or without one
  const h='study,yi,sei\n', L=['A,-0.5,0.1','B,-0.4,0.1','A,0.1,0.1',',0.2,0.1',',0.3,0.1'];
  assert.equal(W.compare(h+L.join('\n'),h+L.slice().reverse().join('\n'),{}).changes.length,0);
  assert.deepEqual(kinds(W.compare(h+L.slice(0,2).join('\n'),h+L.slice(0,2).join('\n')+'\nconstructor,0.9,0.1',{})),['constructor added']);
});
