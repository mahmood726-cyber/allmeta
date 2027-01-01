import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
const require=createRequire(import.meta.url);
const m=require('../../../../shared/nma-design-influence.js');
// Sasaki & Noma, Stat Med 2026 (arXiv version CC BY-NC-ND): its Table 1 data and printed numbers are not copied into the repository.
// The paper-reproduction test reads the dataset and expected numbers from NMA_DESIGN_DATA (default /mnt/project-files/nma-design-influence/sasaki2026-table1-data.json) and skips without it.
const path=process.env.NMA_DESIGN_DATA||'/mnt/project-files/nma-design-influence/sasaki2026-table1-data.json';
const have=existsSync(path),skip=have?false:'dataset file not found (set NMA_DESIGN_DATA)';
const near=(a,b,tol,msg)=>assert.ok(Math.abs(a-b)<=tol,msg+': '+a+' vs '+b);
// made-up network: A,B,C against placebo P, consistent log ORs, plus one design (B vs C) that is inconsistent
function made(shift){
  const mk=(name,t1,t2,p0,or1,or2,n)=>{const p=(o)=>p0*o/(p0*o+1-p0);return {study:name,arms:[{trt:t1,d:Math.round(n*p(or1)),n},{trt:t2,d:Math.round(n*p(or2)),n}]}};
  const out=[];
  for(let i=0;i<3;i++){out.push(mk('AP'+i,'A','P',0.10+0.01*i,0.7,1,2000+300*i));out.push(mk('BP'+i,'B','P',0.10+0.01*i,0.8,1,2000+300*i));out.push(mk('CP'+i,'C','P',0.10+0.01*i,0.9,1,2000+300*i));}
  for(let i=0;i<2;i++)out.push(mk('AB'+i,'A','B',0.10+0.01*i,0.7,0.8,2200+100*i));
  for(let i=0;i<2;i++)out.push(mk('BC'+i,'B','C',0.10+0.01*i,0.8*shift,0.9,2500+200*i));
  return out;
}
test('runs on a made-up network: structure, designs, one pooled estimate per non-reference treatment',()=>{
  const r=m.nmaDesignInfluence(made(1),{ref:'P'});
  assert.deepEqual(r.treatments,['A','B','C']);
  assert.equal(r.designs.length,5);assert.ok(r.designs.every(d=>!d.skipped));
  assert.ok(r.tau>=0&&r.i2>=0&&r.i2<=1);
  for(const d of r.designs){assert.ok(Number.isFinite(d.psi)&&d.psi>=0);assert.ok(Number.isFinite(d.W)&&d.W>=0);assert.ok(d.pWald>=0&&d.pWald<=1);}
});
test('an inflated design has the largest Wald statistic and psi',()=>{
  const r=m.nmaDesignInfluence(made(3),{ref:'P'}),top=k=>r.designs.reduce((a,b)=>b[k]>a[k]?b:a).design;
  assert.equal(top('W'),'B vs C');assert.equal(top('psi'),'B vs C');
});
test('bootstrap O-values are in [0,1], reproducible for a seed, and small for the inflated design',()=>{
  const a=m.nmaDesignInfluence(made(3),{ref:'P',B:60,seed:5}),b=m.nmaDesignInfluence(made(3),{ref:'P',B:60,seed:5});
  assert.deepEqual(a.designs.map(d=>d.O),b.designs.map(d=>d.O));
  for(const d of a.designs)for(const k of Object.keys(d.O)){assert.ok(d.O[k]>=0&&d.O[k]<=1,k)}
  const bc=a.designs.find(d=>d.design==='B vs C');assert.ok(bc.O.W<0.2&&bc.O.psi<0.2);
});
test('treatment not joined to the reference is dropped, and bad input throws',()=>{
  const d=made(1).concat([{study:'XY',arms:[{trt:'X',d:5,n:100},{trt:'Y',d:9,n:100}]}]);
  const r=m.nmaDesignInfluence(d,{ref:'P'});assert.deepEqual(r.droppedStudies,['XY']);
  assert.throws(()=>m.nmaDesignInfluence(made(1).slice(0,2)),RangeError);
  assert.throws(()=>m.nmaDesignInfluence(made(1),{ref:'Zzz'}),RangeError);
});
test('chi-square survival function: df 1 at 3.841 is 0.05',()=>{near(m._chi2Sf(3.841,1),0.05,1e-4,'sf');near(m._chi2Sf(5.991,2),0.05,1e-4,'sf2')});
test('paper example (antihypertensive NMA, 26 trials): tau, I2, no-bootstrap statistics agree with the paper to its rounding',{skip},()=>{
  const J=JSON.parse(readFileSync(path,'utf8')),E=J.expected,r=m.nmaDesignInfluence(J.data,{ref:'Placebo'});
  near(r.tau,E.tau,0.0006,'tau');near(r.i2,E.i2,0.001,'I2');
  const g=n=>r.designs.find(d=>d.design===n);
  for(const k of Object.keys(E.W))near(g(k).W,E.W[k],0.01,'W '+k);
  near(Math.exp(g('ARB vs CT').estDesign[0]),E.orDesignARBvsCT,0.002,'OR design');near(Math.exp(g('ARB vs CT').estRest[0]),E.orRestARBvsCT,0.002,'OR rest');
  assert.deepEqual(r.designs.filter(d=>!d.skipped).sort((a,b)=>b.psi-a.psi).slice(0,3).map(d=>d.design),E.psiTop3);
});
const two=(study,a,b,pa,pb,n=2000)=>({study,arms:[{trt:a,d:Math.round(n*pa),n},{trt:b,d:Math.round(n*pb),n}]});
test('no heterogeneity at all: phi and xi are undefined and get no O-value (not 0, which would read as influential)',()=>{
  const h=[];for(let i=0;i<3;i++)h.push(two('a'+i,'A','P',.07,.1),two('b'+i,'B','P',.08,.1),two('c'+i,'A','B',.07,.08));
  const r=m.nmaDesignInfluence(h,{ref:'P',B:20,seed:1});assert.equal(r.tau,0);
  for(const d of r.designs){assert.ok(Number.isNaN(d.O.phi)&&Number.isNaN(d.O.xi));assert.ok(d.O.psi>0.5)}
});
test('a design that is the only link between two parts of the network is skipped',()=>{
  const r=m.nmaDesignInfluence([two('1','A','P',.07,.1),two('2','B','P',.08,.1),two('3','A','B',.07,.09),two('4','B','C',.08,.2),two('5','C','D',.2,.15),two('6','C','D',.2,.16)],{ref:'P'});
  assert.deepEqual(r.designs.filter(d=>d.skipped).map(d=>d.design),['B vs C','C vs D']);
});
test('tau above 1 is found; an empty arm and a repeated treatment are refused',()=>{
  const w=[];[-3,3,-2.5,2.5,-3,3].forEach((l,i)=>{const p=1/(1+Math.exp(-l));w.push(two('w'+i,i%2?'A':'B','P',p,.5),two('v'+i,'A','B',1-p,p))});
  const t=m.nmaDesignInfluence(w,{ref:'P'}).tau;assert.ok(t>1.5&&t<10,String(t));
  const bad=arm=>[{study:'z',arms:[{trt:'A',d:5,n:100},arm]},...w];
  assert.throws(()=>m.nmaDesignInfluence(bad({trt:'P',d:0,n:0}),{ref:'P'}),RangeError);
  assert.throws(()=>m.nmaDesignInfluence(bad({trt:'A',d:9,n:100}),{ref:'P'}),RangeError);
});
