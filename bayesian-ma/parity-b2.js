/* Independent intercept-only moment estimators; optional results only. */
(function(root){
 'use strict';
 const B=typeof module!=='undefined'&&module.exports?require('./parity-b1.js'):root.BayesParity;
 const api={}, features=[];
 const num=(v,name)=>{if(String(v).trim()===''||!Number.isFinite(Number(v)))throw Error(name+' = '+v+': expected finite number.');return Number(v);};
 function rows(text){return String(text).split(/\r?\n/).flatMap((s,i)=>{
  if(!s.trim()||s.trim().startsWith('#'))return [];
  const p=s.split(/\s*[,\t]\s*/);if(/^(label|study)$/i.test(p[0])&&/^(estimate|est|yi)$/i.test(p[1])&&/^se$/i.test(p[2]))return [];
  if(p.length<3)throw Error('Row '+(i+1)+': expected label, estimate, SE.');
  return [{label:p.slice(0,-2).join(', '),est:num(p.at(-2),'Row '+(i+1)+' estimate'),se:num(p.at(-1),'Row '+(i+1)+' SE')}];
 });}
 function check(r){if(!r.length)throw Error('At least one study row required.');r.forEach((x,i)=>{num(x.est,'Row '+(i+1)+' estimate');num(x.se,'Row '+(i+1)+' SE');});}
 const sum=a=>a.reduce((s,x)=>s+x,0);
 function weighted(r,t){
  const v=r.map(x=>x.se*x.se+t),zero=v.map((x,i)=>x===0?i:-1).filter(i=>i>=0);
  if(zero.length){const mean=sum(zero.map(i=>r[i].est))/zero.length;return {mean,se:0,Q:zero.some(i=>r[i].est!==mean)?Infinity:sum(r.map((x,i)=>v[i]?(x.est-mean)**2/v[i]:0))};}
  const w=v.map(x=>1/x),sw=sum(w),mean=sum(r.map((x,i)=>x.est*w[i]))/sw;
  return {mean,se:Math.sqrt(1/sw),Q:sum(r.map((x,i)=>w[i]*(x.est-mean)**2))};
 }
 function table(headers,data){return '<table><thead><tr>'+headers.map(x=>'<th>'+B.escape(x)+'</th>').join('')+'</tr></thead><tbody>'+data.map(r=>'<tr>'+r.map(x=>'<td>'+B.escape(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}
 function mount(d){
  const s=d.createElement('section');s.setAttribute('aria-label','Optional sensitivity and frequentist comparisons');s.id='b2-panel';
  s.innerHTML='<details><summary>Optional sensitivity and frequentist comparisons</summary><p>Uses current study input above. Run explicitly after changes. Conditional results do not integrate tau uncertainty. Frequentist comparisons use normal 95% intervals and ignore the effect prior.</p><label>Feature <select id="b2-feature">'+features.map(f=>'<option value="'+f.id+'">'+B.escape(f.label)+'</option>').join('')+'</select></label> <label>Tau grid (comma separated; curve only) <input id="b2-grid" value="0,0.1,0.2,0.5,1"></label> <label>Chosen tau (I2 only) <input id="b2-tau" value="0.2"></label> <label><input type="checkbox" id="b2-flat"> Flat effect prior (curve only)</label> <label>Prior mean <input id="b2-mu" value="0"></label> <label>Prior SD <input id="b2-sd" value="1"></label> <label>Frequentist method <select id="b2-method"><option>DL</option><option>HE</option><option>HS</option><option>HSk</option><option>SJ</option><option>EB</option></select></label> <button type="button" id="b2-run">Run selected comparison</button><div id="b2-result" aria-live="polite"></div></details>';
  d.body.appendChild(s);const get=id=>d.getElementById('b2-'+id),out=get('result');
  get('run').addEventListener('click',()=>{out.textContent='';try{
   const r=rows(d.getElementById('f-data').value),f=features.find(f=>f.id===get('feature').value);
   if(!f)throw Error('Select a feature.');out.innerHTML=f.render(r,get);
  }catch(e){out.textContent=e.message;}});
  const invalidate=()=>{out.textContent='Inputs changed. Run selected comparison again.';};
  s.addEventListener('input',invalidate);s.addEventListener('change',invalidate);
  d.getElementById('f-data').addEventListener('input',invalidate);
  // Main-app example/reset/import buttons can programmatically replace study input.
  d.addEventListener('click',e=>{if(e.target&&/^btn-(?!r-)/.test(e.target.id||''))invalidate();});
 }
 Object.assign(api,{mount,rows,features});

 api.curve=(r,grid,o)=>{if(!grid.length)throw Error('Tau grid is empty.');return grid.map((t,i)=>{t=num(t,'Tau grid value '+(i+1));return {tau:t,...B.posterior(r,{...o,tau:Math.abs(t)})};});};
 api.curveHTML=data=>{
  const ts=data.map(p=>p.tau),ys=data.map(p=>p.mean),lo=Math.min(...ys),hi=Math.max(...ys),tlo=Math.min(...ts),thi=Math.max(...ts);
  const points=data.map(p=>(40+520*(p.tau-tlo)/(thi-tlo||1))+','+(180-140*(p.mean-lo)/(hi-lo||1))).join(' ');
  return '<svg role="img" aria-label="Conditional effect mean versus tau; numeric coordinates in table" viewBox="0 0 600 220"><title>Conditional mean versus tau (input effect scale)</title><polyline fill="none" stroke="currentColor" points="'+points+'"/><text x="250" y="210">tau</text><text x="5" y="20">Conditional mean</text></svg>'+table(['Tau','Conditional mean','Conditional SD'],data.map(p=>[p.tau,p.mean,p.sd]));
 };
 features.push({id:'sensitivity',label:'Conditional effect-versus-tau sensitivity curve',render:(r,g)=>api.curveHTML(api.curve(r,g('grid').value.split(',').map((t,i)=>num(t,'Tau grid value '+(i+1))),{flat:g('flat').checked,mu0:g('mu').value,priorSD:g('sd').value}))});


 api.I2=(r,t)=>{check(r);if(r.length<2)throw Error('At least two study rows required.');t=num(t,'tau');if(t<0)return NaN;B.posterior(r,{tau:t,flat:true});const w=r.map(x=>1/(x.se*x.se)),sw=sum(w),typ=(r.length-1)/(sw-sum(w.map(x=>x*x))/sw);return t*t/(t*t+typ);};
 features.push({id:'i2',label:'Relative heterogeneity I2 at chosen tau',render:(r,g)=>table(['Tau','Conditional I2 (fraction, 0 to 1)'],[[g('tau').value,Number.isNaN(api.I2(r,g('tau').value))?'NA (negative tau)':api.I2(r,g('tau').value)]])});


 api.DL=r=>{check(r);r.forEach((x,i)=>{if(x.se===0)throw Error('Row '+(i+1)+' SE = 0: DL requires positive sampling variance.');});const k=r.length;if(k===1)return 0;const w=r.map(x=>1/(x.se*x.se)),sw=sum(w);return Math.max(0,(function (dlScale) { return (w).length < 2 || !(dlScale > 0) ? 0 : (weighted(r,0).Q-(k-1)) / dlScale; })(/* dl-scale:c1ef83cd62 */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(w, sw)));};
 features.push({id:'dl',label:'Comparison tau2 estimator: DL',render:r=>table(['Method','Tau squared'],[['DL',api.DL(r)]])});


 api.HE=r=>{check(r);const k=r.length;if(k===1)return 0;const mean=sum(r.map(x=>x.est))/k;return Math.max(0,sum(r.map(x=>(x.est-mean)**2))/(k-1)-sum(r.map(x=>x.se*x.se))/k);};
 features.push({id:'he',label:'Comparison tau2 estimator: HE',render:r=>table(['Method','Tau squared'],[['HE',api.HE(r)]])});


 api.HS=r=>{check(r);r.forEach((x,i)=>{if(x.se===0)throw Error('Row '+(i+1)+' SE = 0: HS requires positive sampling variance.');});const k=r.length;if(k===1)return 0;const sw=sum(r.map(x=>1/(x.se*x.se)));return Math.max(0,(weighted(r,0).Q-k)/sw);};
 features.push({id:'hs',label:'Comparison tau2 estimator: HS',render:r=>table(['Method','Tau squared'],[['HS',api.HS(r)]])});


 api.HSk=r=>{check(r);r.forEach((x,i)=>{if(x.se===0)throw Error('Row '+(i+1)+' SE = 0: HSk requires positive sampling variance.');});const k=r.length;if(k===1)return 0;const sw=sum(r.map(x=>1/(x.se*x.se)));return Math.max(0,(k*weighted(r,0).Q/(k-1)-k)/sw);};
 features.push({id:'hsk',label:'Comparison tau2 estimator: HSk',render:r=>table(['Method','Tau squared'],[['HSk',api.HSk(r)]])});



 api.SJ=r=>{check(r);const k=r.length;if(k===1)return 0;const mean=sum(r.map(x=>x.est))/k,initial=sum(r.map(x=>(x.est-mean)**2))/k;return initial===0?0:initial*weighted(r,initial).Q/(k-1);};
 features.push({id:'sj',label:'Comparison tau2 estimator: SJ',render:r=>table(['Method','Tau squared'],[['SJ',api.SJ(r)]])});


 api.EB=r=>{check(r);const k=r.length;if(k===1)return 0;if(weighted(r,0).Q<=k-1)return 0;let lo=0,hi=Math.max(1,...r.map(x=>x.est*x.est));let n=0;while(weighted(r,hi).Q>k-1){hi*=2;if(++n>1024||!Number.isFinite(hi))throw Error('EB failed to bracket tau squared.');}for(let i=0;i<200;i++){const mid=(lo+hi)/2;if(weighted(r,mid).Q>k-1)lo=mid;else hi=mid;}return (lo+hi)/2;};
 features.push({id:'eb',label:'Comparison tau2 estimator: EB',render:r=>table(['Method','Tau squared'],[['EB',api.EB(r)]])});


 api.pooled=(r,method)=>{if(!['DL','HE','HS','HSk','SJ','EB'].includes(method))throw Error('Unknown method: '+method);const tau2=api[method](r),p=weighted(r,tau2),z=B.qnorm(.975);if(!(p.se>0))throw Error('Pooled SE = 0: normal inference is undefined.');return {tau2,mean:p.mean,se:p.se,lower:p.mean-z*p.se,upper:p.mean+z*p.se,z:p.mean/p.se};};
 features.push({id:'pooled',label:'Frequentist pooled comparison result',render:(r,g)=>{const p=api.pooled(r,g('method').value);return table(['Method','Tau squared','Mean','SE','95% lower','95% upper','z'],[[g('method').value,p.tau2,p.mean,p.se,p.lower,p.upper,p.z]]);}});

 // INSERT
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 else{root.BayesParityB2=api;root.document.addEventListener('DOMContentLoaded',()=>mount(root.document));}
})(typeof window!=='undefined'?window:globalThis);
