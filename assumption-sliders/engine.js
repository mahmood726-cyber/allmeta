/* Adapters only: every statistical fit delegates to an existing shared engine.
 * Numerical search brackets each signed target independently; no monotonicity assumption.
 * A finite scan cannot rule out crossings inside one unbracketed grid cell. */
(function(root){
 'use strict';
 const node=typeof module!=='undefined'&&module.exports;
 const dep=(name,file)=>node?require('../shared/'+file+'.js'):root[name];
 const A=dep('AlmAnalyse','analyse-my-data'),C=dep('AlmMaCore','ma-core');
 dep('AlmStats','stats-qt');
 const P=dep('AlmPriorSens','prior-sensitivity'),B=dep('AlmPubBiasSens','pubbias-sensitivity'),
 R=dep('AlmLivingRoB','living-rob-pool'),M=dep('AlmMissingOutcome','missing-outcome'),
 F=dep('AlmFragility','fragility'),V=dep('AlmRVE','rve');
 const METHODS=['REML','DL','PM','ML','HE','HS','SJ'];
 const HK=['Wald (z)','Knapp–Hartung','Knapp–Hartung with variance floor'];
 function need(ok,msg){if(!ok)throw new Error(msg);}
 function finiteFit(f){need(f&&[f.mu,f.lo,f.hi].every(Number.isFinite)&&f.lo<=f.hi,'The engine cannot estimate a finite interval for these settings.');return f;}
 function fromCore(f){return finiteFit({mu:f.mu,lo:f.ciLo,hi:f.ciHi,k:f.k,tau2:f.tau2});}
 function parse(text){
  const table=A.parseTable(text),det=A.detect(table);
  need(det.type,(det.reasons||['Unrecognised input']).join(' '));
  need(!['network','dta','dose-response'].includes(det.type),'Use a pairwise analysis with study effects and SEs, or binary arms.');
  need(det.type!=='proportion','Single-group proportions have no “no effect” value, so there is no conclusion to tip. Use the proportion page.');
  const findings=A.validate(table,det),bad=findings.filter(x=>x.severity==='error');
  need(!bad.length,bad.map(x=>x.code==='TOO_FEW'?'At least 2 studies are required (k < 2 cannot be pooled here).':x.msg||x.message||x.text||x.code).join(' '));
  const fx=A.toEffects(table,det,{});
  need(!fx.dropped.length,'Every row must have a finite effect and a positive SE. Invalid rows are not silently dropped.');
  need(fx.studies.length>=2,'At least 2 studies are required (k < 2 cannot be pooled here).');
  need(fx.studies.every(s=>s.vi>0&&Number.isFinite(s.vi)),'Every SE must be positive and its squared variance finite.');
  const col=name=>table.headers.findIndex(h=>h.trim().toLowerCase()===name);
  const extra=(name)=>col(name)<0?null:table.rows.map(r=>r[col(name)].trim());
  const rob=extra('rob'),cluster=extra('cluster'),me=extra('me'),mc=extra('mc');
  if(rob)need(rob.every(x=>R.isKnownRob(x)),'Every rob value must be a known rating: low, some, high, etc.; missing ratings are not assumed low.');
  if(cluster)need(cluster.every(Boolean)&&new Set(cluster).size>=2,'At least two nonempty study cluster IDs are required.');
  let binary=null,missing=null;
  if(det.type==='binary'){
   const m=det.mapping;
   binary=table.rows.map((r,i)=>({label:fx.studies[i].label,e1:+r[m.ev1],n1:+r[m.n1],e0:+r[m.ev0],n0:+r[m.n0]}));
   need(binary.every(s=>[s.e1,s.n1,s.e0,s.n0].every(Number.isInteger)),'Binary arms need integer participant/event counts.');
   need(binary.some(s=>!(s.e1===0&&s.e0===0)&&!(s.e1===s.n1&&s.e0===s.n0)),'All studies have no events in either arm, or only events in both: no pooled relative effect can be estimated.');
   if(me||mc){need(me&&mc,'Supply both me and mc: missing participants in each arm.');
    need([...me,...mc].every(x=>x!==''&&Number.isInteger(+x)&&+x>=0),'Missing counts me and mc must be nonnegative integers.');
    missing=binary.map((s,i)=>({label:s.label,ee:s.e1,ne:s.n1,ec:s.e0,nc:s.n0,me:+me[i],mc:+mc[i]}));
   }
  }
  return {...fx,table,det,findings,rob,cluster,binary,missing};
 }
 function model(data,settings={}){
  let method=settings.method||'REML',hk=settings.hk||0;
  const favorPositive=settings.favorPositive!==false;
  need(METHODS.includes(method)&&[0,1,2].includes(hk),'Unknown pooling setting.');
  const y=data.studies.map(s=>s.yi),v=data.studies.map(s=>s.vi),k=y.length;
  const pool=(yy=y,vv=v,mm=method,hh=hk)=>fromCore(C.pool(yy,vv,{method:mm,knha:hh>0,knhaFloor:hh===2}));
  const controls=[];
  function add(id,label,min,max,value,note,disabled,values){const d={id,label,min,max,value,note,disabled:disabled||'',values};controls.push(d);return d;}
  add('method','Between-study variance method',0,METHODS.length-1,METHODS.indexOf(method),'Shared ma-core; each choice is compared with the reference method.',null,METHODS);
  add('hk','Interval choice',0,2,hk,'Shared ma-core; the unfloored HK interval can be narrower than Wald.',null,HK);
  add('prior','Half-normal prior scale on tau',.001,2,.5,'Shared prior-sensitivity: flat prior on the pooled effect; 95% credible interval. This is a separate Bayesian fit.');
  add('rho','Within-study correlation (rho)',0,1,.8,'Shared rve: intercept-only CORR model, CR2 small-sample interval. cluster identifies repeated outcomes in a study.',!data.cluster?'Needs a cluster column identifying studies with multiple effects.':new Set(data.cluster).size===k?'No repeated cluster IDs: correlation is not identified here.':'');
  add('selection','Publication selection ratio',1,50,1,'Shared pubbias-sensitivity: affirmative '+(favorPositive?'positive':'negative')+' results are eta times as likely to be published; fixed-effect weighting with normal interval. Separate model, not a Copas fit.');
  add('rob','RoB weight-discount scale',0,1.9,0,'Shared living-rob-pool: PM tau²; weights multiplied by 1 − scale × rating discount (low 0, some .25, high .5). A heuristic, not removal of causal bias.',!data.rob?'Needs a rob column; unknown ratings are refused.':'');
  add('imorE','Missing-outcome odds ratio: treatment',.05,20,1,'Shared missing-outcome: IMOR treatment; control IMOR stays 1. n1/n0 count observed outcomes; me/mc count additional missing participants. Standard zero-cell rule.',!data.missing?'Needs binary arms plus me and mc missing-count columns.':'');
  add('imorC','Missing-outcome odds ratio: control',.05,20,1,'Shared missing-outcome: IMOR control; treatment IMOR stays 1. Each curve varies one arm only.',!data.missing?'Needs binary arms plus me and mc missing-count columns.':'');
  add('correction','Zero-cell continuity correction',.001,1,.5,'Shared Analyse-my-data escalc: add this amount to all four cells only in a study with a zero cell. Double-zero studies retained. OR on log scale.',!data.binary?'Needs binary event counts and arm totals.':!data.studies.some(s=>s.zero)?'There are no zero cells; this assumption does not change these data.':'');
  add('leave','Leave out one study',0,k,0,'0 = include all; each other position excludes that input row. Comparisons are against the full pool, not cumulative removal.',k<3?'Cannot leave one out with k = 2: at least two studies must remain.':'',['All studies',...data.studies.map((s,i)=>`Omit ${i+1}: ${s.label}`)]);
  add('influence','Leave out the most influential study',0,1,0,'Influence = largest absolute change in the pooled estimate among single-row omissions. Ties use input order.',k<3?'Cannot leave one out with k = 2.':'',['All studies','Omit most influential']);
  add('events','Event-status changes (greedy path)',0,0,0,'Shared fragility: DL, Wald, OR, correction 0.5; one event-status change per step. Path stops at its first significance flip. Count is an upper bound on the minimum.',!data.binary?'Needs binary event counts and arm totals.':'Calculate the greedy event path first.');
  // Ordinary independent-row curves are not valid for repeated outcomes.
  if(data.cluster&&new Set(data.cluster).size<k)controls.forEach(d=>{if(d.id!=='rho')d.disabled='Repeated outcomes: use the rho model. Independent-row pooling would count correlated outcomes as independent studies.';});
  let path=null,fragility=null,influential=null;
  function omit(i){return pool(y.filter((_,j)=>j!==i),v.filter((_,j)=>j!==i));}
  function influence(){if(influential===null){const baseline=pool().mu;influential=0;let best=-1;for(let i=0;i<k;i++){const delta=Math.abs(omit(i).mu-baseline);if(delta>best){best=delta;influential=i;}}}return influential;}
  function evaluate(id,x){
   const d=controls.find(z=>z.id===id);need(d,'Unknown assumption.');need(!d.disabled,d.disabled);
   need(Number.isFinite(x)&&x>=d.min&&x<=d.max&&(!d.values||Number.isInteger(x)),'Value is outside the allowed slider range.');
   let f;
   if(id==='method')f=pool(y,v,METHODS[x]);
   if(id==='hk')f=pool(y,v,method,x);
   if(id==='prior'){const q=P.fit(y,v,{family:'halfNormal',scale:x});need(q.ok,q.error);f={mu:q.mean,lo:q.lo,hi:q.hi,k,interval:'CrI'};}
   if(id==='selection'){const q=B.meta({yi:y,vi:v,selectionRatio:x,modelType:'fixed',small:false,favorPositive}).stats;f={mu:q.estimate,lo:q.ciLower,hi:q.ciUpper,k};}
   if(id==='rho'){
    const rows=y.map((yi,i)=>({yi,vi:v[i],cluster:data.cluster[i],X:[1]}));
    const fit=V.fitCORR(rows,{rho:x,small:true}),q=V.summary(fit)[0];
    f={mu:q.estimate,lo:q.ci_lo,hi:q.ci_hi,k:new Set(data.cluster).size};
   }
   if(id==='rob'){
    // Undated ratings supplied by the user are current categorical ratings, never invented study dates.
    // Use the engine's date-independent -Infinity eligibility and a constant internal snapshot index.
    const rows=y.map((yi,i)=>({yi,vi:v[i],rob_history:[{date:'1970-01-01',rob:data.rob[i]}]}));
    const q=R._poolSnapshot(rows,'1970-01-01',{biasScale:x});f={mu:q.mu,lo:q.ci_lo,hi:q.ci_hi,k:q.k};
   }
   if(id==='imorE'||id==='imorC'){
    const q=M.analyse(data.missing,{method:'IMOR',sm:'OR',imorE:id==='imorE'?x:1,imorC:id==='imorC'?x:1,incr:'standard',tau2Method:method,hk:hk>0});
    need(q.k===k&&!q.kExcluded,'Missing-outcome model could not use every study.');
    need(hk!==2,'The IMOR engine has no floored HK option; choose Wald or ordinary HK.');
    f={mu:q.random.te,lo:q.random.lower,hi:q.random.upper,k:q.k};
   }
   if(id==='correction'){
    const es=data.binary.map(s=>{let cells=[s.e1,s.n1-s.e1,s.e0,s.n0-s.e0];if(cells.includes(0))cells=cells.map(c=>c+x);return A._escalcBinary(...cells,'OR');});
    f=pool(es.map(e=>e.yi),es.map(e=>e.vi));
   }
   if(id==='leave')f=x===0?pool():omit(x-1);
   if(id==='influence'){const i=influence();f=x===0?pool():omit(i);f.omitted=x?data.studies[i].label:null;}
   if(id==='events'){need(path&&Number.isInteger(x),'Calculate the event path first; event changes are integers.');f=path[x];}
   return finiteFit(f);
  }
  function prepareFragility(){
   need(data.binary,'Binary counts are required.');
   fragility=F.fragility(data.binary,{measure:'OR'});
   need(fragility.status!=='computation-limit','The greedy search hit its computation limit; no fragility count is asserted.');
   const s=data.binary.map(r=>({...r}));
   const fit=()=>{const q=F._pool(s.map(r=>r.e1),s.map(r=>r.n1-r.e1),s.map(r=>r.e0),s.map(r=>r.n0-r.e0),'OR',false);return finiteFit({mu:q.mu,lo:q.ciLo,hi:q.ciHi,k});};
   path=[fit()];for(const mod of fragility.modifications||[]){s[mod.study-1][mod.arm==='treatment'?'e1':'e0']+=mod.dir;path.push(fit());}
   const d=controls.find(d=>d.id==='events');d.disabled='';d.max=path.length-1;d.values=path.map((_,i)=>String(i));
   return {FI:fragility.FI,path,modifications:fragility.modifications,dir:fragility.dir};
  }
  return {data,controls,evaluate,prepareFragility,method,hk,influence};
 }
 function state(f,threshold){return [Math.sign(f.mu),f.lo<=0&&f.hi>=0,Math.sign(f.mu-threshold)];}
 async function findTips(evaluate,range,threshold=0,options={}){
  need(Number.isFinite(threshold),'Clinical threshold must be finite, on the analysis scale.');
  const steps=range.steps||256,discrete=!!range.values;
  need(Number.isInteger(steps)&&steps>0&&Number.isFinite(range.min)&&Number.isFinite(range.max)&&range.max>=range.min,'Invalid search range.');
  const xs=discrete?range.values.map((_,i)=>i):Array.from({length:steps+1},(_,i)=>range.min+(range.max-range.min)*i/steps);
  const samples=[],refused=[],points=[];
  function at(x){try{return finiteFit(evaluate(x));}catch(e){refused.push({value:x,reason:e.message});return null;}}
  const targets=[['estimate',f=>f.mu],['interval',f=>f.lo],['interval',f=>f.hi],['clinical',f=>f.mu-threshold]];
  function push(p){if(!points.some(q=>q.kind===p.kind&&Math.abs(q.value-p.value)<=1e-10*Math.max(1,Math.abs(p.value))))points.push(p);}
  // Method and interval choices are compared with the chosen one, omissions with the full pool; only the event path is cumulative.
  const base=range.id==='events'?null:Number.isInteger(range.value)?range.value:0,baseFit=discrete&&base!==null?at(base):null;
  for(let i=0;i<xs.length;i++){
   if(options.cancelled&&options.cancelled())return {status:'cancelled',points:[],refused};
   const againstBase=discrete&&base!==null,x=xs[i],f=againstBase&&i===base?baseFit:at(x);samples.push(f);
   if(f&&(againstBase?i!==base:i)){
    const previous=againstBase?base:i-1,prev=againstBase?baseFit:samples[previous];
    if(prev){
     if(discrete){const a=state(prev,threshold),b=state(f,threshold);['estimate','interval','clinical'].forEach((kind,j)=>{if(a[j]!==b[j])push({kind,value:x,from:xs[previous],before:a[j],after:b[j],label:range.values[i]});});}
     else for(const [kind,g] of targets){
      let l=xs[i-1],h=x,gl=g(prev),gh=g(f);
      if(gl===0&&gh===0)continue;
      if(gl!==0&&gh!==0&&Math.sign(gl)===Math.sign(gh))continue;
      if(gl===0){push({kind,value:l,before:null,after:state(f,threshold),boundary:true});continue;}
      if(gh===0){push({kind,value:h,before:state(prev,threshold),after:null,boundary:true});continue;}
      let valid=true;
      for(let n=0;n<60;n++){
       if(options.cancelled&&options.cancelled())return {status:'cancelled',points:[],refused};
       const mid=(l+h)/2,ff=at(mid);if(!ff){valid=false;break;}const gm=g(ff);
       if(gm===0){l=h=mid;break;}if((gm>0)===(gl>0)){l=mid;gl=gm;}else h=mid;
       if(h-l<=1e-12*Math.max(1e-8,Math.abs(mid)))break;
       if(options.yield)await options.yield();
      }
      if(valid)push({kind,value:(l+h)/2,before:state(prev,threshold),after:state(f,threshold),bracket:[l,h]});
     }
    }
   }
   if(options.yield)await options.yield();
  }
  return {status:refused.length?'incomplete':'complete',points:points.sort((a,b)=>a.value-b.value),refused,steps:xs.length,range:[range.min,range.max],resolution:discrete?'enumerated':(range.max-range.min)/steps};
 }
 const api={parse,model,findTips,METHODS,HK,state};if(node)module.exports=api;root.AlmAssumptions=api;
})(typeof window!=='undefined'?window:globalThis);
