/* Bias-set descriptors based on EValue's public manual and black-box oracle.
 * These are model specifications, not estimated data or calculated bias bounds.
 * Smith & VanderWeele (2019); Smith, Mathur & VanderWeele (2021).
 * Earlier calculators and their defaults are deliberately independent. */
(function(root) {
 'use strict';
 const fail=(row,value,reason)=>{throw new RangeError('Bias-set row '+row+'='+JSON.stringify(value)+': '+reason);};
 function describe(spec) {
  if(!spec||typeof spec!=='object') fail('spec',spec,'expected an object');
  let n,d,parameters,note='';
  if(spec.kind==='selection') {
   const options=spec.options==null?[]:spec.options;
   if(!Array.isArray(options)) fail('options',options,'expected an array');
   const allowed=['general','selected','S = U','decreased risk','increased risk'];
   for(const v of options) if(!allowed.includes(v)) fail('options',v,'unknown selection assumption');
   if(options.includes('selected')&&options.length>1) fail('options',options,'selected-population and general-population assumptions are incompatible');
   const su=options.includes('S = U');
   let groups=[0,1];
   if(options.includes('increased risk')) groups=[1];
   if(options.includes('decreased risk')) groups=[0];
   if(options.includes('increased risk')&&options.includes('decreased risk')) fail('options',options,'increased and decreased risk are incompatible');
   // direction assumptions
   if(options.includes('selected')) {n=2;d=1;parameters=['RRAUsS','RRUsYS'];}
   else {
    n=groups.length*(su?1:2);d=su?0:groups.length;
    parameters=groups.flatMap(g=>su?['RRSUsA'+g]:['RRUsYA'+g,'RRSUsA'+g]);
    if(!options.includes('general')) note='General-population selection is assumed.';
    // selection("S = U") names the RR_SU arguments that multi_bound() expects, while svalues.RR() and the 2019 paper use RR_UY.
    if(su) note+=(note?' ':'')+'EValue names these arguments '+parameters.join(' and ')+', but with S = U they stand for the outcome associations '+groups.map(g=>'RR_UY|A='+g).join(' and ')+' (Smith and VanderWeele 2019; EValue svalues.RR), as in the selection-bias panel. Judge them as associations of U with the outcome.';
   }
  } else if(spec.kind==='misclassification'&&spec.type==='outcome') {
   n=1;d=0;parameters=['RRAYy'];
   note='Rare-outcome and rare-exposure flags are not needed for outcome misclassification and are ignored.';
  } else if(spec.kind==='misclassification'&&spec.type==='exposure') {
   if(spec.rare_outcome!==true) fail('rare_outcome',spec.rare_outcome,'exposure misclassification requires a rare outcome');
   if(spec.rare_exposure!=null&&typeof spec.rare_exposure!=='boolean') fail('rare_exposure',spec.rare_exposure,'expected true or false');
   n=spec.rare_exposure?1:2;d=0;parameters=[spec.rare_exposure?'RRYAa':'ORYAa'];
   note=spec.rare_exposure?'Rare outcome and exposure: risk-ratio approximation.':'Rare outcome: exposure parameter is an odds ratio.';
  // other constructors
  } else fail('kind',spec.kind,'unknown bias type');
  return {oracleVersion:'EValue 4.1.4',inputs:JSON.parse(JSON.stringify(spec)),n,d,parameters,note};
 }
 const api={describe};
 if(typeof module!=='undefined'&&module.exports) module.exports=api;
 root.EValueBiasSets=api;
 if(typeof document!=='undefined') {
  const get=k=>document.getElementById('bias-set-'+k);
  // A result must not stay on screen beside inputs it was not calculated from.
  get('panel').addEventListener('input',()=>{const out=get('output');if(out.textContent) out.textContent='Inputs changed since the last result. Press the button above to calculate again.';});
  get('run').addEventListener('click',()=>{
   try {
    const mode=get('mode').value;
    let spec;
    if(['general','selected','S = U','decreased risk','increased risk'].includes(mode)) {
     const options=[mode];
     if(get('su').checked&&!options.includes('S = U')) options.push('S = U');
     spec={kind:'selection',options};
    } else if(mode==='outcome') {
     spec={kind:'misclassification',type:mode,rare_outcome:get('rare-outcome').checked,rare_exposure:get('rare-exposure').checked};
    } else if(mode==='exposure') {
     spec={kind:'misclassification',type:mode,rare_outcome:get('rare-outcome').checked,rare_exposure:get('rare-exposure').checked};
    // other modes
    } else fail('mode',mode,'unknown bias-set choice');
    get('output').textContent=JSON.stringify(describe(spec),null,2);
   } catch(e) {get('output').textContent=e.message;}
  });
 }
})(typeof globalThis==='undefined'?this:globalThis);
