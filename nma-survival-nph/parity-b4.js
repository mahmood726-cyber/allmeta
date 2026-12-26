/* Optional interval inference. Shared GLS engine; no default analysis hooks. */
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
 function iSquared(rows){const a=fit(rows);return {I2:a.I2,lowerI2:a.lowerI2,upperI2:a.upperI2};}
 function wald(rows){const a=fit(rows);return {common:a.common.pval,random:a.random.pval};}
 function tdist(rows){const a=fit(rows,'t-dist');return {df:a.df,distribution:a.randomCi,labels:a.treatments,...a.random};}
 function both(rows){const a=fit(rows);return {labels:a.treatments,common:a.common,random:a.random};}
 function summary(rows){const a=fit(rows);return {Q:a.Q,df:a.df,pvalQ:a.pvalQ,warnings:a.warnings};}
 function el(doc,tag,text){const n=doc.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;}
 function table(doc,parent,head,rows){
  const t=el(doc,'table'),h=el(doc,'tr'),thead=el(doc,'thead'),body=el(doc,'tbody');
  head.forEach(x=>{const th=el(doc,'th',x);th.setAttribute('scope','col');h.appendChild(th);});thead.appendChild(h);t.appendChild(thead);
  rows.forEach(r=>{const tr=el(doc,'tr');r.forEach(x=>tr.appendChild(el(doc,'td',x===null?'Not estimable':x)));body.appendChild(tr);});t.appendChild(body);parent.appendChild(t);
 }
 function render(doc,output,state){
  if(!state)throw new Error('No current fit. Fit the main analysis first.');
  output.appendChild(el(doc,'p','Supplemental interval inference: common effect and DL only, independently fitted in each interval. No adjustment for dependence across intervals.'));
  for(const iv of parity.intervalContrasts(state.rows,state.opts)){
   output.appendChild(el(doc,'h3','Interval '+iv.label));
   try{
    const q=summary(iv.rows);q.warnings.forEach(w=>output.appendChild(el(doc,'p',w)));
    table(doc,output,['Global Q','df','Chi-squared p'],[[q.Q,q.df,q.pvalQ]]);
    const i=iSquared(iv.rows);table(doc,output,['I-squared (fraction)','Lower 95%','Upper 95%'],[[i.I2,i.lowerI2,i.upperI2]]);
    const w=wald(iv.rows),labels=fit(iv.rows).treatments;table(doc,output,['Contrast (row vs column)','Common Wald p','DL Wald p'],labels.flatMap((t,i)=>labels.slice(i+1).map((u,j)=>[t+' vs '+u,w.common[i][i+j+1],w.random[i][i+j+1]])));
    const t=tdist(iv.rows);output.appendChild(el(doc,'p','DL random-effects 95% '+(t.df>0?'t intervals, df='+t.df:'normal intervals (no residual df; t unavailable)')+'. No HKSJ variance adjustment.'));table(doc,output,['Contrast','log-HR','SE','Lower 95%','Upper 95%'],t.labels.flatMap((v,i)=>t.labels.slice(i+1).map((u,j)=>[v+' vs '+u,...['TE','seTE','lower','upper'].map(k=>t[k][i][i+j+1])])));
    const b=both(iv.rows);output.appendChild(el(doc,'p','Common effect and DL random effects, normal 95% intervals; log-HR contrasts (row vs column).'));table(doc,output,['Contrast','Common log-HR','Common lower','Common upper','DL log-HR','DL lower','DL upper'],b.labels.flatMap((t,i)=>b.labels.slice(i+1).map((u,j)=>[t+' vs '+u,...['common','random'].flatMap(m=>['TE','lower','upper'].map(k=>b[m][k][i][i+j+1]))])));
    // Additional batch-4 views.
   }catch(e){output.appendChild(el(doc,'p',e.message));}
  }
 }
 function mount(doc){
  const section=el(doc,'section');section.className='panel';section.setAttribute('aria-label','Optional interval inference');
  const details=el(doc,'details');details.appendChild(el(doc,'summary','Optional interval inference'));
  details.appendChild(el(doc,'p','Fit the main analysis, then calculate supplemental inference. All limits are 95%. Q tests global heterogeneity/inconsistency; it does not separate their causes.'));
  const output=el(doc,'div');output.setAttribute('aria-live','polite');
  const button=el(doc,'button','Calculate interval inference');button.type='button';
  let dirty=false;
  button.addEventListener('click',()=>{output.textContent='';try{if(dirty)throw new Error('Inputs changed. Fit the main analysis again.');render(doc,output,global.__almNphLast);}catch(e){output.textContent=e.message;}});
  for(const id of ['data','model','tau-method','cc','cc-to','reference'])for(const event of ['input','change'])doc.getElementById(id).addEventListener(event,()=>{dirty=true;output.textContent='Inputs changed. Fit the main analysis again.';});
  doc.getElementById('run').addEventListener('click',()=>{dirty=false;output.textContent='Fit updated. Calculate interval inference again.';});
  details.appendChild(button);details.appendChild(output);section.appendChild(details);doc.body.appendChild(section);
  return {section,details,button,output};
 }
 const api={both,tdist,wald,iSquared,summary,mount};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 global.AlmNphParityB4=api;
 if(global.document){if(global.document.readyState==='loading')global.document.addEventListener('DOMContentLoaded',()=>mount(global.document));else mount(global.document);}
})(typeof window!=='undefined'?window:globalThis);
