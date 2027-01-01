// Execute production functions, including private page/worker functions, without
// duplicating their estimator. Optional root is for an offline baseline replay.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
export const repository = fileURLToPath(new URL('../../../../', import.meta.url));
const manifest = JSON.parse(fs.readFileSync(new URL('./dl-dominant-scale-cases.json', import.meta.url)));
export const inputs = [
  { name: 'one study', y: [0.25], v: [1] },
  { name: 'two identical weights', y: [0, 10], v: [1, 1] },
  { name: 'k=2 dominant weight', y: [0, 10], v: [1e-20, 1] },
];
export function functions(root, file, initial = {}) {
  // IPD-Meta-Pro/dev/modules is rebuilt from the shipped page, and a function is in whichever module the page's own script boundaries put it (the module
  // names are historical), so a module file is read as all the modules together, in page order.
  const source = /^IPD-Meta-Pro\/dev\/modules\/.+\.js$/.test(file) && fs.existsSync(path.join(root, 'IPD-Meta-Pro/dev/modules/manifest.json'))
    ? JSON.parse(fs.readFileSync(path.join(root, 'IPD-Meta-Pro/dev/modules/manifest.json'), 'utf8')).order.filter(f => f.endsWith('.js'))
      .map(f => fs.readFileSync(path.join(root, 'IPD-Meta-Pro/dev/modules', f), 'utf8')).join('\n')
    : fs.readFileSync(path.join(root, file), 'utf8');
  const context = vm.createContext({ console, Math, Number, Array, Object, JSON,
    Float64Array, Infinity, NaN, isFinite, ...initial });
  const cached = new Map();
  function get(name) {
    if (cached.has(name)) return cached.get(name);
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let match = new RegExp(`function\\s+${escaped}\\s*\\(`).exec(source), method = false;
    if(!match) {
      const property=new RegExp(`(?:^|[\\n{},])\\s*${escaped}\\s*:\\s*(function\\s*\\()`).exec(source);
      if(property) match={index:property.index+property[0].indexOf('function')};
    }
    if (!match) { match = new RegExp(`(?:^|[\\n{},;])\\s*(?:static\\s+)?(${escaped}\\s*\\()`).exec(source); method = true; }
    if (!match) throw new Error(`Missing production function ${name} in ${file}`);
    const start = method ? match.index + match[0].indexOf(name) : match.index;
    for (let end = source.indexOf('}', start); end >= 0; end = source.indexOf('}', end + 1)) {
      const body = source.slice(start, end + 1);
      let script;
      try { script = new vm.Script(method ? `({${body}}).${name}` : `(${body})`); } catch { continue; }
      const fn = script.runInContext(context); cached.set(name, fn); context[name] = fn; return fn;
    }
    throw new Error(`Incomplete production function ${name} in ${file}`);
  }
  return { get, context, source };
}
export function probes(root = repository) {
  const out = [];
  const add = (file, name, run, exact = true) => out.push({ file, name, exact, run });
  const module = file => require(path.join(root, file));
  const inline = (file, name, invoke, deps = [], exact = true) => {
    const lib = functions(root, file);
    if (file.startsWith('IPD-Meta-Pro/')) lib.context.getConfZ = functions(root,
      'IPD-Meta-Pro/dev/modules/02_07_confidence-utils.js').get('getConfZ');
    for (const dep of deps) lib.get(dep);
    const fn = lib.get(name);
    add(file, name, input => invoke(fn, input, lib), exact);
  };
  const rows = ({ y, v }) => y.map((yi, i) => ({ yi, vi: v[i] }));
  for (const [file, name, run] of [
    ['shared/pima.js', 'tau2DL', (m, i) => m.tau2DL(i.y, i.v.map(Math.sqrt)).tau2h],
    ['shared/personalised-te.js', '_tau2_DL', (m, i) => m._tau2_DL(rows(i))],
    ['shared/rve.js', 'tau2_DL_simple', (m, i) => m.tau2_DL_simple(i.y, i.v)],
    ['shared/cross-design.js', '_tau2_DL', (m, i) => m._tau2_DL(i.y, i.v)],
    ['shared/cross-network-synthesis.js', '_tau2_DL', (m, i) => m._tau2_DL(rows(i))],
    ['shared/ma-core.js', 'tau2DL', (m, i) => m.tau2DL(i.y, i.v)],
    ['bayesian-ma/parity-b2.js', 'DL', (m, i) => m.DL(i.y.map((est,j)=>({est,se:Math.sqrt(i.v[j])})))],
    ['quantile-ma/pool-medians.js', 'cd', (m, i) => m.cd(i.y.map((med,j)=>({med,medVar:i.v[j]})),'RE',.95).tausq],
  ]) add(file, name, i => run(module(file), i));
  inline('limit-ma/index.html', 'dl', (f,i)=>f(i.y.map((te,j)=>({te,se:Math.sqrt(i.v[j])}))).tau2);
  inline('shared/experimental-ma.js', 'dl', (f,i)=>f(i.y,i.v.map(Math.sqrt),i.y.length-1).tau2);
  inline('shared/experimental-ma.js', 'dlBase', (f,i)=>f(i.y,i.v).tau2);
  inline('shared/cross-design.js', '_tau2_weighted', (f,i)=>f(i.y,i.v,i.v.map(()=>1)));
  inline('shared/diagnostic-plots.js', '_dl', (f,i)=>f(i.y,i.v).tau2);
  inline('hsroc/index.html', 'uniPool', (f,i)=>f(i.y,i.v).tau2);
  inline('gosh/index.html', 'pool', (f,i)=>f(i.y.map((te,j)=>({te,se:Math.sqrt(i.v[j])})),'DL').tau2, ['fitNumber']);
  for (const file of [...new Set(manifest.filter(c=>c.function==='estimateTau2_DL').map(c=>c.file))])
    inline(file,'estimateTau2_DL',(f,i)=>f(i.y,i.v).tau2,fs.readFileSync(path.join(root,file),'utf8').includes('function pairwiseDLCoefficient(')?['sum','pairwiseDLCoefficient']:['sum']);
  for (const file of ['IPD-Meta-Pro/dev/modules/02_21_benchmark-datasets.js','IPD-Meta-Pro/ipd-meta-pro.html'])
    inline(file,'runRandomEffectsDL',(f,i)=>f(rows(i)).tau2);
  for (const file of ['IPD-Meta-Pro/dev/modules/02_02_advanced-features.js','IPD-Meta-Pro/ipd-meta-pro.html'])
    inline(file,'poolRandomEffects',(f,i)=>f(i.y,i.v).tau2);
  inline('IPD-Meta-Pro/dev/modules/02_26_treatment-interactions.js','poolRE',(f,i)=>f(rows(i)).tau2,['getZ','pFromZ']);
  inline('nma-dose-response-app/src/meta-analysis/edgington-method.js','computeDLTau2',(f,i)=>f(i.y,i.v));
  inline('nma-dose-response-app/src/meta-analysis/robust-t-distribution.js','DerSimonianLairdie',(f,i)=>f(i.y,i.v).tau2);
  inline('nma-dose-response-app/src/meta-analysis/prediction-intervals.js','computeTau2',(f,i)=>{
    const w=i.v.map(v=>1/v),sw=w.reduce((a,b)=>a+b,0),mu=w.reduce((s,w,j)=>s+w*i.y[j],0)/sw;
    return f(i.y,i.v,mu);
  },['computeQ']);
  inline('nma-dose-response-app/src/core/stat-utils.js','computeDL',(f,i)=>f(i.y,i.v.map(Math.sqrt)).tau2);
  for(const [file,name] of [
    ['nma-dose-response-app/src/meta-analysis/arfis-robust.js','derSimonianLaird'],
    ['nma-dose-response-app/src/meta-analysis/non-normal-random-effects.js','normalREML'],
    ['nma-dose-response-app/src/publication-bias/ipw-adjustment.js','computeRandomEffects'],
  ]) inline(file,name,(f,i)=>f(i.y,i.v).tau2);
  inline('IPD-Meta-Pro/dev/modules/02_01_math-utils.js','fitModelToStudies',
    (f,i)=>f(i.y.map((effect,j)=>({effect,se:Math.sqrt(i.v[j])})),'DL').tau2);
  const method = (file,name,invoke,exact=true) => {
    const lib=functions(root,file);
    if(lib.source.includes('function getCriticalZ('))lib.get('getCriticalZ');
    const receiver=new Proxy({alpha:.05},{get:(o,k)=> k in o ? o[k] : lib.get(k)});
    add(file,name,i=>invoke(lib.get(name).bind(receiver),i,lib),exact);
  };
  method('HTA/src/engine/advancedMeta.js','randomEffects',(f,i)=>f(rows(i),{method:'DL'}).tau2);
  method('HTA/src/engine/editorialRevisions.js','_pool',(f,i)=>f(i.y,i.v).tau2);
  method('HTA/src/engine/frontierMeta.js','_randomEffectsMA',(f,i)=>f(i.y,i.v.map(Math.sqrt)).tau2);
  method('HTA/src/engine/livingHTA.js','_runPooledAnalysis',(f,i)=>f(rows(i)).tau2);
  method('HTA/src/engine/performanceEngine.js','_derSimonianLaird',(f,i)=>f(i.y,i.v).tau2);
  method('HTA/src/engine/advancedEnhancements.js','estimateMuTau',
    (f,i)=>f(i.y.map((effect,j)=>({effect,se:Math.sqrt(i.v[j])})),10,0,100).tau**2,false);
  method('nma-dose-response-app/src/core/unifying-framework.js','fitDerSimonianLaird',
    (f,i)=>f(i.y.map((effect,j)=>({effect,variance:i.v[j]}))).tau2,false);
  for(const file of ['nma-dose-response-app/app.js','nma-dose-response-app/Submission/app.js',
    'nma-dose-response-app/app.min.js','nma-dose-response-app/nma-studio-standalone.html'])
    method(file,'computeDL',(f,i)=>f(i.y,i.v.map(Math.sqrt)).tau2);
  method('nma-dose-response-app/beyond_r_features.js','computeTau2',
    (f,i)=>f(i.y.map((effect,j)=>({effect,se:Math.sqrt(i.v[j])}))));
  method('nma-dose-response-app/beyond_r_part2.js','randomEffects',(f,i)=>f(i.y,i.v.map(Math.sqrt)).tau2);
  method('nma-dose-response-app/rsm_editorial_revisions.js','computePooledEffect',(f,i)=>f(i.y,i.v.map(Math.sqrt)).tau2);
  for(const file of ['nma-dose-response-app/editorial_improvements.js',
    'nma-dose-response-app/e156-submission/assets/nma-studio-standalone.html']) {
    const lib=functions(root,file),fn=lib.get('derSimonianLaird');
    add(file,'derSimonianLaird',i=>fn.call({y:i.y,v:i.v,n:i.y.length}));
  }
  inline('nma-dose-response-app/src/imputation/meta-imputation-balanced.js','fitNMAComplete',
    (f,i)=>f(i.y.map((effect,j)=>({effect,variance:i.v[j]})),['A','B']).tau2);
  inline('nma-dose-response-app/src/network-meta-analysis/bayesian-outlier-detection.js','fitStandardNMA',
    (f,i)=>f(i.y.map((mean,j)=>({arms:[{mean,se:Math.sqrt(i.v[j]/2)},{mean:0,se:Math.sqrt(i.v[j]/2)}]})),['A','B'],'continuous').tau2);
  inline('rare-events-glmm/index.html','ivPoolWithCC',(f,i)=>f(i.y.map((y,j)=>{
    const a=2*(1+Math.exp(y))/i.v[j],b=2*(1+Math.exp(-y))/i.v[j],c=4/i.v[j];
    return {events_T:a,n_T:a+b,events_C:c,n_C:2*c};
  })).tau2);
  for(const file of ['Pairwiseai/TruthCert-Fast.html','Pairwiseai/e156-submission/assets/TruthCert-Fast.html'])
    inline(file,'runMetaAnalysisSync',(f,i)=>f(rows(i)).tau2);
  inline('Pairwiseai/expert_upgrade_additions.js','tcTau2DL',(f,i)=>f(i.y,i.v));
  // estimateTau2 (network-meta-analysis module) is not in the shipped page: the old module carried a function the page never had, so there is nothing shipped to probe.
  // The shipped page keeps these in separate scripts, so the functions reach MetaAnalysis / AlmTail as globals; build them the way the page does.
  const ipdGlobals=()=>{
    const context=vm.createContext({Math,Number,Array,Object,console,window:{},AlmTail:module('shared/upper-tail.js')});
    for(const source of ['IPD-Meta-Pro/dev/modules/02_06_stats.js','IPD-Meta-Pro/dev/modules/02_07_confidence-utils.js','IPD-Meta-Pro/dev/modules/02_08_meta-analysis.js'])
      vm.runInContext(fs.readFileSync(path.join(root,source),'utf8'),context);
    return {MetaAnalysis:vm.runInContext('MetaAnalysis',context),AlmTail:module('shared/upper-tail.js')};
  };
  inline('IPD-Meta-Pro/dev/modules/02_22_beyond-r40.js','_estimateTau2REML',(f,i,lib)=>{Object.assign(lib.context,ipdGlobals());return f(rows(i));});
  inline('mapriors/index.html','deriveMAPContinuous',(f,i,lib)=>{
    lib.context.studies=i.y.map((mean,j)=>({mean,sd:Math.sqrt(i.v[j]),n:1}));
    return f(.8,.95).tau2;
  },['moritaESSMixture','normalQuantile','normalPDF'],false);
  for(const file of [...new Set(manifest.filter(c=>c.file.startsWith('Pairwiseai/')).map(c=>c.file))]) {
    if(out.some(p=>p.file===file))continue;
    if(fs.readFileSync(path.join(root,file),'utf8').includes('function estimateTau2_DL('))
      inline(file,'estimateTau2_DL',(f,i)=>f(i.y,i.v).tau2,fs.readFileSync(path.join(root,file),'utf8').includes('function pairwiseDLCoefficient(')?['sum','pairwiseDLCoefficient']:['sum']);
  }

  // Native count-table interfaces use opposite 2x2 tables with equal variances;
  // the dominant case multiplies every cell in the first table by 1e15
  // (counts and totals stay within the native safe-integer input contract).
  const cells=i=>i.y.map((_,j)=>{const scale=j===0&&i.v[0]<1?1e15:1;
    return (j===0?[3,1,1,3]:[1,3,3,1]).map(x=>x*scale);});
  add('dta-sroc/uni-panel.js','pool DSL',i=>module('dta-sroc/uni-panel.js').pool(
    cells(i).map(([TP,FN,FP,TN])=>({TP,FN,FP,TN})),{method:'DSL',control:'none'}).tau2,false);
  add('mh-peto/random-effects.js','fit DL',i=>module('mh-peto/random-effects.js').fit(
    cells(i).map(([a,b,c,d])=>({e1:a,n1:a+b,e2:c,n2:c+d})),{method:'DL',sm:'OR'}).tau2,false);
  add('proportion-ma/single-arm.js','fit DL MRAW',i=>module('proportion-ma/single-arm.js').fit(
    i.y.map((mean,j)=>({mean,sd:Math.sqrt(4*i.v[j]),n:4})),{sm:'MRAW',tau:'DL'}).tau2);
  add('nma-survival-nph/parity-b3.js','generic',i=>module('nma-survival-nph/parity-b3.js').generic(
    i.y.map((TE,j)=>({TE,seTE:Math.sqrt(i.v[j])}))).tau2);
  inline('multilevel-ma/index.html','fit',(f,i,lib)=>{
    lib.context.window={};const result=f(i.y.map((te,j)=>({te,se:Math.sqrt(i.v[j]),study:'test-'+j})));
    return result.tau2_study+result.tau2_within;
  },[],false);


  add('shared/copas-core.js','metaforDL',i=>module('shared/copas-core.js').metaforDL(i.y,i.v.map(Math.sqrt)).tau2,false);
  add('mh-peto/person-time.js','fit DL',i=>module('mh-peto/person-time.js').fit(
    cells(i).map(([e1,t1,e2,t2])=>({e1,t1,e2,t2})),{sm:'IRR',method:'Inverse',tau:'DL'}).tau2,false);
  add('shared/multi-outcome-ma.js','fitBivariate',i=>module('shared/multi-outcome-ma.js').fitBivariate(
    i.y.map((y,j)=>({y:[y,y],se:[Math.sqrt(i.v[j]),Math.sqrt(i.v[j])]}))).tau[0]**2,false);
  inline('nma-inconsistency/net-impact.js','pool',(f,i,lib)=>{
    lib.context.Z975=1.959963984540054;
    return f(i.y,i.v,'DL',module('shared/upper-tail.js').pchisqUpper).tau2;
  });
  inline('IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js','aggregateFederatedResults',(f,i,lib)=>{
    lib.context.jStat={normal:{cdf:module('shared/copas-core.js').pnorm}};
    Object.assign(lib.context,ipdGlobals());
    return f(i.y.map((effect,j)=>({effect,se:Math.sqrt(i.v[j])})),{}).heterogeneity.tau2;
  });
  {
    const file='HTA/src/engine/performanceWrapper.js',lib=functions(root,file);
    lib.context.memoryPool=null;
    lib.context.AlmTail=module('shared/upper-tail.js');
    lib.context.FastMath=new Proxy({},{get:(_,k)=>lib.get(k)});
    const receiver=new Proxy({},{get:(_,k)=>lib.get(k)});
    add(file,'derSimonianLaird',i=>lib.get('derSimonianLaird').call(receiver,i.y,i.v,{hksj:false}).tau2);
  }
  for(const [file,name]of [['nma-dose-response-app/beyond_r_comprehensive.js','modelRE'],
    ['nma-dose-response-app/rsm_editorial_v2.js','optimize']]) {
    const lib=functions(root,file);
    add(file,name,i=>{
      const state={effects:i.y,ses:i.v.map(Math.sqrt),n:i.y.length,priorMu:{mean:0,sd:10},priorTau:{shape:1,scale:1}};
      const receiver=new Proxy(state,{get:(o,k)=>k in o?o[k]:lib.get(k)});
      return lib.get(name).call(receiver).tau2;
    },name==='modelRE');
  }


  {
    const file='IPD-Meta-Pro/dev/modules/02_08_meta-analysis.js';
    const context=vm.createContext({Math,Number,Array,Object,console,window:{},AlmTail:module('shared/upper-tail.js')});
    for(const source of ['IPD-Meta-Pro/dev/modules/02_06_stats.js','IPD-Meta-Pro/dev/modules/02_07_confidence-utils.js',file])
      vm.runInContext(fs.readFileSync(path.join(root,source),'utf8'),context);
    const engine=vm.runInContext('MetaAnalysis',context);
    add(file,'randomEffectsDL',i=>engine.randomEffectsDL(i.y,i.v).tau2);
  }
  add('nma/netmetabin-panel.js','directMH DL',i=>{
    const m=module('nma/netmetabin-panel.js'),arms=cells(i).flatMap(([a,b,c,d],j)=>[
      {study:'test-'+j,treat:'A',event:a,n:a+b},{study:'test-'+j,treat:'B',event:c,n:c+d}]);
    return m.directMH(m.prepare(arms,{}))[0].tau2;
  },false);


  inline('nma-pro-v2/nma-pro-v8.0.html','analyzeExchangeable',(f,i,lib)=>{
    lib.context.AppState={confLevel:.95};
    lib.context.Stats={qnorm:module('shared/copas-core.js').qnorm};
    const classMap=new Map(i.y.map((_,j)=>['T'+j,'test-class']));
    const pairwise=i.y.map((effect,j)=>({t1:'T'+j,t2:'ref',effect,se:Math.sqrt(i.v[j])}));
    return f(null,{pairwise},classMap,'ref').classResults[0].tauWithin**2;
  },['getCritVal']);

  const hta='HTA/src/engine/metaMethods.js';
  for (const name of ['estimateTauDL','estimateTauEB']) add(hta,name,i=>{
    const w=i.v.map(v=>1/v),sw=w.reduce((a,b)=>a+b,0),sw2=w.reduce((a,b)=>a+b*b,0);
    const mu=w.reduce((s,w,j)=>s+w*i.y[j],0)/sw,Q=w.reduce((s,w,j)=>s+w*(i.y[j]-mu)**2,0);
    return module(hta).MetaAnalysisMethods.prototype[name](Q,i.y.length-1,sw,sw2,w);
  });
  add(hta,'calculatePooledEffect',i=>new (module(hta).MetaAnalysisMethods)({method:'DL',autoHKSJ:false})
    .calculatePooledEffect(i.y.map((effect,j)=>({effect,se:Math.sqrt(i.v[j])}))).heterogeneity.tauSquared);
  for(const p of out) {
    if(p.file==='dta-sroc/uni-panel.js')p.singleRefusal=/Pooling needs at least 2/;
    if(p.file==='quantile-ma/pool-medians.js')p.singleRefusal=/jackknife variance needs at least two/;
    if(p.file==='gosh/index.html')p.singleOmitted=true;
    if(['mh-peto/random-effects.js','proportion-ma/single-arm.js'].includes(p.file))p.singleNaN=true;
    if(p.file==='shared/multi-outcome-ma.js')p.singleFiniteOnly=true;
    if(p.file==='nma/netmetabin-panel.js'){p.singleNaN=true;p.nativeCounts=true;}
    if(p.file==='mh-peto/person-time.js'){p.singleNaN=true;p.nativeCounts=true;}
    if(['nma-survival-nph/parity-b3.js','nma-inconsistency/net-impact.js'].includes(p.file))p.singleNull=true;
    if(['mh-peto/random-effects.js','dta-sroc/uni-panel.js'].includes(p.file))p.nativeCounts=true;
  }
  return out;
}
