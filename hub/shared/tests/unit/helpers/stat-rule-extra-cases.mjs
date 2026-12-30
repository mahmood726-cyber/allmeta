import vm from 'node:vm';
import { core, moduleAt, functions, extract, load, read, context, y, v, studies, piUpper } from './stat-rule-harness.mjs';
import { loadNmaPro, effectRow } from './nma-pro-vm.mjs';
export const extraCases=[];
function add(id,file,line,rule,documented,input,evaluate,note='') { extraCases.push({id,file,line,rule,documented,input,evaluate,note}); }
add('person-time-hk','mh-peto/person-time.js',168,'a','No specific no-floor statement in person-time panel; separate binary panel states it',
  '3 identical rows e1=10,t1=100,e2=20,t2=100; IRR,DL,HK',()=>{
    const f=moduleAt('mh-peto/person-time.js').fit(Array.from({length:3},()=>({e1:10,t1:100,e2:20,t2:100})),{sm:'IRR',tau:'DL',ci:'HK'});
    return {now:f.random.upper,expected:Math.log(.5)+core._qt(.975,2)*Math.sqrt(.15/3)};
  });
add('forest-iqwig','forest-plot/pooling-options.js',153,'a','Yes: index.html:280 states IQWiG6 width-based safeguard',
  'y=[-.5,0,.5],v=1,DL,ci=HK-IQWiG6; q=.25',()=>{
    const f=moduleAt('forest-plot/pooling-options.js').analyze([-.5,0,.5].map(est=>({est,v:1})),{method:'DL',ci:'HK-IQWiG6',pi:'V'});
    return {now:f.random.hi,expected:core._qt(.975,2)/Math.sqrt(3)};
  });
const ipd='IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js';
add('ipd-dev-risk-pi',ipd,6117,'b','No: development predictor uses z; current HTML has a separate corrected implementation',
  'patient={},pooled={pooled:.2,se:.3,tau2:.1,k:4}, continuous outcome,95%',()=>{
    const page=moduleAt('IPD-Meta-Pro/tests/lane-harness.cjs').page();
    const c=functions(ipd,['predict','getEffectModifiers','categorizeRisk','generateRecommendation','pnorm'].map(n=>[n,{method:true}]),{getConfZ:page.run('getConfZ')});
    const f=c.predict.call(c,{}, {pooled:{pooled:.2,se:.3,tau2:.1,k:4}}, {outcomeType:'continuous'});
    return {now:f.predictionInterval.upper,expected:piUpper(.2,.3,.1,4)};
  },'No patient covariates supplied, so no illustrative age-modifier constants enter this synthetic calculation.');
add('ipd-dev-one-stage-pi',ipd,14952,'b','No explicit normal PI explanation found in development copy',
  '4 clusters x 12 rows: t=i%2, y=.1*cluster+.2*t+.1*((i%3)-1); one-stage continuous model',()=>{
    const page=moduleAt('IPD-Meta-Pro/tests/lane-harness.cjs').page();
    const c=functions(ipd,[['runOneStageIPD',{occurrence:1}]],Object.fromEntries(['getConfZ','toNumberOrNull','parseBinary','Stats'].map(n=>[n,page.run(n)])));
    const data=Array.from({length:4},(_,g)=>Array.from({length:12},(_,i)=>({g:String(g),t:i%2,y:.1*g+.2*(i%2)+.1*((i%3)-1)}))).flat();
    const f=c.runOneStageIPD(data,'y','t','g');
    if(f.error)throw Error(f.error);
    return {now:f.treatment.predictionInterval[1],expected:piUpper(f.treatment.effect,f.treatment.se,f.randomEffects.tau1_sq,f.nStudies)};
  },'Uses the later duplicate declaration, which is the binding used by JavaScript. Current HTML delegates to another engine.');
add('network-df-alternative','nma-pro-v2/nma-pro-v8.0.html',775,'b','Deliberate network df.Q (netmeta); source comments explicit, UI labels network correction but PI formula not explicit',
  '4 independent two-arm studies: AB .1,.2; AC .3,.4; se=1; DL; no mean-CI correction',()=>{
    const get=loadNmaPro(), f=get('FrequentistNMA').analyze([
      effectRow('s1','A','B',.1,1),effectRow('s2','A','B',.2,1),effectRow('s3','A','C',.3,1),effectRow('s4','A','C',.4,1)
    ],{reference:'A',effectMeasure:'MD',estimator:'DL',smallStudyCorrection:'none',predictionIntervals:true});
    const e=f.effects.effects.B;
    return {now:e.pi_upper,expected:piUpper(e.estimate,e.se,f.tau2,4)};
  },'Model-context comparison, not an intercept-only defect: network residual df=2; study-count rule df=3.');
const networkRows=[['s1','A','B',.1],['s2','A','B',.2],['s3','A','C',.3],['s4','A','C',.4]].map(([study,t1,t2,est])=>({study,t1,t2,est,se:1}));
add('nma-multiarm-pi','shared/nma-multiarm-v1.js',895,'b','Yes: nma/index.html:245 explicitly states t with df of Q, requiring at least 2 df',
  '4 independent two-arm studies: AB .1,.2; AC .3,.4; se=1,DL',()=>{
    const f=moduleAt('shared/nma-multiarm-v1.js').analyse(networkRows,{method:'DL',ref:'A'});
    if(!f.ok)throw Error(f.error);
    return {now:f.predict.upper[1][0],expected:piUpper(f.random.TE[1][0],f.random.seTE[1][0],f.tau2,4)};
  },'Used by nma page and shared/analysis-plan-network.js:197; generalized model alternative.');
add('nma-panel-plain-pi','nma/prediction-panel.js',73,'b','Yes: rendered table labels this one-tau2 comparison netmeta (line 125)',
  'same four-study AB/AC network,se=1,DL',()=>{
    const c=load(['shared/nma-multiarm-v1.js','nma/prediction-panel.js'],['AlmNmaPrediction']);
    const f=c.AlmNmaPrediction.analyse(networkRows,{ref:'A'}),e=f.contrasts[0];
    const se=(e.ciUpper-e.est)/1.959963984540054;
    return {now:e.plainUpper,expected:piUpper(e.est,se,f.tau2,4)};
  },'Only the plain comparator is subject to this quantile comparison. Mixture PI is explicitly a different construction.');
add('subgroup-common-floor','cumulative-subgroup/subgroup-tests.js',252,'a','Yes: index.html:2348 identifies metafor knha moderator model',
  'two groups, each y=[.1,.2,.3],v=1; common DL,HK',()=>{
    const f=moduleAt('cumulative-subgroup/subgroup-tests.js').analyze(['A','B'].flatMap(group=>studies.map(s=>({...s,group}))),{method:'DL',tau:'common',ci:'HK'});
    return {now:f.moderator.coef[0].hi,expected:.2+core._qt(.975,4)/Math.sqrt(3)};
  },'Floor comparison retains deliberate model df=k-G=4.');
add('drapery-normal-hk','forest-plot/drapery.js',110,'a,c','Yes: index.html:427-430 and 468-469 explicitly offer normal meta drapery curves',
  'y=[.1,.2,.3],se=1,DL,HK,dist=normal; plotted 95% random-effects interval',()=>{
    const c=load(['forest-plot/pooling-options.js','forest-plot/drapery.js'],['AlmDrapery']);
    const d=c.AlmDrapery.build(y.map(est=>({est,se:1})),{method:'DL',ci:'HK',pi:'V',dist:'normal'});
    const row=c.AlmDrapery.layout(d,{type:'pvalue',n:10}).table.find(r=>r.key==='random');
    return {now:row.intervals.find(i=>Math.abs(i.level-.95)<1e-8).hi,expected:.2+core._qt(.975,2)/Math.sqrt(3)};
  },'Explicit plot mode; pooled numerical table and normal drapery are deliberately different.');
add('metareg-pi-model-df','meta-regression/index.html',739,'b','Deliberate one-moderator model: page states k-2 CI df (102,183); PI df appears only in code',
  '4 x=[0,1,2,3]; supplied fit b0=.1,b1=.1,sw=4,xMean=1.5,sxx=5,q=1,tau2=0',()=>{
    const src=read('meta-regression/index.html'),start=src.indexOf('const xbar = parsed.studies.reduce'),end=src.indexOf('_lastPI =',start);
    if(start<0||end<start)throw Error('PI rendering block not found');
    const c=context({parsed:{studies:[0,1,2,3].map(x=>({x}))},k:4,f:{b0:.1,b1:.1,sw:4,xMean:1.5,sxx:5},hk:{q:1},fitted:{tau2:0}});
    const pi=vm.runInContext(src.slice(start,end)+'pi',c);
    return {now:pi.hi,expected:piUpper(.25,.5,0,4)};
  },'Executes the actual PI block with a synthetic fitted object. Model-context comparison, not an intercept-only defect.');
add('correlation-subgroups-hk','correlation-ma/mod-core.js',84,'a','Yes: mod-ui.js:13 distinguishes HKSJ and ad-hoc floor',
  'two groups each r=tanh([.1,.2,.3]),n=4; DL,knha',()=>{
    const rows=['A','B'].flatMap(value=>y.map((z,i)=>({label:value+i,r:Math.tanh(z),n:4,value})));
    const f=moduleAt('correlation-ma/mod-core.js').analyse(rows,{method:'DL',test:'knha'});
    if(f.refused)throw Error(f.reason);
    return {now:f.subgroups[0].ciHi,expected:.2+core._qt(.975,2)/Math.sqrt(3)};
  });
add('metareg-estimator-floor','meta-regression/estimator-panel.js',238,'a','Yes: rendered options at 404 explicitly distinguish knha and scale-at-least-1 adhoc',
  'y=[.1,.21,.29,.4],v=1,x=[0,1,2,3],DL,knha',()=>{
    const f=moduleAt('meta-regression/estimator-panel.js').fit({yi:[.1,.21,.29,.4],vi:[1,1,1,1],mods:[[0],[1],[2],[3]],method:'DL',test:'knha'});
    return {now:f.coef[1].ci_ub,expected:f.coef[1].estimate+core._qt(.975,2)/Math.sqrt(5)};
  },'Retain model df=k-p=2; only floor changes. Also used by correlation-ma/mod-core.js:69.');
for(const test of ['z','t'])add('metareg-estimator-pi-'+test,'meta-regression/estimator-panel.js',294,'b','Yes: panel explicitly reproduces metafor test=z/t with predict.rma; model-specific alternative',
  'y=[.1,.21,.29,.4],v=1,x=[0,1,2,3],newx=1.5,DL,test='+test,()=>{
    const f=moduleAt('meta-regression/estimator-panel.js').fit({yi:[.1,.21,.29,.4],vi:[1,1,1,1],mods:[[0],[1],[2],[3]],newmods:[[1.5]],method:'DL',test});
    const p=f.preds[0];return {now:p.pi_ub,expected:piUpper(p.pred,p.se,f.tau2,4)};
  },'Compare stipulated study-count PI to deliberate z or model-df PI.');
add('multiplicative-page-hk','multiplicative-ma/index.html',181,'a','Yes: index.html:92 offers Knapp-Hartung and floored variant',
  'y=[.1,.2,.3],v=1,DL,reTest=knha',()=>{
    const c=load(['multiplicative-ma/re-options.js'],['AlmMmaRe']);
    const f=c.AlmMmaRe.pool(y,v,{method:'DL',knha:true});
    return {now:f.ciHi,expected:.2+core._qt(.975,2)/Math.sqrt(3)};
  },'Runs the same page-selected wrapper, which delegates to shared core.');
