import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const M=require('../../../../shared/methods-text.js');

const full={k:13,measure:'RR',model:'random',estimator:'REML',ci:'hksj',prediction:true,heterogeneity:true,
  zeroCells:{studies:2,correction:0.5,onlyZero:true},excluded:['Study 9'],sensitivity:['leaving out one study at a time'],
  pubBias:{test:'egger'},software:{name:'Ahmadmeta Analyse my data'},rVerified:{metaforVersion:'4.8-0'},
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

test('a Fisher-z or logit analysis quotes the back-transformed numbers the page shows, and says what scale tau-squared is on',()=>{
  // analyse-my-data example "correlation": page shows r = 0.314 (0.214 to 0.408); on the z scale the same pool is 0.325 (0.217 to 0.434)
  const z=[0.3254,0.2175,0.4333], base={k:5,measure:'ZCOR',scale:'identity',model:'random',estimator:'REML',ci:'hksj',heterogeneity:true,software:{name:'x'}};
  const raw=M.write({...base,result:{estimate:z[0],lo:z[1],hi:z[2],tau2:0.0123,I2:20}});
  assert.ok(/pooled ZCOR was 0\.33/.test(raw.results),'without backTransform the z-scale values are echoed as before: '+raw.results);
  const r=M.write({...base,result:{estimate:z[0],lo:z[1],hi:z[2],tau2:0.0123,I2:20,backTransform:'fisher'}});
  assert.ok(r.results.includes('pooled correlation was '+Math.tanh(z[0]).toFixed(3)+' (95% CI '+Math.tanh(z[1]).toFixed(3)+' to '+Math.tanh(z[2]).toFixed(3)+')'),r.results);
  assert.ok(/tau-squared 0\.012 \(on the Fisher's z scale\)/.test(r.results),r.results);
  assert.ok(!/ZCOR was/.test(r.results));
  const p=M.write({k:5,measure:'PLO',model:'random',estimator:'REML',ci:'hksj',heterogeneity:true,software:{name:'x'},result:{estimate:-1.54,lo:-1.87,hi:-1.22,tau2:0,I2:0,backTransform:'logit',piLo:-2,piHi:-1}});
  assert.ok(p.results.includes('pooled proportion was 0.177 (95% CI 0.134 to 0.228)'),p.results);
  assert.ok(p.results.includes('prediction interval 0.119 to 0.269'),p.results);
});
test('analyse-my-data page passes backTransform for Fisher-z and logit scales',()=>{
  const src=require('fs').readFileSync(new URL('../../../../analyse-my-data/page.js',import.meta.url),'utf8');
  assert.match(src,/backTransform:\s*fx\.scale === "fisher" \? "fisher"/);
});
test('a rare-event back-transformed proportion keeps two significant digits instead of 0.000',()=>{
  const p=M.write({k:4,measure:'PLO',model:'random',estimator:'REML',ci:'hksj',heterogeneity:true,software:{name:'x'},result:{estimate:Math.log(0.00026/(1-0.00026)),lo:Math.log(0.00016/(1-0.00016)),hi:Math.log(0.00041/(1-0.00041)),tau2:0,I2:0,backTransform:'logit'}});
  assert.ok(p.results.includes('pooled proportion was 0.00026 (95% CI 0.00016 to 0.00041)'),p.results);
});

test('results sentence: an effect without a named measure is "the pooled effect", and a narrow interval is not rounded onto the null',()=>{
  const base={k:4,model:'random',estimator:'REML',ci:'hksj',heterogeneity:true};
  // metafor rma(REML, knha) on yi 0.0012 0.0021 0.0008 0.0016, sei 0.0004 0.0006 0.0003 0.0005 (computed on data x 1000)
  const g=M.write({...base,measure:'GEN',scale:'identity',result:{estimate:0.0012719013,lo:0.0004263834,hi:0.0021174193,tau2:1.0306462e-7,I2:36.1}}).results;
  assert.match(g,/the pooled effect was 0\.0013 \(95% CI 0\.0004 to 0\.0021\); tau-squared 1\.0e-7,/,g);
  assert.doesNotMatch(g,/GEN/);
  const h=M.write({...base,measure:'HR',scale:'log',result:{estimate:Math.log(0.996),lo:Math.log(0.992),hi:Math.log(0.9995),tau2:0,I2:0,onLogScale:true}}).results;
  assert.match(h,/pooled HR was 0\.9960 \(95% CI 0\.9920 to 0\.9995\)/,h);
  // ordinary intervals keep two decimals
  const o=M.write({...base,measure:'OR',scale:'log',result:{estimate:Math.log(0.5),lo:Math.log(0.3),hi:Math.log(0.8),tau2:0.0412,I2:20,onLogScale:true}}).results;
  assert.match(o,/pooled OR was 0\.50 \(95% CI 0\.30 to 0\.80\); tau-squared 0\.041,/,o);
});

test('Analyse my data: a hazard ratio of 1.008 per unit is not printed as 1.01 (1.00 to 1.01) beside "the interval excludes 1"',()=>{
  const A=require('../../../../shared/analyse-my-data.js');
  const t=A.parseTable('study,hr,lower,upper\nA,1.008,1.004,1.012\nB,1.007,1.002,1.012\nC,1.010,1.005,1.015\nD,1.006,1.001,1.011'), d=A.detect(t), fx=A.toEffects(t,d,{}), an=A.analyse(fx,{});
  assert.ok(an.shown.lo>1);
  const txt=A.interpret(fx,an).join(' ');
  assert.match(txt,/excludes 1/);
  const [,est,lo,hi]=txt.match(/is ([\d.]+) \(95% CI ([\d.]+) to ([\d.]+)\)/).map(Number);
  assert.ok(lo>1,txt);
  for(const [shown,v] of [[est,an.shown.est],[lo,an.shown.lo],[hi,an.shown.hi]]) assert.ok(Math.abs(shown-v)<=(an.shown.hi-an.shown.lo)/20,`${shown} for ${v}`);
});
