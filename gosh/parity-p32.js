/* Optional Gaussian marginal density. Independent linear binning and direct
 * convolution (512 bins), followed by interpolation to the R density grid.
 * No FFT dependency, no changes to the existing analysis or its plots. */
(function () {
 'use strict';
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
 const api={density};
 if(typeof module==='object' && module.exports)module.exports=api;
 if(typeof document==='undefined')return;
 const el=id=>document.getElementById(id),panel=el('alm-parity-p32');if(!panel)return;
 panel.innerHTML='<details><summary>Optional kernel density lines</summary><p>Gaussian marginal density of the current page subset fits, as metafor. Overlapping subsets are not independent observations. Sampling uses the page draws.</p><label>Bandwidth adjust <input id="p32-adjust" type="number" value="1" step="any"></label> <button type="button" id="p32-run">Draw density lines</button><p id="p32-status" role="status"></p><div id="p32-plots"></div></details>';
 let key=null;
 const inputKey=()=>window.AlmGoshSummary.inputsKey()+'|'+el('p32-adjust').value;
 function clear(message){key=null;el('p32-plots').replaceChildren();el('p32-status').textContent=message;}
 function draw(d,label){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),line=document.createElementNS(ns,'polyline');
  svg.setAttribute('viewBox','0 0 600 220');svg.setAttribute('role','img');svg.setAttribute('aria-label',label+' Gaussian kernel density');
  const peak=Math.max(...d.y),span=d.x[511]-d.x[0];
  line.setAttribute('points',d.x.map((x,i)=>(30+540*(x-d.x[0])/span)+','+(190-160*d.y[i]/peak)).join(' '));
  line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','2');svg.append(line);
  for(const [x,y,text] of [[30,15,label+' density; bandwidth '+d.bw.toPrecision(5)],[30,210,String(d.x[0])],[430,210,String(d.x[511])],[0,30,peak.toPrecision(3)],[0,190,'0']]){
   const t=document.createElementNS(ns,'text');t.setAttribute('x',x);t.setAttribute('y',y);t.setAttribute('font-size','11');t.textContent=text;svg.append(t);
  }
  return svg;
 }
 el('p32-run').addEventListener('click',()=>{
  clear('');
  try{
   const adjust=el('p32-adjust').value.trim()===''?NaN:Number(el('p32-adjust').value);
   const s=window.AlmGoshSummary.capture();
   const x=density(s.rows.map(r=>r.estimate),adjust),y=density(s.rows.map(r=>r.I2),adjust);
   el('p32-plots').append(draw(x,'Estimate'),draw(y,'I² (%)'));
   key=inputKey();el('p32-status').textContent=s.n+' subset fits; '+(s.sampled?'page sampling':'all non-empty subsets')+'; adjust '+adjust+'.';
  }catch(e){clear('Refused: '+e.message);}
 });
 for(const id of ['src','model','n-sample','p32-adjust'])for(const event of ['input','change'])el(id).addEventListener(event,()=>clear('Inputs changed. Draw density lines again.'));
 setInterval(()=>{if(key && key!==inputKey())clear('Inputs changed. Draw density lines again.');},300);
})();
