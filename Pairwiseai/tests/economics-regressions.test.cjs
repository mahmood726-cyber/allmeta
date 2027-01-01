const {test} = require('node:test'); const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function grab(src, name) {
 const start = src.indexOf('function ' + name + '(');
 if (start < 0) throw Error(name);
 const m = /\)\s*\{/.exec(src.slice(start));
 let d=0, j=start+m.index+m[0].length-1;
 for(let k=j;k<src.length;k++) { if(src[k]==='{')d++; else if(src[k]==='}' && --d===0)return src.slice(start,k+1); }
 throw Error('unbalanced '+name);
}
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10, `${a} != ${b}`);

const files = ['app.js','app.min.js','TruthCert-PairwisePro-v1.0-bundle.html','TruthCert-PairwisePro-v1.0-dist.html','TruthCert-PairwisePro-v1.0-min.html','TruthCert-PairwisePro-v1.0-optimized.html','pairwise-pro-v2_2_evalue (5).html'];
for(const file of files) {
 const src=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const names=['calculateDiscountFactor','calculateNMB','calculateICER','effectToQALY','thresholdNNT','calculateNNT','calculateNNT_withCI'].filter(n=>src.includes('function '+n+'('));
 const c=vm.createContext({formatCurrency:String}); vm.runInContext(names.map(n=>grab(src,n)).join('\n'),c);
 if(c.calculateICER) test(file+': ICER and NMB share discounted increments',()=>{
  for(const rate of [0,.035]) {
   const config={baselineRisk:.1,qalyLoss:.1,costEvent:1000,intervention:{cost:100},comparator:{cost:0},wtp:30000,horizon:10,discountRate:rate};
   const df=Array.from({length:10},(_,i)=>(1+rate)**(-i-1)).reduce((a,b)=>a+b,0);
   const dc=100-.1*.5*1000*df, dq=.1*.5*.1*df, r=c.calculateICER(config,.5);
   near(r.incrementalCost,dc); near(r.incrementalQALY,dq); assert.equal(r.dominant,true);
   near(c.calculateNMB(config,.5,df),30000*dq-dc);
  }
 });
 if(c.effectToQALY) for(const rate of [.035,0]) test(file+': QALY integral rate '+rate,()=>{
  const r=c.effectToQALY(1,{effectType:'MD',timeHorizon:10,discountRate:rate});
  near(r.qalyGain,.1*10); near(r.discountedQALY,rate===0 ? 1 : .1*(1-Math.exp(-rate*10))/rate);
 });
 if(c.thresholdNNT) test(file+': harmful OR is NNH and not recommended',()=>{
  const r=c.thresholdNNT(2,.5,10); near(r.absoluteRiskReduction,.5-(.5*2/(1-.5+.5*2)));
  // Algebraic reciprocal ARR for an odds ratio avoids rounding 6 up to 7.
  assert.equal(r.nnt,(1-.5+.5*2)/(.5*(1-.5)*Math.abs(1-2)));
  assert.match(r.clinicalInterpretation,/NNH.*not recommended/i);
  assert.doesNotMatch(JSON.stringify(r),/worthwhile|Very effective/);
  assert.match(c.thresholdNNT(.5,.5,10).clinicalInterpretation,/effective/);
 });
 test(file+': NNT CI endpoint at null is infinite',()=>{
  assert.equal(c.calculateNNT(1,.1,'RR').NNT_exact,Infinity);
  const r=c.calculateNNT_withCI(.8,{lower:.5,upper:1},.1,'RR');
  assert.equal(r.ci_lower,Math.ceil(1/(.1-.1*.5))); assert.equal(r.ci_upper,Infinity);
  assert.doesNotMatch(r.ci_interpretation,/NaN/);
 });
}
