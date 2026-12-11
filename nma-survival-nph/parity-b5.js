/* Supplemental network limits: opt-in only; default fit is untouched. */
(function(global){
 'use strict';
 const engine=typeof module!=='undefined'&&module.exports?require('../shared/nma-multiarm-v1.js'):global.AlmNmaMultiarm;
 const parity=typeof module!=='undefined'&&module.exports?require('./parity-b1.js'):global.AlmNphParity;
 function fit(rows,randomCi='classic'){
  if(!Array.isArray(rows)||!rows.length)throw new Error('No comparison rows in this interval.');
  const warnings=[],used=[];
  rows.forEach((r,i)=>{
   const where='Row '+(i+1)+': ';
   if(!r)throw new Error(where+'invalid row value '+r);
   for(const k of ['t1','t2','study'])if(typeof r[k]!=='string'||!r[k].trim())throw new Error(where+'invalid '+k+' value '+r[k]);
   for(const k of ['est','se'])if(r[k]!==null&&(typeof r[k]!=='number'||!Number.isFinite(r[k])))throw new Error(where+'invalid '+(k==='se'?'SE':'effect')+' value '+r[k]);
   if(r.est===null||r.se===null||r.se<=0){warnings.push(where+'effect='+r.est+', SE='+r.se+' excluded (missing estimate or nonpositive SE).');return;}
   if(r.t1===r.t2)throw new Error(where+'identical treatment value '+r.t1);
   used.push(r);
  });
  if(!used.length)throw new Error('No usable comparison rows. '+warnings.join(' '));
  const groups=parity.components(used);
  if(groups.length!==1)throw new Error('Disconnected network after exclusions: no global statistical fit. '+warnings.join(' '));
  const labels=groups[0],studies=[...new Set(used.map(r=>r.study))];
  const token=t=>'T'+String(labels.indexOf(t)).padStart(6,'0');
  const a=engine.analyse(used.map(r=>({...r,t1:token(r.t1),t2:token(r.t2),study:'S'+studies.indexOf(r.study)})),{randomCi});
  if(!a.ok)throw new Error(a.error);
  a.treatments=labels;a.warnings=warnings;return a;
 }

 // Invert the shared normal upper tail, avoiding a fixed 95% multiplier.
 function normalCritical(tail){let lo=0,hi=40;for(let i=0;i<120;i++){const mid=(lo+hi)/2;if(engine._dist.pnormUpper(mid)>tail)lo=mid;else hi=mid;}return (lo+hi)/2;}
 function intervals(rows,level=.95){
  if(level!==null&&(typeof level!=='number'||!Number.isFinite(level)||level<=0||level>=1))throw new Error('Confidence level value '+level+' must be numeric between 0 and 1 (exclusive), or NA for missing limits.');
  const a=fit(rows),empty=()=>a.treatments.map(()=>a.treatments.map(()=>null));
  const tail=level===null?null:(1-level)/2,z=tail===null?null:normalCritical(tail);
  const tp=tail===null||a.df<2?null:engine._dist.qtUpper(tail,a.df);
  function limits(model,critical,prediction){const lower=empty(),upper=empty();
   if(critical!==null)for(let i=0;i<a.treatments.length;i++)for(let j=0;j<a.treatments.length;j++)if(i!==j){
    const width=critical*Math.sqrt(model.seTE[i][j]**2+(prediction?a.tau2:0));
    lower[i][j]=model.TE[i][j]-width;upper[i][j]=model.TE[i][j]+width;
    if(!Number.isFinite(lower[i][j])||!Number.isFinite(upper[i][j]))throw new Error('Confidence level value '+level+' produces non-finite limits.');
   }return {lower,upper};
  }
  if(level===null)a.warnings.push('Confidence level value NA: limits not estimable.');
  return {labels:a.treatments,df:a.df,tau2:a.tau2,level,warnings:a.warnings,common:limits(a.common,z,false),random:limits(a.random,z,false),predict:limits(a.random,tp,true)};
 }
 function el(doc,tag,text){const n=doc.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;}
 function table(doc,parent,head,rows){
  const t=el(doc,'table'),h=el(doc,'tr'),thead=el(doc,'thead'),body=el(doc,'tbody');
  head.forEach(x=>{const th=el(doc,'th',x);th.setAttribute('scope','col');h.appendChild(th);});thead.appendChild(h);t.appendChild(thead);
  rows.forEach(r=>{const tr=el(doc,'tr');r.forEach(x=>tr.appendChild(el(doc,'td',x===null?'Not estimable':x)));body.appendChild(tr);});t.appendChild(body);parent.appendChild(t);
 }

 function render(doc,output,state,level){
  if(!state)throw new Error('No current fit. Fit the main analysis first.');
  output.appendChild(el(doc,'p','Supplemental DL random-effects network prediction intervals, independently fitted per interval. Log-HR scale; no adjustment for dependence across intervals. Uses residual Q df, not number of studies minus one; unavailable for df < 2.'));
  for(const iv of parity.intervalContrasts(state.rows,state.opts)){
   output.appendChild(el(doc,'h3','Interval '+iv.label));
   try{
    const a=intervals(iv.rows,level);a.warnings.forEach(w=>output.appendChild(el(doc,'p',w)));
    output.appendChild(el(doc,'p',(level===null?'NA':String(level*100)+'%')+' confidence and prediction intervals; normal CIs; residual Q df='+a.df+(a.df<2?'; prediction not estimable.':'.')));
    table(doc,output,['Contrast (row vs column)','Common CI lower','Common CI upper','DL CI lower','DL CI upper','Prediction lower','Prediction upper'],a.labels.flatMap((t,i)=>a.labels.slice(i+1).map((u,j)=>[t+' vs '+u,...['common','random','predict'].flatMap(m=>[a[m].lower[i][i+j+1],a[m].upper[i][i+j+1]])])));
   }catch(e){output.appendChild(el(doc,'p',e.message));}
  }
 }
 function mount(doc){
  const section=el(doc,'section');section.className='panel';section.setAttribute('aria-label','Optional prediction and confidence limits');
  const details=el(doc,'details');details.appendChild(el(doc,'summary','Optional network limits'));
  details.appendChild(el(doc,'p','Fit the main analysis, then calculate supplemental limits. DL estimates are independent of the main model selection.'));
  const label=el(doc,'label','Confidence / prediction level (fraction, e.g. 0.95; NA for missing): '),level=el(doc,'input');level.type='text';level.value='0.95';label.appendChild(level);details.appendChild(label);
  const output=el(doc,'div');output.setAttribute('aria-live','polite');
  const button=el(doc,'button','Calculate network limits');button.type='button';
  let dirty=false;
  button.addEventListener('click',()=>{output.textContent='';try{if(dirty)throw new Error('Inputs changed. Fit the main analysis again.');const raw=level.value.trim();const chosen=raw==='NA'?null:(raw!==''&&Number.isFinite(Number(raw))?Number(raw):raw);render(doc,output,global.__almNphLast,chosen);}catch(e){output.textContent=e.message;}});
  for(const id of ['data','model','tau-method','cc','cc-to','reference'])for(const event of ['input','change'])doc.getElementById(id).addEventListener(event,()=>{dirty=true;output.textContent='Inputs changed. Fit the main analysis again.';});
  doc.getElementById('run').addEventListener('click',()=>{dirty=false;output.textContent='Fit updated. Calculate network limits again.';});
  for(const event of ['input','change'])level.addEventListener(event,()=>{output.textContent='Level changed. Calculate network limits again.';});
  details.appendChild(button);details.appendChild(output);section.appendChild(details);doc.body.appendChild(section);
  return {section,details,button,output,level};
 }
 const api={intervals,mount};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 global.AlmNphParityB5=api;
 if(global.document){if(global.document.readyState==='loading')global.document.addEventListener('DOMContentLoaded',()=>mount(global.document));else mount(global.document);}
})(typeof window!=='undefined'?window:globalThis);
