/* Optional plot coordinates and SVG. No shared engine or existing output changes. */
(function(root){
 'use strict';
 const node=typeof module!=='undefined'&&module.exports;
 const B=node?require('./parity-b2.js'):root.AlmRareParityB2;
 const S=node?require('../shared/stats-qt.js'):root.AlmStats;
 const P={};
 let lastFit=null;
 const A=node?null:root.AlmRareParity;
 // Add an empty output extension: earlier output values and run semantics stay intact.
 if(A)A.outputs.push((f,rows)=>{lastFit={fit:{theta:f.theta,se_theta:f.se_theta,tau2:f.tau2},rows:rows.map(r=>({...r}))};return {};});
 P.matchRows=function(a,b){return a.length===b.length&&a.every((r,i)=>['label','events_T','n_T','events_C','n_C'].every(k=>r[k]===b[i][k]));};
 function fit(f){for(const k of ['theta','se_theta','tau2'])if(!Number.isFinite(f[k])||(k!=='theta'&&f[k]<0))throw Error(`Fit ${k}: invalid value ${f[k]}`);}
 function base(kind,rows,f,opts){
  fit(f);const level=opts.level===undefined?95:Number(opts.level);
  if(!Number.isFinite(level)||level<=0||level>=100)throw Error(`Confidence level: invalid value ${opts.level}`);
  // 0.95 is a proportion, not 0.95 per cent (metafor reads level = 0.95 as 95%); the batch-1 and UM.RS panels refuse it too.
  if(level<1)throw Error(`Confidence level: type it in per cent, e.g. 95 (got ${opts.level}; metafor would read it as a proportion)`);
  const effects=B.studyEffects(rows),q=-S.qnorm((1-level/100)/2);
  return {kind,level,q,theta:f.theta,tau2:f.tau2,effects,points:[],lines:[],omitted:effects.filter(r=>r.yi===null||r.vi===null).map(r=>({row:r.row,label:r.label,reason:r.status})),note:'Equal-size study symbols; no GLMM weights. Study log OR uses +0.5 to all four cells only for zero-cell rows; this does not change the likelihood.'};
 }
 function finish(p){
  const xs=p.points.flatMap(v=>[v.x,v.lo??v.x,v.hi??v.x]),ys=p.points.map(v=>v.y);
  for(const l of p.lines){xs.push(l.x1,l.x2);ys.push(l.y1,l.y2);}
  if(p.pooled){xs.push(p.pooled.lo,p.pooled.hi);ys.push(p.pooled.y);}
  function extent(v){let lo=Math.min(...v),hi=Math.max(...v),pad=(hi-lo||1)*.08;return [lo-pad,hi+pad];}
  p.xrange=extent(xs);p.yrange=extent(ys);
  // A standard error, a variance or a precision cannot be negative: their axis starts at 0, not at the padding below it
  // (the funnel's first tick read -0.144 for a standard error).
  if(p.kind==='funnel')p.yrange[0]=0;
  if(p.kind==='radial')p.xrange[0]=0;
  p.height=p.kind==='forest'?Math.max(340,p.points.length*24+72):340;delete p.effects;return p;
 }
 /* FEATURE forest BEGIN */
 P.forest=function(rows,f,opts={}){
  const p=base('forest',rows,f,opts);p.xLabel='Log odds ratio (OR shown in tooltips)';p.yLabel='Study';
  p.points=p.effects.filter(r=>r.yi!==null&&r.vi!==null).map((r,i)=>({...r,x:r.yi,y:i+1,lo:r.yi-p.q*Math.sqrt(r.vi),hi:r.yi+p.q*Math.sqrt(r.vi)}));
  p.pooled={x:f.theta,y:p.points.length+2,lo:f.theta-p.q*f.se_theta,hi:f.theta+p.q*f.se_theta};
  p.lines.push({x1:0,x2:0,y1:0,y2:p.pooled.y});return finish(p);
 };
 /* FEATURE forest END */
 /* FEATURE funnel BEGIN */
 P.funnel=function(rows,f,opts={}){
  const axis=opts.axis||'sei';if(!['sei','vi'].includes(axis))throw Error(`Funnel axis: invalid value ${axis}`);
  const p=base('funnel',rows,f,opts);p.xLabel='Log odds ratio';p.yLabel=axis==='sei'?'Standard error':'Sampling variance';p.down=true;
  p.points=p.effects.filter(r=>r.yi!==null&&r.vi!==null).map(r=>({...r,x:r.yi,y:axis==='sei'?Math.sqrt(r.vi):r.vi}));
  const ymax=Math.max(...p.points.map(r=>r.y))*1.1;
  // Pseudo confidence contours around the pooled coefficient, without tau2.
  for(const sign of [-1,1])for(let i=0;i<40;i++){
   const a=ymax*i/40,b=ymax*(i+1)/40;
   p.lines.push({x1:f.theta+sign*p.q*(axis==='sei'?a:Math.sqrt(a)),y1:a,x2:f.theta+sign*p.q*(axis==='sei'?b:Math.sqrt(b)),y2:b});
  }
  p.lines.push({x1:f.theta,x2:f.theta,y1:0,y2:ymax});p.note+=' Funnel contours are pseudo confidence limits, not a publication-bias test.';return finish(p);
 };
 /* FEATURE funnel END */
 /* FEATURE labbe BEGIN */
 P.labbe=function(rows,f,opts={}){
  const p=base('labbe',rows,f,opts);p.xLabel='Control arm logit risk';p.yLabel='Treatment arm logit risk';
  function logit(a,n){const b=n-a,add=a===0||b===0?.5:0;return Math.log((a+add)/(b+add));}
  p.points=p.effects.filter(r=>r.yi!==null&&r.vi!==null).map(e=>{const r=rows[e.row-1];return {...e,x:logit(r.events_C,r.n_C),y:logit(r.events_T,r.n_T)};});
  const lo=Math.min(...p.points.flatMap(r=>[r.x,r.y])),hi=Math.max(...p.points.flatMap(r=>[r.x,r.y]));
  p.lines.push({x1:lo,y1:lo,x2:hi,y2:hi},{x1:lo,y1:lo+f.theta,x2:hi,y2:hi+f.theta});
  p.note='L’Abbe on logit-risk axes: each arm separately receives +0.5 to events and non-events only when that arm has a zero cell (metafor default). Lines: equality and pooled log OR. Equal symbols; no GLMM weights.';return finish(p);
 };
 /* FEATURE labbe END */
 /* FEATURE radial BEGIN */
 P.radial=function(rows,f,opts={}){
  const p=base('radial',rows,f,opts),center=!!opts.center;
  p.xLabel='Precision: 1 / sqrt(vi + tau²)';p.yLabel=center?'(Study log OR - pooled log OR) / sqrt(vi + tau²)':'Study log OR / sqrt(vi + tau²)';
  p.points=p.effects.filter(r=>r.yi!==null&&r.vi!==null).map(r=>({...r,x:1/Math.sqrt(r.vi+f.tau2),y:(r.yi-(center?f.theta:0))/Math.sqrt(r.vi+f.tau2)}));
  const max=Math.max(...p.points.map(r=>r.x))*1.1,slope=center?0:f.theta;
  for(const d of [-p.q,0,p.q])p.lines.push({x1:0,y1:d,x2:max,y2:slope*max+d});
  p.note+=' Radial scaling includes tau²; lines are the pooled slope and normal reference bands. No effect-size arc is drawn.';return finish(p);
 };
 /* FEATURE radial END */
 P.position=function(p,v){return {x:170+(v.x-p.xrange[0])/(p.xrange[1]-p.xrange[0])*550,y:p.kind==='forest'||p.down?40+(v.y-p.yrange[0])/(p.yrange[1]-p.yrange[0])*p.height:40+p.height-(v.y-p.yrange[0])/(p.yrange[1]-p.yrange[0])*p.height};};
 const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 P.svg=function(p){
  const pos=v=>P.position(p,v),line=l=>{const a=pos({x:l.x1,y:l.y1}),b=pos({x:l.x2,y:l.y2});return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="currentColor"/>`;};
  let s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 ${p.height+120}" role="img" aria-label="${esc(p.kind)} plot"><title>${esc(p.kind)} plot, ${p.level}% limits</title><rect width="800" height="${p.height+120}" fill="white"/><g fill="#123b52" color="#607380" font-family="sans-serif" font-size="12">`;
  s+=p.lines.map(line).join('');
  p.points.forEach(v=>{const a=pos(v);if(v.lo!==undefined)s+=line({x1:v.lo,x2:v.hi,y1:v.y,y2:v.y});
   s+=`<circle data-x="${v.x}" data-y="${v.y}" cx="${a.x}" cy="${a.y}" r="4"><title>${esc(v.label)}: x=${v.x}; y=${v.y}${v.lo===undefined?'':`; OR=${Math.exp(v.x)} (${Math.exp(v.lo)}, ${Math.exp(v.hi)})`}</title></circle>`;
   // The margin holds 22 characters. A longer label is cut with a visible mark and kept whole in its tooltip
   // (two labels that differ only after character 22 were printed identically, with no sign of the cut).
   if(p.kind==='forest'){const full=String(v.label),cut=full.length>22;s+=`<text x="5" y="${a.y}" >${esc(cut?full.slice(0,21)+'\u2026':full)}${cut?`<title>${esc(full)}</title>`:''}</text>`;}
  });
  if(p.pooled){const v=p.pooled,a=pos(v),lo=pos({x:v.lo,y:v.y}),hi=pos({x:v.hi,y:v.y});s+=`<polygon points="${lo.x},${a.y} ${a.x},${a.y-6} ${hi.x},${a.y} ${a.x},${a.y+6}"><title>Pooled OR ${Math.exp(v.x)} (${Math.exp(v.lo)}, ${Math.exp(v.hi)})</title></polygon><text x="5" y="${a.y}">Pooled GLMM</text>`;}
  for(let i=0;i<=4;i++){
   const x=p.xrange[0]+(p.xrange[1]-p.xrange[0])*i/4,y=p.yrange[0]+(p.yrange[1]-p.yrange[0])*i/4;
   s+=`<text x="${pos({x,y:0}).x}" y="${p.height+65}">${x.toPrecision(3)}</text>`;
   if(p.kind!=='forest')s+=`<text x="115" y="${pos({x:0,y}).y}">${y.toPrecision(3)}</text>`;
  }
  return s+`<text x="200" y="${p.height+95}">${esc(p.xLabel)}</text><text x="170" y="20">${esc(p.yLabel)}</text></g></svg>`;
 };
 function mount(){
  const doc=root.document,section=doc.createElement('section');section.className='panel';section.setAttribute('aria-label','Optional GLMM plots');
  function el(t,s,parent){const e=doc.createElement(t);e.textContent=s||'';parent.appendChild(e);return e;}
  const details=el('details','',section);el('summary','Optional forest, funnel, L’Abbe and radial plots',details);
  el('p','Independent plot data. Copy Studies, enter matching fitted log OR, SE and tau² from R or an analysis, then Draw. Fractional counts and NA are accepted. No fit runs automatically. UM.RS remains R-only.',details);
  const ta=el('textarea','',el('label','Plot data: label, events_T, n_T, events_C, n_C ',details));ta.rows=8;
  const copy=el('button','Copy current Studies',details);copy.type='button';
  const inputs={};for(const [k,title,val] of [['theta','Fitted log OR',''],['se_theta','Fitted log OR SE',''],['tau2','Fitted tau²',''],['level','Confidence level (%)','95']]){inputs[k]=el('input','',el('label',title+' ',details));inputs[k].value=val;}
  const useFit=el('button','Use batch-1 fit and studies',details);useFit.type='button';
  function select(label,choices){const e=el('select','',el('label',label+' ',details));choices.forEach(([v,s])=>{el('option',s,e).value=v;});return e;}
  const kind=select('Plot',[['forest','Forest'],['funnel','Funnel'],['labbe','L’Abbe'],['radial','Radial']]),axis=select('Funnel vertical axis',[['sei','Standard error'],['vi','Variance']]),center=select('Radial centering',[['no','Uncentered'],['yes','Centered']]);
  const run=el('button','Draw optional plot',details);run.type='button';const status=el('p','',details);status.setAttribute('role','status');const box=el('div','',details);
  function clear(){box.replaceChildren();status.textContent='Inputs changed. Draw optional plot to refresh.';}
  useFit.addEventListener('click',()=>{if(!lastFit){status.textContent='Run a successful batch-1 optional analysis first.';return;}
   ta.value=lastFit.rows.map(r=>[r.label,r.events_T,r.n_T,r.events_C,r.n_C].join(',')).join('\n');
   for(const k of ['theta','se_theta','tau2'])inputs[k].value=String(lastFit.fit[k]);clear();
  });
  copy.addEventListener('click',()=>{ta.value=doc.getElementById('src').value;clear();});details.addEventListener('input',clear);details.addEventListener('change',clear);
  run.addEventListener('click',()=>{box.replaceChildren();try{
   const v={};for(const [k,e] of Object.entries(inputs)){if(!e.value.trim())throw Error(`${k}: blank value`);v[k]=Number(e.value);}
   const p=P[kind.value](B.parse(ta.value),v,{level:v.level,axis:axis.value,center:center.value==='yes'});
   // SVG interpolations are numerical or escaped. No unescaped label enters HTML.
   box.innerHTML=P.svg(p);el('p',p.note,box);
   for(const r of p.omitted)el('p',`Row ${r.row} (${r.label}): ${r.reason}`,box);
   const table=el('table','',box);el('caption','Exact plotted coordinates (labels and omissions retained)',table);
   const tr=el('tr','',el('thead','',table));['Row','Study','x','y','Lower','Upper'].forEach(s=>el('th',s,tr).scope='col');const body=el('tbody','',table);
   for(const r of p.points){const tr=el('tr','',body);[r.row,r.label,r.x,r.y,r.lo??'',r.hi??''].forEach(v=>el('td',String(v),tr));}
   status.textContent=`${p.points.length} studies plotted; ${p.omitted.length} omitted.`;
  }catch(e){status.textContent=e.message;}});
  doc.body.appendChild(section);
  const first=doc.querySelector('section[aria-label="Optional GLMM parity tools"]');
  if(first){for(const event of ['input','change','click'])first.addEventListener(event,()=>{lastFit=null;},true);}
  const second=doc.querySelector('section[aria-label="Optional study correction tools"]');
  if(second){
   const d=second.querySelector('details'),button=el('button','Use matching batch-1 fit for residuals',d);button.type='button';
   const message=el('p','',d);message.setAttribute('role','status');
   button.addEventListener('click',()=>{try{
    if(!lastFit)throw Error('Run a successful batch-1 optional analysis first.');
    const data=second.querySelector('textarea'),pooled=Array.from(second.querySelectorAll('label')).find(e=>e.textContent.startsWith('Fitted pooled log OR')).querySelector('input');
    if(!P.matchRows(B.parse(data.value),lastFit.rows))throw Error('Studies differ from the batch-1 fit. Copy the same selected studies first; typed coefficients remain available.');
    pooled.value=String(lastFit.fit.theta);pooled.dispatchEvent(new root.Event('input',{bubbles:true}));
    message.textContent='Copied matching batch-1 log OR. Click Calculate study effects.';
   }catch(e){message.textContent=e.message;}});
  }
 }
 if(node)module.exports=P;else{root.AlmRareParityB3=P;if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',mount);else mount();}
})(typeof window!=='undefined'?window:globalThis);
