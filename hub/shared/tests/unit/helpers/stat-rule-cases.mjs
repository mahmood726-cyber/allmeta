import { core, tail, moduleAt, load, functions, context, read, extract, y, v, studies, floorUpper, piUpper } from './stat-rule-harness.mjs';
import vm from 'node:vm';
// Every row is explicitly synthetic. 'documented' means a deliberate alternative,
// not a defect. The skipped tests preserve the requested rule as a decision point.
export const cases = [];
function add(id, file, line, rule, documented, input, evaluate, note = '') {
  cases.push({ id, file, line, rule, documented, input, evaluate, note });
}
const hk = (now, expected = floorUpper) => ({ now, expected });
const low = 'y=[.1,.2,.3], v=[1,1,1], DL (tau2=0), 95%';
add('core-unfloored', 'shared/ma-core.js', 534, 'a', 'API comments only; opt-in floor', low + ', knha=true',
  () => hk(core.pool(y, v, { method: 'DL', knha: true }).ciHi));
add('dashboard', 'shared/review-dashboard-core.js', 20, 'a', 'Yes: review-dashboard/story.js:214 explains raw q and shows floored limits', low,
  () => hk(moduleAt('shared/review-dashboard-core.js').fit(studies, { method: 'DL', knha: true }).hi));
add('dashboard-two', 'shared/review-dashboard-core.js', 24, 'a', 'No for k=2: warning object is only formed for k>=3', 'y=[.1,.2],v=[1,1],DL,knha=true',
  () => hk(moduleAt('shared/review-dashboard-core.js').fit(studies.slice(0, 2), { method: 'DL', knha: true }).hi,
    .15 + core._qt(.975, 1) / Math.sqrt(2)));
add('analyse', 'shared/analyse-my-data.js', 711, 'a', 'Yes: analyse-my-data/page.js:67 contrasts ordinary and floored HK', low,
  () => hk(moduleAt('shared/analyse-my-data.js').analyse({ studies, scale: 'identity', measure: 'MD' }, { method: 'DL', knha: true }).hi));
cases.at(-1).followsRule = true;   // decided: the page's interval now uses a variance factor of at least 1
add('missing-outcome', 'shared/missing-outcome.js', 329, 'a', 'No: page names HK but does not state no floor', low,
  () => hk(moduleAt('shared/missing-outcome.js').pool(y.map(te => ({ te, se: 1 })), { tau2Method: 'DL', hk: true }).random.upper));
add('prediction-model-hk', 'shared/prediction-model.js', 172, 'a', 'No: page names HK/rma without stating no floor', low,
  () => hk(moduleAt('shared/prediction-model.js').pool(y, v, { method: 'DL', test: 'knha' }).ciUb));
add('prediction-model-pi', 'shared/prediction-model.js', 179, 'b', 'Yes: prediction-model-ma/index.html:158,323 explicitly t(k-2)', low + ', test=z (isolate PI rule)', () => {
  const f = moduleAt('shared/prediction-model.js').pool(y, v, { method: 'DL', test: 'z' });
  return hk(f.piUb, piUpper(f.b, f.se, f.tau2, f.k));
});
add('experimental-hk', 'shared/experimental-ma.js', 205, 'a', 'API option only: truncate=false; no page call found in scan', low + ', truncate=false',
  () => hk(moduleAt('shared/experimental-ma.js').knappHartungMod(y, v, false).ciHi));
add('plan-pairwise', 'shared/analysis-plan-pairwise.js', 56, 'a', 'Yes: options at line 17 separate hk/floor', low + ', ci=hk',
  () => hk(moduleAt('shared/analysis-plan-pairwise.js').pool(y, v, { model: 'random', estimator: 'DL', ci: 'hk' }).hi));
add('plan-dose', 'shared/analysis-plan-dose.js', 204, 'a', 'Yes: ordinary/floored HK options', low + ', ci=hk; internal trend-pooling helper', () => {
  const c = functions('shared/analysis-plan-dose.js', ['pool'], { MA: () => core, TINY: 1e-6, mean: a => a.reduce((s,x)=>s+x,0)/a.length });
  return hk(c.pool(y, v, { model: 'random', estimator: 'DL', ci: 'hk' }).hi);
});
add('forest-hk', 'forest-plot/pooling-options.js', 144, 'a', 'Yes: forest-plot/index.html:277-280 lists ordinary and ad-hoc methods', low + ', ci=HK',
  () => hk(moduleAt('forest-plot/pooling-options.js').analyze(y.map(est => ({ est, v: 1 })), { method: 'DL', ci: 'HK', pi: 'V' }).random.hi));
add('forest-hk-ci-normal', 'forest-plot/pooling-options.js', 151, 'a,c', 'Yes: forest-plot/index.html:279 explicitly chooses classic z when wider', low + ', ci=HK-ci',
  () => hk(moduleAt('forest-plot/pooling-options.js').analyze(y.map(est => ({ est, v: 1 })), { method: 'DL', ci: 'HK-ci', pi: 'V' }).random.hi));
add('forest-hts', 'forest-plot/pooling-options.js', 167, 'b', 'Yes: forest-plot/index.html:288 labels t(k-2)', low + ', ci=classic,pi=HTS', () => {
  const f = moduleAt('forest-plot/pooling-options.js').analyze(y.map(est => ({ est, v: 1 })), { method: 'DL', ci: 'classic', pi: 'HTS' });
  return hk(f.predict.hi, piUpper(f.random.est, f.predict.se, 0, 3));
});
for (const method of ['HTS', 'HK', 'SJ', 'KR', 'APX']) add('pima-' + method, 'shared/pima.js', method === 'HTS' ? 228 : 235, 'b',
  'Yes: prediction-interval-ma/index.html:157 states k-2 and KR-specific degrees of freedom', low + ', method=' + method, () => {
    const f = moduleAt('shared/pima.js').pima(y, v, { method });
    return hk(f.upi, piUpper(f.muhat, Math.sqrt(f.vmuhat), f.tau2h, 3));
  });
let hta;
function HTA() { return hta ||= load(['HTA/src/engine/frontierMeta.js', 'HTA/src/engine/performanceWrapper.js', 'HTA/src/engine/nma.js', 'HTA/src/engine/advancedEnhancements.js'], ['EditorialStandards', 'OptimizedAlgorithms', 'NetworkMetaAnalysis', 'HKSJAdjustment']); }
add('hta-knapp', 'HTA/src/engine/frontierMeta.js', 3764, 'a', 'No page explanation of unfloored KH found', low + ', supplied tau2=0',
  () => hk(new (HTA().EditorialStandards)().knappHartung(y, v, 0).ci95[1]));
add('hta-adhoc-off', 'HTA/src/engine/advancedEnhancements.js', 74, 'a', 'API explicitly labels HKSJ without ad-hoc; no active page control found', low + ', adhoc=false',
  () => hk(new (HTA().HKSJAdjustment)().adjust(y.map(effect => ({ effect, se: 1 })), 0, .2, { adhoc: false }).ci_upper));
add('hta-optimized-pi', 'HTA/src/engine/performanceWrapper.js', 356, 'b', 'No page statement of k-2 found', 'mu=.2,se=.3,tau2=.1,k=4,95%',
  () => hk(HTA().OptimizedAlgorithms._calculatePredictionInterval(.2, .1, .3, 4).upper, piUpper(.2,.3,.1,4)), 'Shared by optimized DL and REML; engine call, not proof of UI reachability.');
for (const k of [4,1]) add('hta-nma-pi-' + k, 'HTA/src/engine/nma.js', 1651, 'b', 'Code comment only: t(k-2); page has no df statement found', 'effects=' + k + ' x {mean:.2,se:.3},tauSquared=.1', () => {
  const f = new (HTA().NetworkMetaAnalysis)();
  f.results = { tau: Math.sqrt(.1), tauSquared: .1, I2: 0, effects: Array.from({length:k},()=>({mean:.2,se:.3})) };
  return hk(f.calculateHeterogeneity().predictionInterval.upper, piUpper(.2,.3,.1,k));
}, 'Here k is number of effect summaries in this method, not independently counted studies. k=1 is an internal-helper edge case.');
// Native jStat is used for the IPD routine, as on the page.
let jstat;
function jStat() { if (!jstat) { jstat = moduleAt('IPD-Meta-Pro/tests/lane-harness.cjs').page().run('jStat'); } return jstat; }
for (const file of ['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/dev/modules/02_22_beyond-r40.js']) {
  add('ipd-beyond-' + (file.endsWith('.html') ? 'page' : 'module'), file, file.endsWith('.html') ? 79052 : 65, 'a,b', 'No visible formula/floor explanation found; method labelled HKSJ-corrected', low, () => {
    const c = functions(file, [['hksjPredictionInterval', { method: true }]], { jStat: jStat() });
    const f = c.hksjPredictionInterval(studies);
    return hk(f.predictionInterval.upper, floorUpper);
  }, 'Returns a PI, not a mean CI; floor and df corrections both contribute. Main IPD pooling is separate and floored.');
}
add('ipd-dev-pi', 'IPD-Meta-Pro/dev/modules/02_08_meta-analysis.js', 373, 'b', 'No: dev module differs from repaired current HTML', 'pooled=.2,variance=.09,tau2=.1,df=3 (k=4)', () => {
  const c = functions('IPD-Meta-Pro/dev/modules/02_08_meta-analysis.js', [['predictionInterval', {arrow:true}]], {Stats:{tQuantile: jStat().studentt.inv}});
  return hk(c.predictionInterval({pooled:.2,variance:.09,tau2:.1,df:3}).upper, piUpper(.2,.3,.1,4));
});
const nmaFiles = ['nma-dose-response-app/app.js','nma-dose-response-app/Submission/app.js','nma-dose-response-app/backup_2026_01_13/app.js','nma-dose-response-app/prisma_cinema_code.js'];
for (const file of nmaFiles) for (const name of ['predictionInterval','computePredictionInterval']) {
  if (!read(file).includes('function ' + name + '(')) continue;
  add('dose-' + file.replaceAll('/','-') + '-' + name, file, extract(file,name).line, 'b', 'No; current page disables PI controls, legacy sources retain k-2', 'mu=.2,se=.3,tau2=.1,k=3,95%', () => {
    const origin = file.endsWith('prisma_cinema_code.js') ? 'nma-dose-response-app/app.js' : file;
    const c = functions(file, [name]);
    c.tQuantile = vm.runInContext(extract(origin,'tQuantile',{occurrence:1}).expression,c);
    // StatUtils is the enclosing production object. Obtain its real tQuantile method if needed.
    if (name === 'predictionInterval') {
      c.StatUtils = {};
      for (const n of ['tQuantile','normalQuantile','tCDF','beta','logGamma','betaInc','betaCF'])
        c.StatUtils[n] = vm.runInContext(extract(file,n,{method:true}).expression,c);
    }
    return hk(c[name](.2,.3,.1,3).upper, piUpper(.2,.3,.1,3));
  }, 'Extracted original helper; no rendered-current-page claim.');
}
add('dose-unifying-z', 'nma-dose-response-app/src/core/unifying-framework.js', 358, 'b', 'No: generic prediction-interval label', low, () => {
  const c = functions('nma-dose-response-app/src/core/unifying-framework.js', ['extractData','fitInverseVariance','fitDerSimonianLaird','fitPredictionInterval'].map(n=>[n,{method:true}]));
  const data = y.map(effect=>({effect,variance:1}));
  const f = c.fitPredictionInterval.call(c,data);
  return hk(f.prediction.upper, piUpper(f.estimate,f.se,0,3));
});
for (const k of [3,1]) add('dose-ipw-z-' + k, 'nma-dose-response-app/src/publication-bias/ipw-adjustment.js', 242, 'b', 'No df or z explanation in page text found', 'y=' + JSON.stringify(y.slice(0,k)) + ',v=1,IPW weights=1,robustSE=false', () => {
  const c = functions('nma-dose-response-app/src/publication-bias/ipw-adjustment.js',['computeIPWEstimate']);
  const f = c.computeIPWEstimate(y.slice(0,k),v.slice(0,k),v.slice(0,k),{robustSE:false,tolerance:1e-8,maxIter:100});
  return hk(f.pi.upper,piUpper(f.effect,f.se,f.tau2,k));
}, 'Internal helper. Public IPW entry rejects fewer than 3 studies at ipw-adjustment.js:69; k=1 is not a public-path defect.');
add('hta-large-k-hk-normal', 'HTA/src/engine/performanceWrapper.js', 168, 'c', 'No: helper silently switches to normal above df=100', '102 effects=.2, variances=1, optimized DL hksj=true', () => {
  const k=102, f=HTA().OptimizedAlgorithms.derSimonianLaird(Array(k).fill(.2),Array(k).fill(1),{hksj:true});
  return hk(f.ci[1],.2+core._qt(.975,k-1)/Math.sqrt(k));
});
add('hta-large-k-pi-normal', 'HTA/src/engine/performanceWrapper.js', 356, 'b', 'No: k-2 and normal fallback above df=100', 'mu=.2,se=.3,tau2=.1,k=103',
  () => hk(HTA().OptimizedAlgorithms._calculatePredictionInterval(.2,.1,.3,103).upper,piUpper(.2,.3,.1,103)));
add('as-published-hk', 'shared/as-published.js', 25, 'a', 'Yes: named ordinary HK and HK-floor alternatives', low + ',ci=hk',
  () => hk(moduleAt('shared/as-published.js').compare(studies,{estimator:'DL',ci:'hk'}).chosen.hi));
add('as-published-pi-z', 'shared/as-published.js', 28, 'b', 'Comparison follows predict(rma test=z); code comment states it, page formula not found', low + ',ci=z',
  () => hk(moduleAt('shared/as-published.js').compare(studies,{estimator:'DL',ci:'z'}).chosen.pi.hi,floorUpper));
add('correlation-hk', 'correlation-ma/plus-core.js', 52, 'a', 'Yes: plus-core.js:234,243-244 rendered methods text; ad-hoc contrast', low + ' on Fisher z scale',
  () => hk(moduleAt('correlation-ma/plus-core.js').fitCell(y,v,'DL','knha').ciHi));
add('cumulative-hk', 'cumulative-subgroup/cumulative-estimators.js', 168, 'a', 'Yes: index.html:1727 explicitly meta HK/metafor knha', low + ',ci=HK, last cumulative step',
  () => hk(moduleAt('cumulative-subgroup/cumulative-estimators.js').analyze(studies,{method:'DL',ci:'HK'}).steps.at(-1).ci_hi));
add('subgroup-hk', 'cumulative-subgroup/subgroup-tests.js', 238, 'a', 'Yes: index.html:2348 explicitly meta HK/metafor knha', 'two synthetic groups, each y=[.1,.2,.3],v=1; separate DL', () => {
  const s=['A','B'].flatMap(group=>studies.map(x=>({...x,group})));
  return hk(moduleAt('cumulative-subgroup/subgroup-tests.js').analyze(s,{method:'DL',tau:'separate',ci:'HK'}).groups[0].hi);
});
add('single-arm-hk', 'proportion-ma/single-arm.js', 169, 'a', 'Panel names meta HK but no explicit no-floor explanation found', 'means=[.1,.2,.3],n=4,sd=2; sm=MRAW,tau=DL,ci=HK',
  () => hk(moduleAt('proportion-ma/single-arm.js').fit(y.map(mean=>({mean,n:4,sd:2})),{sm:'MRAW',tau:'DL',ci:'HK'}).random.upper));
add('mh-hk', 'mh-peto/random-effects.js', 195, 'a', 'Yes: mh-peto/index.html:248 explicitly no ad hoc correction', 'three identical 2x2 tables a=10,b=90,c=20,d=80; OR,DL,HK', () => {
  const f=moduleAt('mh-peto/random-effects.js').fit(Array.from({length:3},()=>({e1:10,n1:100,e2:20,n2:100})),{sm:'OR',method:'DL',ci:'HK'});
  return hk(f.upper,Math.log(4/9)+core._qt(.975,2)*Math.sqrt((1/10+1/90+1/20+1/80)/3));
});
add('user-weights-hk', 'multiplicative-ma/user-weights.js', 164, 'a', 'Yes: user-weights-ui.js distinguishes knha/adhoc', low + ',scheme=iv,test=knha',
  () => hk(moduleAt('multiplicative-ma/user-weights.js').fit(y,v,{method:'DL',test:'knha',scheme:'iv'}).ciHi));
add('user-weights-pi-z', 'multiplicative-ma/user-weights.js', 223, 'b', 'Yes: user-weights-ui.js labels metafor PI and separate t(k-1) PI', low + ',scheme=iv,test=z',
  () => hk(moduleAt('multiplicative-ma/user-weights.js').fit(y,v,{method:'DL',test:'z',scheme:'iv'}).piHi,floorUpper));
add('user-weights-single-pi', 'multiplicative-ma/user-weights.js', 223, 'b', 'No: no k<2 exception stated for finite z PI', 'y=[.1],v=[1],tau2 override=0,test=z,scheme=iv',
  () => hk(moduleAt('multiplicative-ma/user-weights.js').fit([.1],[1],{method:'DL',tau2:0,test:'z',scheme:'iv'}).piHi,null), 'API-only: page does not provide tau2 override.');
add('safeguards-hk','shared/analysis-safeguards.js',46,'a','Yes: explicit ordinary/floored comparison, notes at line 51',low,
  ()=>hk(moduleAt('shared/analysis-safeguards.js').fewStudies(studies,{method:'DL'}).hk.hi));
add('atlas-hk','shared/atlas-audits.js',40,'a','Yes: comparison is explicitly a floor audit; not a primary pooled result',low.replace('DL','REML'),
  ()=>hk(moduleAt('shared/atlas-audits.js').hksjQFloorAudit(y,v,core.pool).ciUnflooredHi));
add('assumptions-hk','assumption-sliders/engine.js',52,'a','Yes: engine.js:56 visible slider note says unfloored HK',low,
  ()=>hk(moduleAt('assumption-sliders/engine.js').model({studies},{method:'DL',hk:1}).evaluate('hk',1).hi));
add('vibration-hk','shared/vibration-of-effects.js',332,'a','Yes: vibration-of-effects/index.html offers HKSJ and HKSJ with floor',low,
  ()=>{const V=moduleAt('shared/vibration-of-effects.js');const d=V.parseTable('study,yi,vi\nA,.1,1\nB,.2,1\nC,.3,1');
    const r=V.run(d,{models:['RE'],tau2:['DL'],ci:['hksj'],scale:'difference'});return hk(r.specs[0].ciHi);});
add('analyse-subgroups','shared/analyse-moderators.js',68,'a','Subgroup note names HK; main page contrasts ordinary and floor, subgroup floor not stated',
  'two groups, each y=[.1,.2,.3],v=1; REML',()=>{const s=['A','B'].flatMap(group=>studies.map(x=>({...x,group})));
    const f=moduleAt('shared/analyse-moderators.js').subgroups({studies:s},s=>s.group);return hk(f.groups[0].ciHi);});
add('plan-regression-floor','shared/analysis-plan.js',111,'a','Yes: options explicitly separate hk/floor; k-p regression df is deliberate',
  low+', intercept-only X=[[1],[1],[1]],test=hk',()=>{const f=moduleAt('shared/analysis-plan.js').u.regress(y,v,[[1],[1],[1]],{method:'DL',test:'hk'});return hk(f.beta[0]+f.crit*f.se[0]);});
add('analyse-metareg-floor','shared/analyse-moderators.js',149,'a','Page states k-2 regression df; no explicit no-floor statement for this interval',
  'y=[.1,.21,.29,.4],v=1,x=[0,1,2,3],REML',()=>{const s=[.1,.21,.29,.4].map((yi,x)=>({yi,vi:1,x}));
    const f=moduleAt('shared/analyse-moderators.js').metaReg({studies:s},s=>s.x);
    return hk(f.ciHi,f.slope+core._qt(.975,2)*Math.sqrt((1+f.tau2)/5));},
  'Compare floor only, retaining the explicitly stated regression df=k-2; not a request to convert regression to an intercept-only model.');
add('correlation-dependent-z','correlation-ma/dep-core.js',49,'b','Yes: dep-ui.js:71,100 explicitly chooses z or t intervals',
  'rows y=[.1,.2,.3,.4],v=1,clusters=[A,A,B,B],test=z',()=>{const f=moduleAt('correlation-ma/dep-core.js').fitYV([.1,.2,.3,.4].map((y,i)=>({y,v:1,cluster:i<2?'A':'B'})),{test:'z'});
    return hk(f.pi_ub,piUpper(f.mu,f.se,f.sigma2[0]+f.sigma2[1],4));},'k=4 effect rows per documented model; 2 clusters.');
add('multilevel-pi-z','multilevel-ma/index.html',525,'b','Yes: index.html:599 labels z as metafor, alongside cluster t PI',
  'mu=.2,se=.3,sigma2Between=.1,sigma2Within=0,J=4',()=>{
    const c=functions('multilevel-ma/index.html',['typicalVariance','remlExtras'],{Z975:core._qnorm(.975),AlmStats:{qt:core._qt},chisqUpper:(q,df)=>tail.pchisqUpper(q,df)});
    const f=c.remlExtras([.1,.2,.3,.4].map(te=>({te,se:1})),{mu:.2,se:.3,sigma2Between:.1,sigma2Within:0},4);
    return hk(f.piHiZ,piUpper(.2,.3,.1,4));
});
