import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const M=require('../../../../shared/methods-text.js');

const full={k:13,measure:'RR',model:'random',estimator:'REML',ci:'hksj',prediction:true,heterogeneity:true,
  zeroCells:{studies:2,correction:0.5,onlyZero:true},excluded:['Study 9'],sensitivity:['leaving out one study at a time'],
  pubBias:{test:'egger'},software:{name:'allmeta Analyse my data'},rVerified:{metaforVersion:'4.8-0'},
  result:{estimate:-0.7145,lo:-1.0976,hi:-0.3314,tau2:0.3132,I2:92.2,onLogScale:true}};

test('full settings give every method sentence and its references',()=>{
  const r=M.write(full);
  for(const t of ['13 studies','restricted maximum likelihood','Hartung-Knapp','prediction interval','tau-squared and I-squared','zero cell','Study 9','one study at a time','Egger','checked against R'])
    assert.ok(r.paragraph.includes(t),t);
  const ids=r.references.map(x=>x.id);
  for(const id of ['reml','hksj','intHout','pi','i2','egger','metafor','prisma']) assert.ok(ids.includes(id),id);
  assert.equal(r.missing.length,0);
});
test('a method that was not used is never mentioned',()=>{
  const r=M.write({k:8,measure:'MD',model:'random',estimator:'DL',ci:'wald',heterogeneity:true,software:{name:'x'}});
  assert.ok(!/Hartung|prediction|Egger|REML|metafor/.test(r.paragraph));
  assert.ok(/DerSimonian-Laird/.test(r.paragraph));
});
test('missing items are listed, not invented',()=>{
  const r=M.write({k:5,measure:'OR',model:'random'});
  for(const t of ['between-study variance estimator','confidence interval method','heterogeneity','sensitivity','reporting bias','software'])
    assert.ok(r.missing.some(m=>m.includes(t)),t);
});
test('publication-bias test is not written for fewer than 10 studies, and a warning says why',()=>{
  const r=M.write({...full,k:6});
  assert.ok(!/Egger/.test(r.paragraph));
  assert.ok(r.warnings.some(w=>/fewer than 10/.test(w)));
});
test('R verification is only claimed when it was done',()=>{
  const a=M.write({...full,rVerified:false});
  assert.ok(!/checked against R/.test(a.paragraph));
  assert.ok(a.warnings.some(w=>/Not checked against R/.test(w)));
  const b=M.write({...full,rVerified:undefined});
  assert.ok(!/checked against R/.test(b.paragraph));
});
test('results sentence echoes supplied numbers on the natural scale and nothing else',()=>{
  const r=M.write(full);
  assert.match(r.results,/pooled RR was 0\.49 \(95% CI 0\.33 to 0\.72\)/);
  assert.match(r.results,/tau-squared 0\.313, I-squared 92%/);
  assert.equal(M.write({k:3,measure:'RR',model:'random'}).results,null);
});
test('few studies with Wald intervals and common-effect models carry warnings',()=>{
  assert.ok(M.write({k:4,measure:'MD',model:'random',estimator:'REML',ci:'wald'}).warnings.some(w=>/too narrow/.test(w)));
  assert.ok(M.write({k:4,measure:'MD',model:'fixed'}).warnings.some(w=>/common-effect/.test(w)));
});
test('CD-Edgington is described with its seed, MOOSE adds its reference',()=>{
  const r=M.write({k:3,measure:'MD',model:'random',estimator:'REML',ci:'cd-edgington',seed:7,guideline:'both'});
  assert.match(r.paragraph,/confidence-distribution Edgington method.*seed 7/);
  const ids=r.references.map(x=>x.id);
  assert.ok(ids.includes('cd')&&ids.includes('moose')&&ids.includes('prisma'));
});
test('every sentence is tagged with the reporting-guideline item it satisfies',()=>{
  const r=M.write(full); assert.ok(r.sentences.every(s=>/^PRISMA 1[34]/.test(s.item)));
});
