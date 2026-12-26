/* Opt-in axis labels for the existing page's subset fits. No fitting changes.
 * Measure names are static terminology observed from metafor 5.2-1
 * plot.gosh.rma by tests/p34-axis-oracle.R; they do not transform input values.
 */
(function () {
 'use strict';
 const MEASURES = {
  "ABT": "Transformed Cronbach's alpha",
  "AHW": "Transformed Cronbach's alpha",
  "ARAW": "Cronbach's alpha",
  "AS": "Arcsine Transformed Risk Difference",
  "AUC": "Area under the Curve",
  "AUCCN": "Area under the Curve",
  "AUCN": "Area under the Curve",
  "CLES": "Common Language Effect Size",
  "CLESCN": "Common Language Effect Size",
  "CLESN": "Common Language Effect Size",
  "COR": "Correlation Coefficient",
  "CVLN": "Log Coefficient of Variation",
  "CVR": "Log Coefficient of Variation Ratio",
  "CVRC": "Log Coefficient of Variation Ratio",
  "D2OR": "Log Odds Ratio",
  "D2ORL": "Log Odds Ratio",
  "D2ORN": "Log Odds Ratio",
  "GEN": "Overall Estimate",
  "HD": "Hazard Difference",
  "HR": "Log Hazard Ratio",
  "IR": "Incidence Rate",
  "IRD": "Incidence Rate Difference",
  "IRFT": "Freeman-Tukey Transformed Incidence Rate",
  "IRLN": "Log Incidence Rate",
  "IRR": "Log Incidence Rate Ratio",
  "IRS": "Square Root Transformed Incidence Rate",
  "IRSD": "Square Root Transformed Incidence Rate Difference",
  "MC": "Mean Change",
  "MD": "Mean Difference",
  "MN": "Mean",
  "MNLN": "Log Mean",
  "MPOR": "Log Odds Ratio",
  "MPORC": "Log Odds Ratio",
  "MPORM": "Log Odds Ratio",
  "MPPETO": "Log Odds Ratio",
  "MPRD": "Risk Difference",
  "MPRR": "Log Risk Ratio",
  "OR": "Log Odds Ratio",
  "OR2D": "Standardized Mean Difference",
  "OR2DL": "Standardized Mean Difference",
  "OR2DN": "Standardized Mean Difference",
  "PAS": "Arcsine Transformed Proportion",
  "PBIT": "Standardized Mean Difference",
  "PCOR": "Partial Correlation Coefficient",
  "PETO": "Log Odds Ratio",
  "PFT": "Double Arcsine Transformed Proportion",
  "PHI": "Phi Coefficient",
  "PLN": "Log Proportion",
  "PLO": "Log Odds",
  "POMPMC": "POMP Mean Change",
  "POMPMD": "POMP Mean Difference",
  "POMPMN": "POMP Mean",
  "PR": "Proportion",
  "PRZ": "Probit Transformed Proportion",
  "R2": "Coefficient of Determination",
  "R2F": "Coefficient of Determination",
  "RBIS": "Correlation Coefficient",
  "RD": "Risk Difference",
  "REH": "Log Relative Excess Heterozygosity",
  "ROM": "Log Ratio of Means",
  "ROMC": "Log Ratio of Means",
  "RPB": "Point-Biserial Correlation Coefficient",
  "RR": "Log Risk Ratio",
  "RTET": "Correlation Coefficient",
  "SDLN": "Log Standard Deviation",
  "SMCC": "Standardized Mean Change",
  "SMCR": "Standardized Mean Change",
  "SMCRH": "Standardized Mean Change",
  "SMCRP": "Standardized Mean Change",
  "SMCRPH": "Standardized Mean Change",
  "SMD": "Standardized Mean Difference",
  "SMD1": "Standardized Mean Difference",
  "SMD1H": "Standardized Mean Difference",
  "SMDH": "Standardized Mean Difference",
  "SMN": "Standardized Mean",
  "SPCOR": "Semi-Partial Correlation Coefficient",
  "UCOR": "Correlation Coefficient",
  "VR": "Log Variability Ratio",
  "VRC": "Log Variability Ratio",
  "YUQ": "Yule's Q",
  "YUY": "Yule's Y",
  "ZBIS": "Fisher's z Transformed Correlation Coefficient",
  "ZCOR": "Fisher's z Transformed Correlation Coefficient",
  "ZPB": "Fisher's z Transformed Point-Biserial Correlation Coefficient",
  "ZPCOR": "Fisher's z Transformed Partial Correlation Coefficient",
  "ZPHI": "Fisher's z Transformed Phi Coefficient",
  "ZR2": "z Transformed Coefficient of Determination",
  "ZR2F": "z Transformed Coefficient of Determination",
  "ZSPCOR": "Fisher's z Transformed Semi-Partial Correlation Coefficient",
  "ZTET": "Fisher's z Transformed Correlation Coefficient"
};
 const HET = {QE:'Q',I2:'I²','I^2':'I²',H2:'H²','H^2':'H²',tau2:'τ²','tau^2':'τ²',tau:'τ'};
 function axisKey(het) {
  const matches=Object.keys(HET).filter(k=>k.startsWith(het));
  const key=Object.hasOwn(HET,het)?het:(matches.length===1?matches[0]:null);
  if(!key)throw Error('Heterogeneity axis value '+JSON.stringify(het)+' is invalid or ambiguous');
  return key.replace('^','');
 }
 function axisLabels(measure='GEN',het='I2',custom) {
  const key=axisKey(het);
  if(custom!==undefined)return [0,1].map(i=>custom[i]==null?'':String(custom[i]));
  return [Object.hasOwn(MEASURES,measure)?MEASURES[measure]:'Overall Estimate',HET[key]];
 }
 function scatter(rows,het) {
  const key=axisKey(het);
  if(!Array.isArray(rows)||!rows.length)throw Error('No current subset fits');
  const points=rows.map((r,i)=>{
   for(const field of ['estimate',key])if(typeof r[field]!=='number'||!Number.isFinite(r[field]))throw Error('Subset row '+(i+1)+' '+field+' has invalid value '+String(r[field]));
   return {x:r.estimate,y:r[key]};
  });
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  for(const p of points){xmin=Math.min(xmin,p.x);xmax=Math.max(xmax,p.x);ymin=Math.min(ymin,p.y);ymax=Math.max(ymax,p.y);}
  // Scale with halves to avoid overflow when endpoints have opposite signs.
  const unit=(v,lo,hi)=>lo===hi?.5:(v/2-lo/2)/(hi/2-lo/2);
  return {points:points.map(p=>({...p,cx:80+480*unit(p.x,xmin,xmax),cy:340-300*unit(p.y,ymin,ymax)})),xmin,xmax,ymin,ymax};
 }
 function render(doc,rows,het,labels) {
  const d=scatter(rows,het),ns='http://www.w3.org/2000/svg';
  const node=(tag,attrs,text)=>{const n=doc.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;};
  const svg=node('svg',{viewBox:'0 0 640 440',role:'img','aria-label':labels.join(' versus ')});
  svg.append(node('title',{},labels.join(' versus ')));
  svg.append(node('path',{d:'M80 40V340H560',fill:'none',stroke:'currentColor'}));
  for(const p of d.points)svg.append(node('circle',{cx:p.cx,cy:p.cy,r:2,fill:'currentColor','fill-opacity':.25}));
  for(const [x,y,t,rotate] of [[320,415,labels[0],false],[20,190,labels[1],true],[80,365,String(d.xmin),false],[560,365,String(d.xmax),false],[55,340,String(d.ymin),false],[55,40,String(d.ymax),false]]){
   const n=node('text',{x,y,'text-anchor':'middle','font-size':12,fill:'currentColor'},t);
   if(rotate)n.setAttribute('transform','rotate(-90 20 190)');
   svg.append(n);
  }
  return svg;
 }
 const api={axisLabels,scatter,render};
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(typeof document==='undefined')return;
 const el=id=>document.getElementById(id),panel=el('alm-parity-p34');if(!panel)return;
 panel.innerHTML='<details><summary>Optional axis labels</summary><p>Draw current page subset fits with measure-based or custom axis titles. Measure selection describes your input scale; it does not transform effects. For more than 15 studies this view uses the page sampling, not the streamed exact grid.</p><label>Input effect measure <select id="p34-measure"></select></label><label>Heterogeneity <select id="p34-het"><option>I2</option><option>QE</option><option>H2</option><option>tau2</option><option>tau</option></select></label><label><input type="checkbox" id="p34-custom">Use custom titles (blank titles allowed)</label><label>X title <input id="p34-x" type="text"></label><label>Y title <input id="p34-y" type="text"></label><button id="p34-run" type="button">Draw labelled plot</button><p id="p34-status" role="status" aria-live="polite"></p><div id="p34-plot"></div></details>';
 for(const [code,label] of Object.entries(MEASURES)){
  const option=document.createElement('option');option.value=code;option.textContent=code+' — '+label;el('p34-measure').append(option);
 }
 el('p34-measure').value='GEN';
 let key=null;
 const inputKey=()=>window.AlmGoshSummary.inputsKey()+'|'+JSON.stringify(['p34-measure','p34-het','p34-x','p34-y'].map(id=>el(id).value))+'|'+el('p34-custom').checked;
 function clear(message){key=null;el('p34-plot').replaceChildren();el('p34-status').textContent=message;}
 function invalidate(){if(key!==null&&key!==inputKey())clear('Inputs changed. Draw the labelled plot again.');}
 el('p34-run').addEventListener('click',()=>{
  clear('');
  try{
   const s=window.AlmGoshSummary.capture(),het=el('p34-het').value;
   if(s.model==='FE'&&het.startsWith('tau'))throw Error('Heterogeneity axis value '+JSON.stringify(het)+' cannot be plotted for a fixed-effect model');
   const labels=axisLabels(el('p34-measure').value,het,el('p34-custom').checked?[el('p34-x').value,el('p34-y').value]:undefined);
   el('p34-plot').append(render(document,s.rows,het,labels));key=inputKey();
   el('p34-status').textContent=s.n+' subset fits; '+(s.sampled?'page sampling':'all non-empty subsets')+'. Titles only; effects remain on the input scale.';
  }catch(e){clear('Refused: '+e.message);}
 });
 for(const id of ['src','model','n-sample','p34-measure','p34-het','p34-custom','p34-x','p34-y'])for(const event of ['input','change'])el(id).addEventListener(event,invalidate);
 // Programmatic edits (CSV, example, undo) may not dispatch input events.
 setInterval(invalidate,300);
})();
