/* Opt-in split marginals. Shared histogram engine is unchanged; density kernel
 * below is the P32 direct-convolution algorithm, kept local to avoid changing P32. */
(function () {
 'use strict';
 const commonJS=typeof module==='object' && module.exports;
 const histogramAPI=commonJS?require('./parity-b2.js'):window.AlmGoshParityB2;
 function density(values, adjust = 1) {
  if (!Array.isArray(values) || values.length < 2) throw Error('Density needs at least two values');
  values.forEach((v,i)=>{if(typeof v !== 'number' || !Number.isFinite(v)) throw Error('Density row '+(i+1)+' has invalid value '+String(v));});
  if(typeof adjust !== 'number' || !Number.isFinite(adjust) || adjust<=0) throw Error('Density adjust has invalid value '+String(adjust));
  const a=values.slice().sort((x,y)=>x-y), n=a.length;
  const quantile=p=>{const h=(n-1)*p,j=Math.floor(h);return a[j]+(h-j)*((a[j+1]??a[j])-a[j]);};
  const mean=a.reduce((s,x)=>s+x,0)/n;
  const sd=Math.sqrt(a.reduce((s,x)=>s+(x-mean)**2,0)/(n-1));
  let scale=Math.min(sd,(quantile(.75)-quantile(.25))/1.34);
  if(!scale) scale=sd || Math.abs(a[0]) || 1;
  const bw=.9*scale*n**(-.2)*adjust, from=a[0]-3*bw,to=a[n-1]+3*bw;
  const low=from-4*bw,high=to+4*bw,step=(high-low)/511;
  if(!(bw>0) || !Number.isFinite(step) || !(step>0)) throw Error('Density bandwidth or range exceeds numerical precision for these values');
  const mass=new Float64Array(512),smooth=new Float64Array(512),kernel=new Float64Array(512);
  for(const v of a){const p=(v-low)/step,j=Math.floor(p),f=p-j;mass[j]+=(1-f)/n;if(j+1<512)mass[j+1]+=f/n;}
  for(let j=0;j<512;j++)kernel[j]=Math.exp(-.5*(j*step/bw)**2)/(bw*Math.sqrt(2*Math.PI));
  for(let i=0;i<512;i++)for(let j=0;j<512;j++)smooth[i]+=mass[j]*kernel[Math.abs(i-j)];
  const x=[],y=[];
  for(let i=0;i<512;i++){
   const v=i===511?to:from+i*(to-from)/511,p=(v-low)/step,j=Math.floor(p),f=p-j;
   x.push(v);y.push(smooth[j]+f*(smooth[j+1]-smooth[j]));
  }
  return {x,y,bw,adjust,n};
 }
 function split(rows,k,out,axis='estimate') {
  // R round(): nearest even for exact half ties (out is a one-based study).
  const floor=Math.floor(out),selected=out-floor===.5?floor+(floor%2):Math.round(out);
  if(typeof out!=='number'||!Number.isFinite(out)||selected<1||selected>k)
   throw Error('Highlight study has invalid value '+String(out)+'; choose 1 through '+k);
  if(!['estimate','I2','QE','H2','tau2','tau'].includes(axis))throw Error('Unknown axis '+String(axis));
  if(!Array.isArray(rows)||!rows.length)throw Error('No subset rows to split');
  rows.forEach((r,i)=>{
   if(!Array.isArray(r.members)||!r.members.length||new Set(r.members).size!==r.members.length||r.members.some(m=>!Number.isInteger(m)||m<1||m>k))throw Error('Subset row '+(i+1)+' has invalid membership '+String(r.members));
   if(typeof r[axis]!=='number'||!Number.isFinite(r[axis]))throw Error('Subset row '+(i+1)+' has invalid '+axis+' value '+String(r[axis]));
  });
  const breaks=histogramAPI.resolveBreaks(rows.map(r=>r[axis]),{kind:'Sturges'}).breaks;
  const groups=[false,true].map(included=>{
   const values=rows.filter(r=>r.members.includes(selected)===included).map(r=>r[axis]);
   if(values.length<2)throw Error('Study '+selected+' '+(included?'included':'excluded')+' group has '+values.length+' subset values; density needs at least two. Increase draws.');
   return {included,n:values.length,hist:histogramAPI.histogram(values,breaks),kde:density(values)};
  });
  return {selected,axis,breaks,groups};
 }
 // Width <= 0 suppresses density lines, as plot.gosh.rma (including negatives).
 function styles(text,border){
  const parts=String(text).split(',');
  if(parts.length>2||parts.some(v=>v.trim()===''||!Number.isFinite(Number(v))))throw Error('Density line width has invalid value '+String(text)+'; use one or two finite numbers');
  const width=parts.map(Number);if(width.length===1)width.push(width[0]);
  if(!Array.isArray(border)||border.length!==2||border.some(v=>v!=='none'&&!/^#[0-9a-f]{6}$/i.test(v)))throw Error('Histogram border has invalid value '+String(border)+'; use the color pickers or no border');
  return {width,border:border.slice()};
 }
 const api={split,styles};
 if(commonJS)module.exports=api;
 if(typeof document==='undefined')return;
 const el=id=>document.getElementById(id),panel=el('alm-parity-p33');if(!panel)return;
 panel.innerHTML='<details><summary>Optional study-split histograms and densities</summary><p>Common Sturges breaks, with each group independently normalized as metafor. Blue excludes the selected study; red includes it. Subsets overlap and are not independent observations. Uses the current page inputs and its sampling.</p><label>Highlight study (one-based row) <input id="p33-study" type="number" value="1" step="any"></label> <label>Heterogeneity <select id="p33-axis"><option value="I2">I² (%)</option><option value="QE">Q</option><option value="H2">H²</option><option value="tau2">τ² (DL)</option><option value="tau">τ (DL)</option></select></label> <label>Estimate border <input id="p33-xborder" type="color" value="#eeeeee"></label> <label>Heterogeneity border <input id="p33-yborder" type="color" value="#eeeeee"></label> <label><input id="p33-no-border" type="checkbox">No borders</label> <label>Density line width (one or two values; zero or negative hides) <input id="p33-width" type="text" value="2"></label> <button type="button" id="p33-run">Draw split marginals</button><p id="p33-status" role="status"></p><div id="p33-plots"></div><details><summary>Split bin counts and density coordinates</summary><pre id="p33-data" style="overflow:auto"></pre></details></details>';
 let key=null;
 const inputKey=()=>window.AlmGoshSummary.inputsKey()+'|'+el('p33-study').value+'|'+el('p33-axis').value+'|'+JSON.stringify(['p33-xborder','p33-yborder','p33-width'].map(id=>el(id).value))+'|'+el('p33-no-border').checked;
 function clear(message){key=null;el('p33-plots').replaceChildren();el('p33-data').textContent='';el('p33-status').textContent=message;}
 function node(tag,attrs,text){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;}
 function draw(s,label,border,width){
  const svg=node('svg',{viewBox:'0 0 600 240',role:'img','aria-label':label+' split histogram and density'});
  const lo=Math.min(s.breaks[0],...s.groups.map(g=>g.kde.x[0])),hi=Math.max(s.breaks.at(-1),...s.groups.map(g=>g.kde.x.at(-1)));
  const peak=Math.max(...s.groups.flatMap(g=>[...g.hist.density,...g.kde.y]));
  const x=v=>40+540*(v-lo)/(hi-lo),y=v=>200-160*v/peak;
  for(const g of s.groups){
   const color=g.included?'#ff0000':'#0000ff';
   g.hist.counts.forEach((count,i)=>{
    const bar=node('rect',{x:x(s.breaks[i]),y:y(g.hist.density[i]),width:x(s.breaks[i+1])-x(s.breaks[i]),height:200-y(g.hist.density[i]),fill:color,'fill-opacity':.5,stroke:border});
    bar.append(node('title',{},(g.included?'Included':'Excluded')+': '+count+' subsets; density '+g.hist.density[i]));svg.append(bar);
   });
  }
  if(width>0)for(const g of s.groups)svg.append(node('polyline',{points:g.kde.x.map((v,i)=>x(v)+','+y(g.kde.y[i])).join(' '),fill:'none',stroke:g.included?'#ff0000':'#0000ff','stroke-opacity':.9,'stroke-width':width}));
  for(const [a,b,t] of [[40,16,label+' — study '+s.selected],[40,232,String(lo)],[400,232,String(hi)],[0,40,peak.toPrecision(3)],[0,200,'0']])svg.append(node('text',{x:a,y:b,'font-size':11,fill:'currentColor'},t));
  return svg;
 }
 el('p33-run').addEventListener('click',()=>{
  clear('');
  try{
   const s=window.AlmGoshSummary.capture(),out=el('p33-study').value.trim()===''?NaN:Number(el('p33-study').value),axis=el('p33-axis').value;
   if(s.model!=='DL'&&axis.startsWith('tau'))throw Error('Axis '+axis+' requires the DL model');
   const style=styles(el('p33-width').value,['p33-xborder','p33-yborder'].map(id=>el('p33-no-border').checked?'none':el(id).value));
   const x=split(s.rows,s.k,out,'estimate'),y=split(s.rows,s.k,out,axis);
   el('p33-plots').append(draw(x,'Estimate',style.border[0],style.width[0]),draw(y,axis,style.border[1],style.width[1]));
   el('p33-data').textContent=JSON.stringify({estimate:x,heterogeneity:y,style},null,1);
   key=inputKey();el('p33-status').textContent='Study '+x.selected+': '+x.groups[1].n+' included (red), '+x.groups[0].n+' excluded (blue); '+(s.sampled?'page sampling.':'all non-empty subsets.');
  }catch(e){clear('Refused: '+e.message);}
 });
 for(const id of ['src','model','n-sample','p33-study','p33-axis','p33-xborder','p33-yborder','p33-no-border','p33-width'])for(const event of ['input','change'])el(id).addEventListener(event,()=>clear('Inputs changed. Draw split marginals again.'));
 setInterval(()=>{if(key && key!==inputKey())clear('Inputs changed. Draw split marginals again.');},300);
})();
