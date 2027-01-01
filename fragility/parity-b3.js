/* Optional DL trajectory analysis. R is a black-box test oracle only. */
(function(root){
 'use strict';
  const fmt=x=>typeof x==='number'&&isFinite(x)?String(Number(x.toPrecision(6))):String(x); // shown to 6 significant digits; the JSON export keeps full precision
 const engine=root.FragilityParityB2;
 function heterogeneity(rows,measure) {
   const effects=rows.map(s=>{
     let a=s.e1,b=s.n1-s.e1,c=s.e0,d=s.n0-s.e0;
     if([a,b,c,d].includes(0)){a+=.5;b+=.5;c+=.5;d+=.5;}
     if(measure==='RD')return {yi:a/(a+b)-c/(c+d),vi:a*b/(a+b)**3+c*d/(c+d)**3};
     if(measure==='RR')return {yi:Math.log(a/(a+b)/(c/(c+d))),vi:1/a-1/(a+b)+1/c-1/(c+d)};
     return {yi:Math.log(a*d/(b*c)),vi:1/a+1/b+1/c+1/d};
   });
   const r=root.AlmMaCore.pool(effects.map(e=>e.yi),effects.map(e=>e.vi),{method:'DL'});
   return {tau2:r.tau2,Q:r.Q,I2:r.I2};
 }
 function analyze(input,opts={}) {
   for(const key of Object.keys(opts))if(!['measure','method'].includes(key))throw Error(`option ${key}: not supported in the DL trajectory panel`);
   if(opts.method!==undefined&&opts.method!=='DL')throw Error(`method: ${opts.method}; this panel supports DL`);
   const rows=engine.prepare(input).rows;
   const original=rows.map(s=>({...s}));
   const r=engine.calculate(rows,{...opts,method:'DL'});
   const steps=r.modifications.map((m,i)=>{
     rows[m.study-1][m.arm==='control'?'e0':'e1']+=m.dir;
     const p=engine.pool(rows,r.options);
     return {step:i+1,est:p.est,lo:p.lo,hi:p.hi,events:rows.map(s=>({e0:s.e0,e1:s.e1}))};
   });
   return {...r,studies:original,steps,heterogeneity:heterogeneity(original,r.options.measure)};
 }
 function mapColumns(data,columns) {
   if(!Array.isArray(data))throw Error('data: expected an array of named row objects');
   const rows=data.map((row,i)=>{
     const out={};
     for(const key of ['e1','n1','e0','n0']) {
       const col=columns[key];
       if(typeof col!=='string'||!col||!row||!Object.hasOwn(row,col))throw Error(`row ${i+1}, column ${col}: missing value for ${key}`);
       const v=row[col];
       if(typeof v!=='number'||!Number.isFinite(v)||v<0)throw Error(`row ${i+1}, column ${col}: ${v} must be a finite non-negative number`);
       out[key]=v;
     }
     return out;
   });
   try {engine.prepare(rows);}catch(e){throw Error(e.message.replace(/\b(e1|n1|e0|n0)\b/g,k=>`column ${columns[k]}`));}
   return rows;
 }
 function trajectory(result,labels=[]) {
   const max=Math.max(1,...result.studies.flatMap(s=>[s.n0,s.n1]));
   return result.steps.flatMap(s=>s.events.flatMap((e,i)=>['e0','e1'].map(arm=>({
     step:s.step,study:i+1,arm,label:labels[i]||`Study ${i+1}`,value:e[arm],
     x:40+500*s.step/Math.max(1,result.steps.length),y:220-180*e[arm]/max
   }))));
 }
 function escape(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
 function svg(points) {
   const groups=new Map();
   for(const p of points){const key=p.study+':'+p.arm;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}
   return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 580 270" role="img" aria-label="Event counts by study and arm after each modification"><title>Modification trajectory: control blue, treatment orange</title><path d="M40 30V220H550" fill="none" stroke="currentColor"/><text x="220" y="260">Modification step</text><text x="4" y="20">Events (0 at baseline)</text>'+Array.from(groups.values(),g=>{
     const color=g[0].arm==='e0'?'#2563eb':'#b45309';
     return `<polyline fill="none" stroke="${color}" points="${g.map(p=>p.x+','+p.y).join(' ')}"/>`+g.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="3" fill="${color}"><title>${escape(p.label)}; ${p.arm==='e0'?'control':'treatment'}; step ${p.step}; events ${p.value}</title></circle>`).join('');
   }).join('')+'</svg>';
 }
 const api={analyze,mapColumns,trajectory,svg};
 function mount(doc) {
   const region=doc.createElement('section');region.className='panel';region.style.margin='1.5rem';
   region.setAttribute('aria-label','Optional modification trajectory and heterogeneity');
   region.innerHTML='<details><summary>Optional modification trajectory and heterogeneity</summary>'+
     '<p>Separate DL analysis, 95% z confidence limits, default continuity correction. Estimates and limits use log OR / log RR or raw RD. Reverse fragility is not offered. Run explicitly after changing input.</p>'+
     '<label>Input <select id="b3-source"><option value="page">Counts above</option><option value="named">Named-column JSON rows below</option></select></label>'+
     '<label>Named data frame (JSON array of row objects) <textarea id="b3-data" rows="4" placeholder="Paste JSON rows with numeric counts"></textarea></label>'+
     ['e1','n1','e0','n0'].map(k=>`<label>${k} column name <input id="b3-${k}" value="${k}"></label>`).join('')+
     '<button type="button" id="b3-run">Run trajectory analysis</button> <button type="button" id="b3-export" disabled>Download trajectory JSON</button>'+
     '<pre id="b3-result" role="status" style="white-space:pre-wrap;overflow-wrap:anywhere">Choose input and run.</pre><div id="b3-plot"></div></details>';
   doc.body.appendChild(region);
   const get=id=>doc.getElementById(id);
   let record=null;
   function invalidate(){record=null;get('b3-export').disabled=true;get('b3-result').textContent='Input changed. Run trajectory analysis.';get('b3-plot').innerHTML='';}
   for(const id of ['data','measure','b3-source','b3-data','b3-e1','b3-n1','b3-e0','b3-n0']){
     get(id).addEventListener('input',invalidate);get(id).addEventListener('change',invalidate);
   }
   get('btn-example').addEventListener('click',invalidate);
   get('b3-run').addEventListener('click',()=>{
     invalidate();
     try {
       let studies,labels,source;
       if(get('b3-source').value==='named'){
         const columns=Object.fromEntries(['e1','n1','e0','n0'].map(k=>[k,get('b3-'+k).value]));
         const data=JSON.parse(get('b3-data').value);studies=mapColumns(data,columns);
         labels=studies.map((_,i)=>`Row ${i+1}`);source={kind:'named',columns,data};
       }else{
         const parsed=engine.parse(get('data').value);studies=parsed.studies;labels=parsed.labels;
         source={kind:'page',text:get('data').value};
       }
       const r=analyze(studies,{measure:get('measure').value}),points=trajectory(r,labels);
       record={schema:'fragility-trajectory-v3',source,labels,...r};
       get('b3-result').textContent=[
         `DL; ${r.options.measure}; log OR / log RR or raw RD; 95% z confidence limits`,
         `Original tau squared: ${fmt(r.heterogeneity.tau2)}; Q: ${fmt(r.heterogeneity.Q)}; I squared (%): ${fmt(r.heterogeneity.I2)}`,
         `FI: ${r.FI===null?'not computed':r.FI}; ${r.status}`,...r.rounded,
         'Step\tEstimate\tLower\tUpper',...r.steps.map(s=>`${s.step}\t${fmt(s.est)}\t${fmt(s.lo)}\t${fmt(s.hi)}`),
         'Event trajectory (control / treatment):',...r.steps.flatMap(s=>s.events.map((e,i)=>`Step ${s.step}, ${labels[i]}: ${e.e0} / ${e.e1}`))
       ].join('\n');
       get('b3-plot').innerHTML=points.length?svg(points):'';
       get('b3-export').disabled=false;
     }catch(e){get('b3-result').textContent='Not computed: '+e.message;}
   });
   get('b3-export').addEventListener('click',()=>{
     if(!record)return;
     const url=root.URL.createObjectURL(new root.Blob([JSON.stringify(record,null,2)],{type:'application/json;charset=utf-8'}));
     const a=doc.createElement('a');a.href=url;a.download='fragility-trajectory.json';a.click();
     root.setTimeout(()=>root.URL.revokeObjectURL(url),1500);
   });
 }
 api.mount=mount;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
 root.FragilityParityB3=api;
 if(typeof document!=='undefined')mount(document);
})(typeof window==='undefined'?globalThis:window);
