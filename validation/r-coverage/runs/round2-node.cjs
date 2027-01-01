'use strict';
// Offline engine transport. Every numerical function is loaded from the page's
// own scripts; the DOM below is inert and is NOT credited as a browser/UI test.
const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');
const ROOT=path.resolve(__dirname,'../../..');
const configs={
 'rve-meta':['rve','CORR','generic'],
 'multivariate-ma':['multivariate-ma','REML','generic'],
 'prediction-model-ma':['prediction-model','DL','generic'],
 'fragility':['fragility','DL','binary'],
 'beta-binomial-ma':['beta-binomial-ma','BB','binary'],
 'rate-glmm':['rate-glmm','IRLN','rate'],
 'cross-design':['cross-design','DL','generic'],
 'dose-response-ma':['dose-response','REML','generic'],
 'gosh':['inline:pool','DL','generic'],
 'meta-regression':['inline:fit','FE-regression','generic'],
 'proportion-ma':['inline:pool,logitTransform','DL','proportion'],
 'multilevel-ma':['multilevel-reml','REML','generic'],
 'everything-model':['everything-model','ML','generic'],
 'gosh-metareg':['inline:wls','DL-regression','generic'],
 'crossed-ma':['crossed-ma','REML','generic'],
 'heterogeneity':['inline:computeAll','PM','generic'],
 'correlation-ma':['ma-core','DL','correlation'],
 'multiplicative-ma':['uwls','UWLS','generic'],
 'multivariate-outcomes':['multivariate-outcomes','REML','generic'],
 'spec-collapse':['spec-collapse','DL','generic'],
 'prediction-interval-ma':['pima','HTS','generic'],
 'exact-rare-events':['gmeta-exact','EXACT','binary'],
 'mh-peto':['inline:mhOR','MH','binary'],
 'quantile-ma':['quantile-ma-v1','DL','generic'],
 'missing-outcome-ma':['missing-outcome','DL','binary'],
 'influence':['inline:pool','REML','generic'],
 'vibration-of-effects':['vibration-of-effects','DL','generic'],
 'dta-sroc':['dta-bivariate','reml','dta'],
 'dta-glmm':['dta-glmm','GLMM','dta'],
 'hsroc':['dta-bivariate','reml','dta']
};
function fixtures(type){
 const old=require('./fixtures.cjs').inputs().cases;
 if(type==='generic')return old.filter(c=>c.y&&!c.pages&&!['dominant_three','missing_four'].includes(c.id));
 if(type==='correlation'){
  // Fisher-z accepts |r|<1 and n>3: vi=1/(n-3) cannot reach 1e10.
  return fixtures('generic').filter(c=>!c.classes.includes('huge_variances')).map(c=>{
   const y=c.id==='dominant'?[0,0.8]:c.y.map(v=>v===null?null:Math.tanh(v));
   return {...c,correlation:y,n:c.v.map(v=>v===null?null:3+1/v),y:y.map(v=>v===null?null:Math.atanh(v))};
  });
 }
 const b=[[2,20,5,20],[12,30,3,30],[8,40,26,40],[15,50,12,50],[23,60,36,60]];
 const c=(id,rows,classes)=>({id,rows,classes,type});
 let out=[c('ordinary',b,['mixed_sign']),c('one',b.slice(0,1),['one_study']),c('two',b.slice(0,2),['two_studies','mixed_sign']),
 c('tiny',[[39999900000,80000000000,40000000000,80000000000],[40000000000,80000000000,40000000000,80000000000],[40000100000,80000000000,40000000000,80000000000]],['tiny_variances','mixed_sign']),
 c('zero_cell',[[0,20,5,20],...b.slice(1)],['zero_cells','mixed_sign']),
 c('all_zero',b.map(r=>[0,r[1],0,r[3]]),['all_zero_or_one']),c('all_one',b.map(r=>[r[1],r[1],r[3],r[3]]),['all_zero_or_one']),
 c('identical',Array.from({length:4},()=>b[0]),['identical_studies']),c('large1000',Array.from({length:1000},(_,i)=>b[i%3]),['large_k','mixed_sign']),
 c('missing_effect',[[null,20,5,20],...b.slice(1)],['missing_values']),c('dominant',[[200000000000,2000000000000,500000000000,2000000000000],...b.slice(1)],['dominant_weight','mixed_sign'])];
 if(type==='rate')out=out.filter(c=>c.id!=='all_one').map(c=>({...c,rows:c.rows.map((r,i)=>[r[0],r[1]/(c.id!=='identical'&&i%2?4:1)])}));
 if(type==='proportion')out=out.map(c=>({...c,rows:c.rows.map((r,i)=>[!['tiny','identical','all_zero','all_one'].includes(c.id)&&i%5===1?Math.floor(.8*r[1]):r[0],r[1]])}));
 if(type==='dta')out.find(c=>c.id==='tiny').rows.push([40000050000,80000000000,39999950000,80000000000]);
 if(type==='dta')out=out.map(c=>({...c,rows:c.rows.map(r=>[r[0],r[1]-r[0],r[2],r[3]-r[2]])}));
 return out;
}
function inert(){let o;const f=()=>o;o=new Proxy(f,{get:(_,k)=>k==='then'?undefined:k===Symbol.iterator?function*(){}:k===Symbol.toPrimitive?()=>0:['value','textContent','innerHTML'].includes(k)?'':k==='length'?0:o,set:()=>true,apply:()=>o});return o;}
function loadEngine(page){
 const [engine]=configs[page],sources={},html=fs.readFileSync(path.join(ROOT,page,'index.html'),'utf8');
 const sandbox={console:{log(){},warn(){},error(){}},setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},document:inert(),navigator:{},localStorage:inert(),location:{search:'',hash:'',protocol:'file:'},URLSearchParams,TextEncoder,TextDecoder,performance:{now:()=>0},addEventListener(){},dispatchEvent(){},CustomEvent:function(){},MutationObserver:function(){this.observe=()=>{}},Chart:inert(),alm:inert()};
 sandbox.window=sandbox;sandbox.globalThis=sandbox;const context=vm.createContext(sandbox);
 function read(file){const bytes=fs.readFileSync(path.join(ROOT,file));sources[file]=crypto.createHash('sha256').update(bytes.toString('utf8').replace(/\r\n/g,'\n')).digest('hex');return bytes.toString('utf8');}
 read(page+'/index.html');
 function script(file){vm.runInContext(read(file),context,{filename:file,timeout:10000});}
 const deps=['stats-qt','ma-core','rve-eigen','rate-glmm','trimfill','pima'];
 // Load only dependencies actually declared by this page, plus a selected module's
 // own local dependencies. No downloads or synthetic replacement implementations.
 for(const dep of deps)if(html.includes('/'+dep+'.js'))script('shared/'+dep+'.js');
 let startupError=null;
 if(engine.startsWith('inline:')){
  const names=engine.slice(7).split(',');
  const tags=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  const tag=tags.find(m=>!m[1].includes('src=')&&m[2].includes('function '+names[0]+'('));
  if(!tag)throw Error('Cannot locate actual inline engine '+page);
  let source=tag[2];const marker=source.match(/\(function\s*\([^)]*\)\s*\{/);
  const expose='globalThis.__api={'+names.join(',')+'};';
  if(marker){const at=marker.index+marker[0].length;source=source.slice(0,at)+expose+source.slice(at);}else source+='\n'+expose;
  try{vm.runInContext(source,context,{filename:page+'/index.html:inline',timeout:10000});}catch(e){startupError=e.message;}
  if(!context.__api)throw Error('Inline export failed: '+startupError);
 }else{
  if(!html.includes('/'+engine+'.js'))throw Error('Engine not loaded by page: '+engine);
  if(!deps.includes(engine))script('shared/'+engine+'.js');
 }
 return {context,sources,startupError};
}
function execute(page,c,loaded){
 const C=loaded.context;C.fixture=c;
 const code=`(()=>{const c=fixture, y=(c.y||[]).map(x=>x===null?NaN:x), v=(c.v||[]).map(x=>x===null?NaN:x), se=v.map(Math.sqrt);
 const rows=y.map((yi,i)=>({yi,vi:v[i],est:yi,te:yi,se:se[i],v:v[i],y:yi,x:i%2,mod:i%2,label:'synthetic-'+i,study:'s'+i,cluster:'s'+i,X:[1],outcome:'outcome',time:'time',rob:'low'}));
 const b=c.rows||[];let raw,fit,normalized={};
 switch(${JSON.stringify(page)}){
 case 'rve-meta':raw=AlmRVE.fitCORR(rows,{rho:0.8});normalized={mu:raw.beta[0],se:raw.se_robust[0],tau2:raw.tau2};break;
 case 'multivariate-ma':raw=AlmMultivariate.fitUnivariate(y,v,{method:'REML'});fit=raw;break;
 case 'prediction-model-ma':raw=AlmPredictionModel.pool(y,se,{method:'DL',test:'z'});normalized={mu:raw.b,se:raw.se,tau2:raw.tau2};break;
 case 'fragility':raw=AlmFragility.fragility(b.map(r=>({e1:r[0],n1:r[1],e0:r[2],n0:r[3]})),{measure:'OR',convention:'mh-peto-v1'});normalized={mu:raw.pooled.est,lo:raw.pooled.lo,hi:raw.pooled.hi};break;
 case 'beta-binomial-ma':raw=AlmBetaBinomialMA.fit(b.map((r,i)=>({label:'s'+i,events_T:r[0],n_T:r[1],events_C:r[2],n_C:r[3]})),{profile:false});normalized={mu:raw.theta,se:raw.se_theta,rho:raw.rho};break;
 case 'rate-glmm':raw=AlmRateGlmm.single(b.map(r=>r[0]),b.map(r=>r[1]),{nAGQ:7});normalized={mu:raw.estimate,se:raw.se,tau2:raw.tau2};break;
 case 'cross-design':raw=AlmCrossDesign.fit_naive(rows.map(r=>({...r,design:'RCT'})));normalized={mu:raw.mu,se:raw.sePost,tau2:raw.tau2};break;
 case 'dose-response-ma':raw=AlmDoseResponse.fitDR(rows.map(r=>({id:r.study,rows:[{dose:0,logrr:0,se:0,cases:10,n:100},{dose:1,logrr:r.yi,se:r.se,cases:10,n:100}]})),{model:'linear',covariance:'indep',proc:'2stage',method:'reml'});normalized={mu:raw.coef?.[0],se:raw.vcov?Math.sqrt(raw.vcov[0][0]):undefined,tau2:raw.Psi?.[0]?.[0]};break;
 case 'gosh':raw=__api.pool(rows,'RE');fit=raw;break;
 case 'meta-regression':raw=__api.fit(rows,0);normalized=raw?{mu:raw.b0,slope:raw.b1}:{};break;
 case 'proportion-ma':raw=__api.pool(b.map(r=>__api.logitTransform(r[0],r[1])),'DL');normalized={mu:raw.mu_re,se:raw.seRE,tau2:raw.tau2};break;
 case 'multilevel-ma':raw=AlmMultilevelREML.fit(rows);normalized={mu:raw.mu,se:raw.se,tau2:raw.sigma2Within+raw.sigma2Between};break;
 case 'everything-model':raw=AlmEverythingModel.fit(rows,{biasScale:0});normalized={mu:raw.mu?.outcome?.estimate,se:raw.mu?.outcome?.se,tau2:raw.tau2_delta};break;
 case 'gosh-metareg':raw=__api.wls(rows);normalized=raw?{mu:raw.b0,slope:raw.b1,seSlope:raw.seB1,tau2:raw.tau2}:{};break;
 case 'crossed-ma':raw=AlmCrossedMa.fit({yi:y,vi:v,columns:{study:rows.map(r=>r.study)},terms:['study'],method:'REML',profile:false});normalized={mu:raw.beta?.[0],se:raw.se?.[0],tau2:raw.sigma2?.[0]};break;
 case 'heterogeneity':raw=__api.computeAll(rows,'pm');fit=raw.sum;normalized={tau2:raw.tau2};break;
 case 'correlation-ma':raw=AlmMaCore.pool(c.correlation.map(r=>r===null?NaN:Math.atanh(r)),c.n.map(n=>n===null?NaN:1/(n-3)),{method:'DL'});fit=raw;break;
 case 'multiplicative-ma':raw=AlmUWLS.uwls(y,v);fit=raw;break;
 case 'multivariate-outcomes':raw=AlmMultivariateOutcomes.fit({outcomes:['a','b'],studies:rows.map((r,i)=>({label:r.label,y:[r.yi,-r.yi],S:[[r.vi,0],[0,r.vi]]}))},{method:'REML',profile:false});normalized={mu:raw.mu?.[0],se:raw.vcov?Math.sqrt(raw.vcov[0][0]):undefined};break;
 case 'spec-collapse':raw=AlmSpecCollapse.analyze(rows);fit=raw.specs[0];normalized={mu:fit.theta,se:Math.sqrt(fit.var)};fit=null;break;
 case 'prediction-interval-ma':raw=AlmPima.pima(y,se,{method:'HTS'});normalized={mu:raw.muhat,se:Math.sqrt(raw.vmuhat),tau2:raw.tau2h};break;
 case 'exact-rare-events':raw=AlmGmetaExact.exact1(b.map(r=>r[0]),b.map(r=>r[1]),b.map(r=>r[2]),b.map(r=>r[3]),{midp:true});normalized={mu:raw.mean};break;
 case 'mh-peto':raw=__api.mhOR(b.map(r=>({e1:r[0],n1:r[1],e2:r[2],n2:r[3]})));normalized=raw?{mu:raw.logEst,se:raw.seLog}:{};break;
 case 'quantile-ma':raw=AlmQuantileMA.analyze({quantiles:[.25,.75],studies:rows.map(r=>({label:r.label,est:[r.yi,r.yi],se:[r.se,r.se]}))});fit=raw.profile?.[0];if(fit)normalized={mu:fit.est,se:fit.se,tau2:fit.tau2};fit=null;break;
 case 'missing-outcome-ma':raw=AlmMissingOutcome.availableCase(b.map((r,i)=>({label:'s'+i,ee:r[0],ne:r[1],me:0,ec:r[2],nc:r[3],mc:0})),{sm:'OR',tau2Method:'DL'});fit=raw.random;if(fit)normalized={mu:fit.te};break;
 case 'influence':raw=__api.pool(rows);normalized={mu:raw.mu,se:raw.seMu,tau2:raw.tau2};break;
 case 'vibration-of-effects':raw=AlmVoE.run({type:'generic',tagColumns:[],rows:rows.map(r=>({study:r.study,yi:r.yi,vi:r.vi,tags:{}}))},{models:['RE'],tau2:['DL'],ci:['wald'],scale:'difference'});fit=raw.specs?.[0];if(fit)normalized={mu:fit.estimate,se:fit.se,tau2:fit.tau2};fit=null;break;
 case 'dta-sroc':case 'hsroc':raw=AlmDTABivariate.fit(b.map((r,i)=>({label:'s'+i,tp:r[0],fn:r[1],fp:r[2],tn:r[3]})),{method:'reml',correctionControl:'all'});normalized={mu:raw.coef?.[0],mu2:raw.coef?.[1]};break;
 case 'dta-glmm':raw=AlmDtaGlmm.fit(b.map((r,i)=>({label:'s'+i,tp:r[0],fn:r[1],fp:r[2],tn:r[3]})));normalized={mu:raw.par?.muA,mu2:raw.par?.muB};break;
 }
 if(fit)for(const f of ['mu','se','tau2'])if(Object.hasOwn(fit,f))normalized[f]=fit[f];
 return {raw,normalized,error:raw?.error||(!raw?'engine returned no fit':null)};
})()`;
 try{return vm.runInContext(code,C,{timeout:20000});}catch(e){return {error:e.message,normalized:{}};}
}
function casesFor(page){
 const cases=fixtures(configs[page][2]);
 if(page==='prediction-interval-ma')cases.push({...require('./fixtures.cjs').inputs().cases.find(c=>c.id==='dominant_three')});
 return cases;
}
function main(){
 const [page,out,only]=process.argv.slice(2);if(!configs[page])throw Error('Unknown page '+page);
 const loaded=loadEngine(page),cases=casesFor(page).filter(c=>!only||c.id===only),results=[];
 fs.mkdirSync(out,{recursive:true});
 for(const c of cases){const result=execute(page,c,loaded);results.push({page,case:c.id,classes:c.classes,input:c,method:configs[page][1],...result});fs.writeFileSync(path.join(out,page+'-page.json'),JSON.stringify({page,sources:loaded.sources,startupError:loaded.startupError,transport:'Node vm; unchanged page engine, inert DOM; no UI coverage',results},(_,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v,2)+'\n');console.log(page,c.id,result.error||'executed');}
}
module.exports={configs,fixtures,casesFor,loadEngine,execute};if(require.main===module)main();
