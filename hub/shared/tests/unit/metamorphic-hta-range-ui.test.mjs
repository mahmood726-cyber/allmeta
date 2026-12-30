// Recorded DOM contract: actual input parser, run handler, engine, display and CSV exporter.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {MetaAnalysisMethods}=require('../../../../HTA/src/engine/metaMethods.js');
const {HTAAdvancedSynthesis}=require('../../../../HTA/src/ui/advancedSynthesis.js');
globalThis.MetaAnalysisMethods=MetaAnalysisMethods;
const els=new Map();
const element=()=>({value:undefined,textContent:'',innerHTML:'',disabled:false,children:[],
  replaceChildren(){this.children=[];},appendChild(child){this.children.push(child);},
  style:{setProperty(k,v){this[k]=v;}}});
const el=id=>{
  if(id.endsWith('-chart'))return null;
  if(!els.has(id))els.set(id,element());
  return els.get(id);
};
globalThis.document={getElementById:el,querySelectorAll:()=>[],createElement:element};
for(const method of ['DL','REML','PM'])test(`HTA ${method} UI: valid export agrees; rescaling beyond range clears fit and shows refusal`,async()=>{
  els.clear();
  const ui=Object.create(HTAAdvancedSynthesis.prototype);
  Object.assign(ui,{fits:{ma:null,nma:null,pb:null},generation:{ma:0,nma:0,pb:0},plots:new Map(),app:{showLoading(){},hideLoading(){},showToast(){}}});
  el('ma-tau-method').value=method;
  const input=[-.4,.1,.6,.2].map((effect,i)=>({study:`S${i}`,effect,se:.15+.03*i}));
  el('ma-data-input').value=JSON.stringify(input);
  await ui.runMA();
  assert.ok(ui.fits.ma,el('ma-analysis-message').textContent);
  const r=ui.fits.ma.results.random;
  assert.equal(el('ma-pooled-effect').textContent,r.effect.toFixed(4));
  assert.equal(el('btn-export-ma-csv').disabled,false);
  let csv;
  ui.download=(_name,text)=>{csv=text;};ui.exportCSV('ma');
  assert.ok(csv.includes(`"${r.effect}"`));assert.ok(csv.includes(`"${r.ci_lower}"`));
  for(const c of [1e160,1e-160]){
    el('ma-data-input').value=JSON.stringify(input.map(s=>({...s,effect:s.effect*c,se:s.se*c})));
    await ui.runMA();
    assert.equal(ui.fits.ma,null);
    assert.equal(el('btn-export-ma-csv').disabled,true);
    assert.equal(el('ma-results').style.display,'none');
    assert.match(el('ma-analysis-message').textContent,/numerical range.*rescale/i);
  }
});
