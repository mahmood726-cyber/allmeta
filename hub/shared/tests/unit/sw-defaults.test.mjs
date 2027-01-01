import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const read = p => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
// Same source-extraction pattern as adjacent page regressions; execute production bodies.
function block(src, marker) {
  const start = src.indexOf(marker); assert.ok(start >= 0, marker);
  let i = src.indexOf('{', start + marker.length), depth = 1, j = i + 1;
  for (; depth && j < src.length; j++) { if(src[j]==='{') depth++; if(src[j]==='}') depth--; }
  return src.slice(start,j);
}
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, `${a} != ${b}`);
for(const file of ['app.js','app.min.js','TruthCert-PairwisePro-v1.0-bundle.html','TruthCert-PairwisePro-v1.0-optimized.html','TruthCert-PairwisePro-v1.0-dist.html','TruthCert-PairwisePro-v1.0-min.html','TruthCert-PairwisePro-v1.0-fast.html']) {
  function run(overrides={}) {
    const page=read('Pairwiseai/'+file);
    // The fast entrypoint loads its production HTA implementation from app.js.
    if (file.endsWith('-fast.html')) assert.match(page, /<script\s+src="app\.js"><\/script>/);
    const s=file.endsWith('-fast.html') ? read('Pairwiseai/app.js') : page, values={htaWTP:'50000',htaHorizon:'10',htaDiscountRate:'0',htaIntervCost:'100',htaCompCost:'0',htaBaselineRisk:'.1',htaQalyLoss:'.1',htaCostEvent:'1000',...overrides};
    const messages=[], ctx={console:{error(){}},AppState:{truthcert:{verdict:{verdict:'A'}},results:{theta:Math.log(.5)}},document:{getElementById:id=>({value:values[id]})},showToast:m=>messages.push(m),verdictToTier:()=> 'A',runDSA:()=>[],calculateICER:()=>({}),determineRecommendation:()=>'',generateCEAC:()=>[],generateEVPI:()=>[],AnalysisEvents:{emit(){}},renderHTAResults(){}};
    vm.createContext(ctx);
    for(const f of ['validateHTAInputs','calculateDiscountFactor','calculateNMB','runHTAAnalysis']) vm.runInContext(block(s,'function '+f+'('),ctx);
    ctx.runHTAAnalysis(); return {state:ctx.AppState,messages};
  }
  test(`1 ${file}: zero discount and event cost survive`,()=>{
    let r=run(); assert.equal(r.state.hta.config.discountRate,0);
    const events=.1*(1-.5)*10; near(r.state.hta.results.nmb,events*.1*50000+events*1000-100);
    r=run({htaCostEvent:'0'}); assert.equal(r.state.hta.config.costEvent,0); near(r.state.hta.results.nmb,events*.1*50000-100);
  });
  test(`1 ${file}: required numbers reject blanks and invalid tokens with a message`,()=>{
    for(const field of ['htaWTP','htaHorizon','htaDiscountRate','htaIntervCost','htaCompCost','htaBaselineRisk','htaQalyLoss','htaCostEvent']) for(const value of ['', ' ', 'Infinity','NaN','10oops','1,000','10%']) {
      const r=run({[field]:value}); assert.equal(r.state.hta?.results,undefined,`${field}=${value}`); assert.match(r.messages.join(' '),/required|finite|number|numeric|invalid/i);
    }
  });
}
const nma=read('nma-pro-v2/nma-pro-v8.0.html');
const design=vm.runInNewContext('({'+block(nma,'designWeight(study,biasScale=0.35)')+'})');
test('2 design weight zero means no penalty',()=>{const r=design.designWeight({rob:'high'},0); assert.equal(r.penalty,0);assert.equal(r.precisionMultiplier,1);assert.equal(r.shrink,1);});
test('2 design weight rejects invalid/out-of-range scales',()=>{for(const x of [NaN,Infinity,-.1,1.1,'',' ',null,'1oops'])assert.throws(()=>design.designWeight({rob:'high'},x),/bias|scale/i);});
const dose=read('nma-dose-response-app/app.js');
const powerSrc=block(dose,'class NMAPowerCalculator');
const Power=vm.runInNewContext(powerSrc+';NMAPowerCalculator');
test('3 power constructor preserves zero and rejects invalid tau2',()=>{assert.equal(new Power({tau2:0}).tau2,0);for(const tau2 of [-1,NaN,Infinity,''])assert.throws(()=>new Power({tau2}),/tau2/i);});
function sample(tau2) {
 const messages=[],dom={targetPower:{value:'.8'},expectedEffect:{value:'.5'},powerResult:{textContent:''},calcSampleSize:{addEventListener:(_,fn)=>fn()}}, seen=[];
 vm.runInNewContext(block(dose,'if (dom.calcSampleSize)'),{dom,state:{lastStats:[{pooledSE:.2,tau2}]},alert:m=>messages.push(m),NMAPowerCalculator:class {constructor(o){seen.push(o.tau2)} calculateSampleSize(){return {perArm:1,total:2}}}});
 return {seen,messages,dom};
}
test('3 sample-size click preserves observed tau2=0',()=>assert.equal(sample(0).seen[0],0));
test('3 sample-size click reports invalid observed tau2',()=>{for(const x of [-1,NaN,Infinity]){const r=sample(x);assert.equal(r.seen.length,0);assert.match(r.messages.join(' '),/tau2/i);}});
const cov=vm.runInNewContext('({'+block(dose,'computeWithinStudyCov(study)')+'})');
const multi=vm.runInNewContext('({'+block(dose,'    constructWithinStudyCov()')+'})');
test('3 both covariance paths preserve zero correlation and validate bounds',()=>{
 for(const rho of [0,-1,1]) {
  const a=cov.computeWithinStudyCov({outcomes:[{se:1},{se:2}],correlation:rho});near(a[0][1],rho*1*2);
  const b=multi.constructWithinStudyCov.call({nStudies:1,nOutcomes:2,variances:[[1,4]],correlations:[[[1,rho],[rho,1]]]});near(b[0][0][1],rho*Math.sqrt(1*4));
 }
 for(const rho of [-1.1,1.1,NaN,Infinity,'']) {
  assert.throws(()=>cov.computeWithinStudyCov({outcomes:[{se:1},{se:2}],correlation:rho}),/correlation/i);
  assert.throws(()=>multi.constructWithinStudyCov.call({nStudies:1,nOutcomes:2,variances:[[1,4]],correlations:[[[1,rho],[rho,1]]]}),/correlation/i);
 }
});
for (const file of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_03_collaboration.js']) {
 const ipd=read(file);
 const selectionSource=ipd.slice(ipd.indexOf('const SelectionModels'));
 const sel=vm.runInNewContext('({'+block(selectionSource,'copasModel: function(effects, variances, rho)')+','+block(selectionSource,'normalCDF: function(x)')+'})');
 // At rho=0 every selection probability is Phi(0)=1/2, cancelling in the weighted mean.
 test(`4 ${file}: Copas rho zero leaves inverse-variance mean unchanged`,()=>{const r=sel.copasModel([0,2],[1,4],0);assert.equal(r.rho,0);near(r.adjusted,(0/1+2/4)/(1/1+1/4));assert.equal(r.bias,0);});
 test(`4 ${file}: no truthy rho default`,()=>assert.doesNotMatch(ipd, /rho\s*=\s*rho\s*\|\|\s*0?\.5\b/));
 test(`4 ${file}: omitted rho retains default`,()=>assert.equal(sel.copasModel([0,2],[1,4]).rho,.5));
}
test('1 fast entrypoint and loaded HTA source have no silent WTP/discount defaults',()=>{
 for (const file of ['TruthCert-PairwisePro-v1.0-fast.html','app.js']) {
  const source=read('Pairwiseai/'+file);
  assert.doesNotMatch(file === 'app.js' ? block(source, 'function runHTAAnalysis(') : source, /\|\|\s*(?:5e4|50000|0?\.035)\b/, file);
 }
});
const C=createRequire(import.meta.url)('../../../../shared/ma-core.js');
test('5 pool rejects explicit invalid overrides, preserves zero, estimates only absent tau2',()=>{
 for(const tau2 of [-1,NaN,Infinity,null,undefined,''])assert.throws(()=>C.pool([0,2,4],[1,1,1],{method:'DL',tau2}),/tau2/i);
 assert.equal(C.pool([0,2,4],[1,1,1],{method:'DL',tau2:0}).tau2,0);
 // Q=8, df=2, C=sum(w)-sum(w^2)/sum(w)=2.
 near(C.pool([0,2,4],[1,1,1],{method:'DL'}).tau2,(8-2)/2);
});
test('5 prediction interval requires finite non-negative tau2',()=>{
 for(const tau2 of [NaN,-1,Infinity,undefined,null])assert.throws(()=>C.predictionInterval({mu:1,se:1,tau2,k:3},.95),/tau2/i);
 near(C.predictionInterval({mu:1,se:1,tau2:0,k:3},.95).sePred,1);
});
test('5 singleton requested REML/HKSJ has explicit diagnostic',()=>{const r=C.pool([2],[1],{method:'REML',knha:true});assert.match(r.note,/REML.*not.*applied/i);assert.match(r.note,/HKSJ.*not.*applied/i);assert.equal(r.knha,false);});

test('2 analysis reports the zero scale actually applied',()=>{
 const ctx={FrequentistNMA:{analyze:()=>({effects:{},treatments:[],tau2:0}),calcEffects:s=>s},TreatmentRanking:{rank:()=>[]},NMA_CONSTANTS:{VARIANCE_GUARD:1e-12}};
 const engine=vm.runInNewContext(block(nma,'const CrossDesignCalibratedNMA=')+';CrossDesignCalibratedNMA',ctx);
 const r=engine.analyze(Array.from({length:5},()=>({yi:1,vi:1,rob:'high'})),{biasScale:0});assert.equal(r.biasScale,0);
});

test('4 Copas build source matches the distributed implementation',()=>{
 const marker='copasModel: function(effects, variances, rho)';
 assert.equal(block(read('IPD-Meta-Pro/dev/modules/02_03_collaboration.js'),marker), block(read('IPD-Meta-Pro/ipd-meta-pro.html'),marker));
});
