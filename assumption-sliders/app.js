(function(){
 'use strict';
 const $=id=>document.getElementById(id),S=window.AlmAssumptions;
 let data=null,model=null,version=0,active=null,running=false;
 const f=x=>Number(x).toPrecision(6),threshold=()=>{if($('threshold').value.trim()==='')throw Error('Enter a clinical threshold.');const x=Number($('threshold').value);if(!Number.isFinite(x))throw Error('Clinical threshold must be finite.');return x;};
 const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
 const example='study,yi,sei,rob\nArtificial A,0.5,0.1,high\nArtificial B,0.3,0.2,some\nArtificial C,-0.1,0.15,low\nArtificial D,0.1,0.2,low';
 const binary='study,events1,n1,events0,n0,me,mc,rob\nArtificial A,0,40,5,40,10,5,high\nArtificial B,3,50,9,50,10,5,low\nArtificial C,4,45,8,45,10,5,some';
 const cluster='study,yi,sei,cluster\nArtificial A1,.1,.2,A\nArtificial A2,.2,.2,A\nArtificial B1,-.1,.3,B\nArtificial B2,.2,.2,B\nArtificial C1,.3,.2,C\nArtificial C2,.2,.3,C\nArtificial D1,.1,.2,D\nArtificial D2,.4,.3,D';
 function resultText(r){return `Pooled estimate ${f(r.mu)}; 95% ${r.interval||'CI'} ${f(r.lo)} to ${f(r.hi)}. `+(r.interval==='CrI'?(r.lo>0||r.hi<0?'Credible interval excludes':'Credible interval contains'):(r.lo>0||r.hi<0?'Statistically significant: CI excludes':'Not statistically significant: CI contains'))+` 0. Estimate is ${r.mu>=threshold()?'at or above':'below'} the clinical threshold ${f(threshold())}.`+(r.omitted?' Omitted: '+r.omitted+'.':'');}
 function methodsSpec(){
  if(!active)return {blocked:'Load valid data and select an assumption.'};
  const id=active.control.id,coreModel=['method','hk','leave','influence','correction','imorE','imorC'].includes(id);
  const usedMethod=id==='method'?active.value:model.method,usedInterval=id==='hk'?active.value:S.HK[model.hk];
  return {k:active.fit.k,measure:'GEN',assumption:'One-factor sensitivity; effects and thresholds are on the analysis scale. Null = 0.',
   extraMethods:[active.control.label+' = '+active.value+'. '+active.control.note,...(coreModel?['This result uses '+usedMethod+' and '+usedInterval+'.']:[]),'Effect measure: '+data.measure+'; analysis scale: '+data.scale+'.'],
   resultsText:resultText(active.fit),coveredByExtra:['model (','confidence interval method']};
 }
 const panel=window.AlmMethodsPanel.mount({container:'#methods',page:'Assumption sliders',getSpec:methodsSpec,filename:'assumption-sliders-methods'});
 function invalidate(message){version++;running=false;active=null;$('stop').disabled=true;$('find').disabled=!model;$('active-result').textContent=message;$('latency').textContent='';panel.refresh();}
 function update(d,x,focus=true){
  const start=performance.now(),out=$('value-'+d.id),res=$('result-'+d.id);
  out.textContent=d.values?d.values[x]:f(x);
  try{const fit=model.evaluate(d.id,x);res.textContent=resultText(fit);if(focus){active={control:d,value:out.textContent,fit};$('active-result').textContent=d.label+': '+res.textContent;panel.refresh();}const ms=performance.now()-start;if(focus)$('latency').textContent=`Last slider update (fit + DOM): ${ms.toFixed(2)} ms.`;window.__assumptionLastUpdateMs=ms;}
  catch(e){res.textContent='Unavailable: '+e.message;if(focus){active=null;$('active-result').textContent=res.textContent;$('latency').textContent='';panel.refresh();}}
 }
 function render(){
  $('cards').replaceChildren();
  for(const d of model.controls){
   const card=document.createElement('article');card.className='card'+(d.disabled?' disabled':'');card.id='card-'+d.id;
   const label=document.createElement('label');label.htmlFor='slider-'+d.id;label.textContent=d.label;card.append(label);
   const note=document.createElement('p');note.className='subtle';note.textContent=d.note;card.append(note);
   const output=document.createElement('output');output.id='value-'+d.id;output.htmlFor='slider-'+d.id;card.append(output);
   const slider=document.createElement('input');slider.type='range';slider.id='slider-'+d.id;slider.min=d.min;slider.max=d.max;slider.step=d.values?'1':'any';slider.value=d.value;slider.disabled=!!d.disabled;slider.setAttribute('aria-describedby','result-'+d.id);card.append(slider);
   const res=document.createElement('p');res.id='result-'+d.id;res.className='result';card.append(res);
   const tips=document.createElement('div');tips.className='tips';tips.id='tips-'+d.id;tips.textContent=d.disabled||'Find tipping points to see where this conclusion changes.';card.append(tips);
   $('cards').append(card);slider.addEventListener('input',()=>update(d,+slider.value));
   if(d.disabled){output.textContent='Not available for this input';res.textContent=d.disabled;}else update(d,d.value,false);
  }
  const first=model.controls.find(d=>!d.disabled);if(first)update(first,first.value);
 }
 function rebuild(){
  invalidate('Updating analysis…');
  try{threshold();model=S.model(data,{method:$('method').value,hk:+$('hk').value,favorPositive:$('favor').value==='positive'});render();$('find').disabled=false;$('fragility').disabled=!data.binary;$('search-status').textContent='Ready. Each card has its own result and reference model.';}
  catch(e){model=null;$('cards').replaceChildren();$('error').textContent=e.message;$('find').disabled=true;$('fragility').disabled=true;invalidate('No valid analysis.');}
 }
 async function load(){
  invalidate('Reading input…');$('error').textContent='';model=null;data=null;$('cards').replaceChildren();$('find').disabled=true;$('fragility').disabled=true;
  try{await window.AlmRVEEigen.ready;data=S.parse($('data').value);$('input-note').textContent=`Loaded ${data.studies.length} effect rows. Measure: ${data.measure}; analysis scale: ${data.scale}. `+data.findings.map(x=>x.msg||x.message||x.text||x.code).join(' ');rebuild();}
  catch(e){$('error').textContent=e.message;$('input-note').textContent='Input refused; no rows were silently dropped.';invalidate('Input refused.');}
 }
 function describe(p,d){
  // Read from the slider's starting value: a point below it is reached by moving down, so the state beyond it is the one on its left.
  const down=!d.values&&p.value<d.value,value=d.values?p.label||d.values[p.value]:f(p.value),what=`${d.label} ${d.values?'changes to':down?'falls to':'rises to'} ${value}`;
  if(p.kind==='estimate')return `The pooled estimate crosses or reaches the null when ${what}.`;
  if(p.kind==='clinical')return `The estimate crosses or reaches the clinical threshold (${f(threshold())}) when ${what}.`;
  const beyond=down?p.before:p.after,after=Array.isArray(beyond)?beyond[1]:beyond;
  if(d.id==='prior')return `The credible interval ${after===true?'starts containing':after===false?'stops containing':'reaches'} the null when ${what}.`;
  return after===true?`The result stops being statistically significant when ${what}.`:after===false?`The result becomes statistically significant when ${what}.`:`The confidence interval reaches the null when ${what}.`;
 }
 async function search(){
  let q;try{q=threshold();}catch(e){$('error').textContent=e.message;return;}
  const run=++version,m=model;running=true;$('find').disabled=true;$('stop').disabled=false;
  for(const d of m.controls){
   if(d.disabled)continue;
   $('search-status').textContent='Finding tipping points: '+d.label+'…';
   const result=await S.findTips(x=>m.evaluate(d.id,x),d,q,{yield:pause,cancelled:()=>run!==version});
   if(run!==version)return;
   const host=$('tips-'+d.id);host.replaceChildren();
   const lines=result.points.map(p=>describe(p,d));
   if(result.status==='incomplete')lines.push('Search incomplete: '+result.refused.length+' values were refused by the engine. '+result.refused[0].reason+' No conclusion is asserted across those gaps.');
   else if(!result.points.length)lines.push(`No tipping point found in the allowed range ${d.values?'of displayed choices':f(d.min)+' to '+f(d.max)}${d.values?' (all choices checked).':'; scan spacing '+f(result.resolution)+'. The finite scan cannot prove that no crossing exists between samples.'}`);
   for(const text of lines){const p=document.createElement('p');p.textContent=text;host.append(p);}
   host.dataset.status=result.status;
  }
  running=false;$('find').disabled=false;$('stop').disabled=true;$('search-status').textContent='Search complete. Read the limits and any refused ranges under each slider.';
 }
 $('load').onclick=load;
 for(const [id,value] of [['example',example],['binary-example',binary],['cluster-example',cluster]])$(id).onclick=()=>{$('data').value=value;load();};
 $('file').onchange=async()=>{try{const file=$('file').files[0];if(file){$('data').value=await file.text();await load();}}catch(e){$('error').textContent=e.message;}};
 $('data').oninput=()=>{model=null;data=null;invalidate('Input changed. Analyse the table again.');$('cards').replaceChildren();$('fragility').disabled=true;};
 for(const id of ['method','hk','threshold','favor'])$(id).oninput=()=>{if(data)rebuild();};
 $('find').onclick=()=>search().catch(e=>{invalidate('Search failed.');$('search-status').textContent=e.message;});
 $('stop').onclick=()=>{version++;running=false;$('find').disabled=!model;$('stop').disabled=true;$('search-status').textContent='Search stopped. Completed cards remain; unfinished cards have no new claim.';};
 $('fragility').onclick=async()=>{const m=model,run=++version;$('fragility').disabled=true;$('search-status').textContent='Calculating the greedy event path; this preparation can take longer than a slider update…';await pause();try{const r=m.prepareFragility();if(run!==version)return;render();$('search-status').textContent=r.FI===null?'No significance flip found along the greedy event path.':'Greedy event path ready: '+r.FI+' event changes to its first significance flip (upper bound, not proven minimum).';}catch(e){$('search-status').textContent=e.message;}finally{$('fragility').disabled=!data||!data.binary;$('find').disabled=!model;$('stop').disabled=true;}};
 window.__assumptions={getModel:()=>model,load,search};
})();
