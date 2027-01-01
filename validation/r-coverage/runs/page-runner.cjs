'use strict';
const fs=require('fs'),path=require('path'),http=require('http');
const ROOT=path.resolve(__dirname,'../../..'),OUT=process.env.R_COVERAGE_RAW_DIR || __dirname;
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const target=process.argv[2],smoke=process.argv.includes('--smoke');
const cases=JSON.parse(fs.readFileSync(path.join(OUT,'inputs.json'),'utf8')).cases;
const write=(file,x)=>fs.writeFileSync(path.join(OUT,file),JSON.stringify(x,null,2)+'\n');
async function main(){
 let browser;const out=[],blocked=[],errors=[];
 try{
 browser=await chromium.launch({headless:true,args:['--disable-background-networking','--disable-component-update','--no-first-run']});
 const context=await browser.newContext({serviceWorkers:'block'});
 // Offline HTTP interception: every local response is fulfilled from this checkout.
 // No listening server and no HTTP request leaves Chromium.
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='http://127.0.0.1:8000'){blocked.push(url.href);return route.abort()}
  try{let f=path.resolve(ROOT,'.'+decodeURIComponent(url.pathname));
   if(f!==ROOT&&!f.startsWith(ROOT+path.sep))return route.fulfill({status:403,body:''});
   if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');
   return route.fulfill({status:200,contentType:({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.json':'application/json','.css':'text/css','.wasm':'application/wasm','.svg':'image/svg+xml'})[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
  }catch{return route.fulfill({status:404,body:''})}
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 let response=await page.goto('http://127.0.0.1:8000/'+target+'/index.html',{waitUntil:'load'});
 if(await response.text()!==fs.readFileSync(path.join(ROOT,target,'index.html'),'utf8'))throw Error('Served checkout mismatch');
 let inputs=cases.filter(c=>(!c.pages||c.pages.includes(target))&&(target==='rare-events-glmm'?c.type==='binary':true));
 if(target==='rare-events-glmm'){
  const ordinary=[[2,20,5,20],[4,30,3,30],[8,40,6,40]];
  inputs=[{id:'ordinary_binary',type:'binary',rows:ordinary,classes:['mixed_sign']},...inputs,
   {id:'one_binary',rows:ordinary.slice(0,1),classes:['one_study']},
   {id:'two_binary',rows:ordinary.slice(0,2),classes:['two_studies','mixed_sign']},
   {id:'identical_binary',rows:Array.from({length:4},()=>ordinary[0]),classes:['identical_studies']},
   {id:'large1000_binary',rows:Array.from({length:1000},(_,i)=>ordinary[i%3]),classes:['large_k','mixed_sign']},
   {id:'missing_binary',rows:[[null,20,5,20],...ordinary.slice(1)],classes:['missing_values']},
   {id:'tiny_binary',rows:[[39999900000,80000000000,40000000000,80000000000],[40000000000,80000000000,40000000000,80000000000],[40000100000,80000000000,40000000000,80000000000]],classes:['tiny_variances','mixed_sign']},
   {id:'dominant_binary',rows:[[200000000000,2000000000000,500000000000,2000000000000],...ordinary.slice(1)],classes:['dominant_weight'],note:'Strong count/precision imbalance; actual implied variance ratio recorded by R; not automatically credited as >=1e8.'}];
 }
 write(target+'-inputs.json',inputs);
 if(smoke)inputs=inputs.slice(0,1);
 for(const c of inputs){
  if(c.type==='binary'&&!['analyse-my-data','review-dashboard','rare-events-glmm','pubbias-tests'].includes(target))continue;
  let configs=['analyse-my-data','review-dashboard','forest-plot'].includes(target)?[{method:'DL',knha:false},{method:'DL',knha:true},{method:'PM',knha:false},{method:'REML',knha:false}]:target==='HTA'?[{method:'DL',knha:false},{method:'PM',knha:false},{method:'REML',knha:false}]:target==='nma-meta-reg'?[{method:'FE',knha:false},{method:'REML',knha:false}]:target==='nma-inconsistency'?[{method:'DL',knha:false},{method:'PM',knha:false},{method:'FE',knha:false}]:target==='rare-events-glmm'?[{method:['dominant_binary','tiny_binary'].includes(c.id)?'UM.FS':'CM.EL',knha:false}]:[{method:target==='multi-outcome-ma'?'REML':'PM',knha:false}];
  if(smoke)configs=configs.slice(0,1);
  if(target==='cumulative-subgroup')configs=[{method:'DL',knha:false},{method:'DL',knha:true},{method:'PM',knha:false}];
  if(target==='pubbias-tests')configs=['egger','begg','trimfill','thompson'].map(method=>({method,knha:false}));
  for(const cfg of configs){
   const start=Date.now();const item={page:target,case:c.id,classes:c.classes,cfg};
   item.result=await page.evaluate(({target,c,cfg})=>{
    const se=v=>v===null?null:Math.sqrt(v);
    const studies=(c.y||[]).map((yi,i)=>({label:'s'+i,study:'s'+i,yi:yi===null?NaN:yi,vi:c.v[i]===null?NaN:c.v[i]}));
    let result;
    try{
     if(target==='analyse-my-data'||target==='review-dashboard'){
      const csv=c.rows?'study,events_treatment,n_treatment,events_control,n_control\n'+c.rows.map((r,i)=>['s'+i,...r].join(',')).join('\n'):'study,yi,sei\n'+studies.map(s=>[s.label,c.y[Number(s.label.slice(1))],se(c.v[Number(s.label.slice(1))])].join(',')).join('\n');
      const t=AlmAnalyse.parseTable(csv),det=AlmAnalyse.detect(t),fx=AlmAnalyse.toEffects(t,det,{measure:'OR'});
      result={csv,detection:det.type,effects:fx.studies,validation:AlmAnalyse.validate(t,det),fit:target==='analyse-my-data'?AlmAnalyse.analyse(fx,cfg):AlmReviewDash.fit(fx.studies,cfg)};
     }else if(target==='HTA')result=new MetaAnalysisMethods({method:cfg.method,autoHKSJ:false}).calculatePooledEffect(studies.map(s=>({effect:s.yi,se:se(s.vi)})));
     else if(target==='forest-plot')result=AlmForestPooling.analyze(studies.map(s=>({label:s.label,est:s.yi,se:se(s.vi)})),{method:cfg.method,ci:cfg.knha?'HK':'classic',pi:'V'});
     else if(target==='cumulative-subgroup')result=AlmCumulativeEstimators.analyze(studies,{method:cfg.method,ci:cfg.knha?'HK':'classic',order:'row'});
     else if(target==='pubbias-tests'){
      const E=window.__almPubBiasEngine;
      const text=c.rows?c.rows.map((r,i)=>['Study '+i,...r].join(',')).join('\n'):c.y.map((y,i)=>['Study '+i,y,se(c.v[i])].join(',')).join('\n');
      const parsed=E.analysisSet(!!c.rows,text),rows=parsed.rows;
      result={input_text:text,rows,excluded:parsed.excluded,fit:E[{egger:'eggerGeneric',begg:'beggMazumdar',trimfill:'trimFill',thompson:'thompsonSharp'}[cfg.method]](rows)};
      if(c.id==='dominant'&&cfg.method==='begg'){
       document.getElementById('format').value='te-se';document.getElementById('src').value=text;document.getElementById('btn-run').click();
       result.ui_guard={text:document.getElementById('body').innerText,result:window._almLastPubbias()};
      }
      if(['ordinary','large1000','zero_cell'].includes(c.id)&&['trimfill','thompson'].includes(cfg.method)){
       const tf=cfg.method==='trimfill'?result.fit:null,ts=cfg.method==='thompson'?result.fit:null;
       result.unit_check=E.remlUnitCheck(rows,tf,ts);result.unit_note=E.remlUnitNote(result.unit_check,tf,ts);
      }
     }
     else if(target==='living-rob-pool')result=AlmLivingRoB._poolSnapshot(studies.map(s=>({...s,published_date:'2020-01-01',rob_history:[{date:'2020-01-01',rob:'low'}]})),'2021-01-01',{biasMap:{low:0}});
     else if(target==='personalised-te')result=AlmPersonalisedTE.fit(studies.map(s=>({...s,subgroup:'single_subgroup'})));
     else if(target==='multi-outcome-ma'){
      result={univariate:AlmMultiOutcome.fitUnivariatePerOutcome(studies.map(s=>({y:[s.yi,-s.yi],V:[[s.vi,0],[0,s.vi]]})),2)};
      const jointInput=studies.map((s,i)=>({label:s.label,y:[s.yi,-.5*s.yi+Math.sqrt(s.vi)*((i%3)-1)],V:[[s.vi,0],[0,4*s.vi]],rho_within:0}));
      result.joint_input=jointInput;
      try{result.joint=AlmMultiOutcome.fitBivariate(jointInput)}catch(e){result.joint={error:e.message}}
      if(c.id==='one'){document.getElementById('src').value='s0,0.3,0.2,-0.35,0.4';document.getElementById('btn-run').click();result.ui_single=document.getElementById('bivariate-summary').innerText;}
     }
     else if(target==='nma-meta-reg')result=AlmNmaMetaReg.fit(studies.map((s,i)=>({studyId:s.study,trtA:'A',trtB:'B',yi:s.yi,sei:se(s.vi),covariate:i%2})),['A','B'],{method:cfg.method});
     else if(target==='nma-inconsistency'){
      const text=studies.map(s=>['B','A',s.yi,se(s.vi),s.study].join(',')).join('\n');
      const rows=parse(text),issue=inputIssue(rows);
      if(issue)result={error:issue};else {const tau2=estimateTau2(rows,cfg.method),fit=fitNMA(rows,'A',tau2);result={tau2,fit,rows}; const shown=AlmIncoPlusCore.fitAll({inputIssue,estimateTau2,fitNMA,nodeSplit,dbt},rows,cfg.method); result.display=AlmIncoNetsplit.compute(rows,shown)};
     }else if(target==='rare-events-glmm')result=AlmRareEventsGLMM.fitModel(cfg.method,c.rows.map((r,i)=>({events_T:r[0],n_T:r[1],events_C:r[2],n_C:r[3],label:'s'+i})));
     else throw Error('No adapter for '+target);
     if(target==='living-rob-pool'&&c.id.startsWith('missing_')){
      document.getElementById('src').value=c.y.map((y,i)=>[y,c.v[i],'2020-01-01','2020-01-01|low'].join(',')).join('\n');
      document.getElementById('f-snaps').value='2021-01-01';document.getElementById('btn-run').click();
      result.ui_missing={table:document.querySelector('#series tbody').innerText,hasResult:typeof window.__almLastLivingRoB==='function'};
     }

    }catch(e){result={error:e.message,stack:e.stack?.split('\n').slice(0,3)}}
    return JSON.parse(JSON.stringify(result,(_,v)=>typeof v==='number'&&!Number.isFinite(v)?String(v):v));
   },{target,c,cfg});
   item.elapsed_ms=Date.now()-start;out.push(item);write(target+(smoke?'-smoke':'-page')+'.json',out);
   console.log(target,c.id,cfg.method,cfg.knha,item.result?.error||'recorded');
  }
 }
 write(target+'-browser.json',{page:target,url:'http://127.0.0.1:8000/'+target+'/index.html',served_checkout_verified:true,transport:"offline route fulfillment from checkout; no listening server",browser:browser.version(),blocked_external_requests:blocked,page_errors:errors});
 }finally{if(browser)await browser.close();}
}
main().catch(e=>{write(target+'-runner-error.json',{error:e.message,stack:e.stack});console.error(e);process.exitCode=1});
