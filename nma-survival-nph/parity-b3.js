/* Opt-in independent two-treatment log-HR analysis. No default analysis hooks. */
(function(global){
  'use strict';
  const z=1.959963984540054;
  function validate(rows){
    if(!Array.isArray(rows)||!rows.length)throw new Error('Enter a nonempty JSON array of study rows.');
    rows.forEach((r,i)=>{
      const where='Row '+(i+1)+': ';
      if(!r||typeof r!=='object')throw new Error(where+'invalid row value '+String(r));
      for(const k of ['TE','seTE'])if(r[k]!==null&&(typeof r[k]!=='number'||Number.isNaN(r[k])||(k==='seTE'&&r[k]<0)))throw new Error(where+'invalid '+k+' value '+String(r[k]));
      if(r.scale!==undefined&&r.scale!=='log-HR')throw new Error(where+'invalid scale value '+r.scale+'; TE must be log-HR.');
    });
    return rows;
  }
  function parse(text){let rows;try{rows=JSON.parse(text);}catch(e){throw new Error('Invalid JSON: '+e.message);}return validate(rows);}
  function estimate(rows,tau2){
    if(!rows.length)return {TE:null,seTE:null,lower:null,upper:null};
    const weights=rows.map(r=>1/(r.seTE*r.seTE+tau2)),sum=weights.reduce((a,b)=>a+b,0);
    const TE=rows.reduce((a,r,i)=>a+weights[i]*r.TE,0)/sum,seTE=Math.sqrt(1/sum);
    const result={TE,seTE,lower:TE-z*seTE,upper:TE+z*seTE};
    if(Object.values(result).some(v=>!Number.isFinite(v)))throw new Error('Numeric range exceeded for effect/SE values; no estimate reported.');
    return result;
  }
  function generic(rows){
    validate(rows);
    const warnings=[],used=rows.filter((r,i)=>{
      const ok=r.TE!==null&&r.seTE!==null&&r.seTE>0&&Number.isFinite(r.TE)&&Number.isFinite(r.seTE);
      if(!ok)warnings.push('Row '+(i+1)+' ('+String(r.study??i+1)+'): TE='+r.TE+', seTE='+r.seTE+' excluded (missing, zero SE, or nonfinite).');
      return ok;
    });
    const common=estimate(used,0),k=used.length;
    let tau2=null;
    if(k>1){
      const w=used.map(r=>1/(r.seTE*r.seTE)),sum=w.reduce((a,b)=>a+b,0);
      const Q=used.reduce((a,r,i)=>a+w[i]*(r.TE-common.TE)**2,0),C=/* dl-scale:e6bae13bcd */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sum);
      tau2=Math.max(0,((w).length < 2 || !(C > 0) ? 0 : (Q-(k-1))/C));
      if(!Number.isFinite(tau2))throw new Error('Numeric range exceeded for DL heterogeneity; no estimate reported.');
    }
    return {rows:rows.map(r=>({...r})),k,common,random:estimate(used,tau2||0),tau2,warnings};
  }
  function cumulative(rows){
    validate(rows);
    if(rows.length<2)throw new Error('Cumulative analysis: minimum number of studies is 2.');
    rows.forEach((r,i)=>{if(!Number.isFinite(r.order))throw new Error('Row '+(i+1)+': invalid explicit order value '+r.order);});
    const sorted=rows.map((r,i)=>({...r,inputRow:i+1})).sort((a,b)=>a.order-b.order||a.inputRow-b.inputRow);
    return sorted.map((r,i)=>({added:r.study??r.inputRow,inputRow:r.inputRow,order:r.order,...generic(sorted.slice(0,i+1))}));
  }
  function influence(rows){
    validate(rows);
    if(rows.length<2)throw new Error('Leave-one-study-out analysis: minimum number of studies is 2.');
    return rows.map((r,i)=>{
      const fit=generic(rows.filter((_,j)=>j!==i));
      return {omitted:r.study??i+1,inputRow:i+1,...fit,status:fit.k?'Estimable':'Disconnected: no estimable two-treatment contrast remains.'};
    });
  }
  function el(doc,tag,text){const n=doc.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;}
  function table(doc,parent,head,rows){
    const t=el(doc,'table'),h=el(doc,'tr'),thead=el(doc,'thead'),body=el(doc,'tbody');
    head.forEach(x=>{const th=el(doc,'th',x);th.setAttribute('scope','col');h.appendChild(th);});thead.appendChild(h);t.appendChild(thead);
    rows.forEach(r=>{const tr=el(doc,'tr');r.forEach(x=>tr.appendChild(el(doc,'td',x===null?'Not estimable':x)));body.appendChild(tr);});t.appendChild(body);parent.appendChild(t);
  }
  function mount(doc){
    const section=el(doc,'section');section.className='panel';section.setAttribute('aria-label','Optional pairwise log-HR analysis');
    const details=el(doc,'details');details.appendChild(el(doc,'summary','Optional pairwise log-HR analysis'));
    details.appendChild(el(doc,'p','Enter one independent estimate per study, for the same treatment contrast and interval. TE is log-HR, seTE is its standard error (not HR). This panel does not pool different intervals, treatments, or correlated estimates. Common effect and random effects (DL), normal 95% confidence intervals.'));
    details.appendChild(el(doc,'p','JSON array fields: study, TE, seTE, source, scale (log-HR), order (explicit numeric study order). Use null for missing values. Missing estimates and zero SE are excluded with row messages. Source and scale are retained in the input audit. No chronology is inferred from labels.'));
    const label=el(doc,'label','Pairwise study JSON'),input=el(doc,'textarea');input.setAttribute('aria-label','Pairwise study JSON');input.value='[]';label.appendChild(input);details.appendChild(label);
    const output=el(doc,'div');output.setAttribute('aria-live','polite');
    function run(kind){
      output.textContent='';
      try{
        const rows=parse(input.value),fit=generic(rows);
        output.appendChild(el(doc,'h3','Pairwise log-HR: '+kind));
        fit.warnings.forEach(w=>output.appendChild(el(doc,'p',w)));
        table(doc,output,['Model','log-HR','SE','Lower 95%','Upper 95%'],['common','random'].map(m=>[m,...['TE','seTE','lower','upper'].map(k=>fit[m][k])]));
        output.appendChild(el(doc,'p','Included studies: '+fit.k+'; DL tau-squared: '+(fit.tau2===null?'Not estimable':fit.tau2)));
        if(kind==='cumulative'){
          const steps=cumulative(rows);
          for(const model of ['common','random']){
            output.appendChild(el(doc,'h3','Cumulative '+model+' (DL re-estimated at each step)'));
            table(doc,output,['Added study','Input row','Explicit order','Included studies','log-HR','SE','Lower 95%','Upper 95%'],steps.map(s=>[s.added,s.inputRow,s.order,s.k,...['TE','seTE','lower','upper'].map(k=>s[model][k])]));
          }
        }
        if(kind==='influence'){
          const steps=influence(rows);
          for(const model of ['common','random']){
            output.appendChild(el(doc,'h3','Leave-one-study-out '+model+' (DL re-estimated after omission)'));
            table(doc,output,['Omitted study','Input row','Status','Included studies','log-HR','SE','Lower 95%','Upper 95%'],steps.map(s=>[s.omitted,s.inputRow,s.status,s.k,...['TE','seTE','lower','upper'].map(k=>s[model][k])]));
          }
        }
        table(doc,output,['Input row','Study','Source','Scale','Order'],rows.map((r,i)=>[i+1,r.study??'',r.source??'',r.scale??'log-HR',r.order??'Not supplied']));
      }catch(e){output.textContent=e.message;}
    }
    const button=el(doc,'button','Calculate pairwise');button.type='button';button.addEventListener('click',()=>run('generic'));details.appendChild(button);
    const cumulativeButton=el(doc,'button','Calculate cumulative');cumulativeButton.type='button';cumulativeButton.addEventListener('click',()=>run('cumulative'));details.appendChild(cumulativeButton);
    const influenceButton=el(doc,'button','Calculate leave-one-study-out');influenceButton.type='button';influenceButton.addEventListener('click',()=>run('influence'));details.appendChild(influenceButton);
    for(const event of ['input','change'])input.addEventListener(event,()=>{output.textContent='Inputs changed. Calculate pairwise again.';});
    details.appendChild(output);section.appendChild(details);doc.body.appendChild(section);
    return {section,details,input,button,cumulativeButton,influenceButton,output};
  }
  const api={parse,generic,cumulative,influence,mount};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  global.AlmNphParityB3=api;
  if(global.document){if(global.document.readyState==='loading')global.document.addEventListener('DOMContentLoaded',()=>mount(global.document));else mount(global.document);}
})(typeof window!=='undefined'?window:globalThis);
