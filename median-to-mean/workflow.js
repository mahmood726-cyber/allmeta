(function () {
'use strict';
const fields=['n','a','q1','m','q3','b'];
const required={C1:['a','q1','m','q3','b'],C2:['a','m','b'],C3:['q1','m','q3']};
const el=id=>document.getElementById(id);
function syncFields(scenario) {
 for(const key of fields)el(key).disabled=key!=='n' && !(required[scenario]||[]).includes(key);
}
function number(value) {
 const s=String(value).trim();
 return /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s)?Number(s):NaN;
}
function validate(raw) {
 const keys=required[raw.scenario];
 if(!keys)return {error:'scenario: choose C1, C2 or C3.',fields:['scenario']};
 for(const key of ['n',...keys]) if(!Number.isFinite(number(raw[key]))) return {error:key+': enter a finite number; blank values and decimal commas are refused. Use a decimal point.',fields:[key]};
 for(let i=1;i<keys.length;i++) if(number(raw[keys[i-1]])>number(raw[keys[i]])) return {error:keys[i-1]+' and '+keys[i]+': quantiles must be in increasing order (ties allowed).',fields:[keys[i-1],keys[i]]};
 return {warning:keys.some((key,i)=>i && number(raw[key])===number(raw[keys[i-1]]))?'Equal quantiles may reflect rounding or a concentrated distribution. Check the source; a zero SD does not establish absence of variation.':''};
}
// Field-level diagnostics for the manual form. Writes #input-check and aria-invalid; returns the check.
let lastCheck={}, lastRaw=null;
function flag(raw) {
 const check=validate(raw), box=el('input-check');
 for(const key of check.fields||[])el(key).setAttribute('aria-invalid','true');
 box.textContent=check.error?'Input check: '+check.error+' No estimate is shown; check the source.':check.warning||'';
 lastCheck=check; lastRaw=Object.assign({},raw); return check;
}
function parseCSV(text) {
 const lines=String(text).replace(/^\uFEFF/,'').trim().split(/\r?\n/);
 if(lines.length!==2)throw Error('CSV: provide one header and one data row. Multiple studies are not combined.');
 const delimiter=lines[0].includes(';')?';':lines[0].includes('\t')?'\t':',';
 const cells=line=>line.split(delimiter).map(s=>s.trim()).map(s=>/^"[^"\r\n]*"$/.test(s)?s.slice(1,-1):s);
 const headers=cells(lines[0]).map(s=>s.toLowerCase()),values=cells(lines[1]);
 if((delimiter!==',' && values.some(v=>/\d,\d/.test(v))) || /"[+-]?\d+,\d+"/.test(lines[1]))throw Error('CSV line 2: decimal-comma numbers are refused. Replace decimal commas with decimal points.');
 if(headers.length!==values.length)throw Error('CSV line 2: field count differs from the header; decimal-comma values are refused. Use decimal points.');
 const raw={};
 headers.forEach((key,i)=>{
  if(![...fields,'scenario'].includes(key))throw Error('CSV line 1: unknown field '+key+'. Use n,a,q1,m,q3,b and optional scenario.');
  if(Object.hasOwn(raw,key))throw Error('CSV line 1: duplicate field '+key+'.');
  raw[key]=values[i];
 });
 if(!raw.scenario) {
  const has=k=>raw[k]!==undefined && raw[k]!=='';
  raw.scenario=has('a')&&has('b')&&has('q1')&&has('q3')?'C1':has('a')&&has('b')&&!has('q1')&&!has('q3')?'C2':has('q1')&&has('q3')&&!has('a')&&!has('b')?'C3':'';
 }
 const check=validate(raw);
 if(check.error)throw Error('CSV line 2, '+check.error);
 for(const key of fields)if(raw[key]!==undefined && raw[key]!=='' && !Number.isFinite(number(raw[key])))throw Error('CSV line 2, '+key+': enter a finite number.');
 const n=number(raw.n);
 if(!Number.isSafeInteger(n)||n<2)throw Error('CSV line 2, n: enter a whole number of at least 2 within exact integer precision.');
 return raw;
}
function exportResult() {
 const results=window.__almLastM2M();
 if(!results)return {};
 const scenario=results.scenario;
 return Object.assign({},results,{inputs:window.__almM2MInputs(),enteredInputs:lastRaw && Object.assign({},lastRaw),
  diagnostics:Object.assign({},lastCheck),warningHTML:el('warn-slot').innerHTML,
  fivenum:typeof window.__almM2MFivenum==='function'?window.__almM2MFivenum():null,
  build:window.AlmBuildInfo || {version:'unknown'},
  formulas:(results.estimates||[]).map((r,i)=>({source:r.source,formula:scenario+' '+(['Wan mean + Wan SD','Luo mean + Wan SD',scenario==='C3'?'Luo mean + Wan SD (Shi-labelled alias)':'Luo mean + Shi SD'][i])}))});
}
async function bundle() {
 const results=window.__almLastM2M(),inputs=window.__almM2MInputs();
 if(!results || results.refused)throw Error('Estimate valid inputs before exporting results.');
 if(lastRaw && ['scenario',...fields].some(k=>el(k).value!==lastRaw[k]))throw Error('Inputs changed since the last Estimate. Press Estimate, then download.');
 if(lastCheck.error)throw Error('Input check failed ('+lastCheck.error+') Correct the flagged field and press Estimate before exporting.');
 // Clone synchronously so an edit during hashing cannot mix two analyses.
 const payload=JSON.parse(JSON.stringify({schema:'median-to-mean-reproducibility-v1',appVersion:'p24-workflow-1',
  build:window.AlmBuildInfo || {version:'unknown'},referencePackage:{name:'metaBLUE',version:'1.0.0',verification:'reference manual only; package not executed for this export'},
  inputs,enteredInputs:lastRaw,diagnostics:lastCheck,fivenum:typeof window.__almM2MFivenum==='function'?window.__almM2MFivenum():null,formulas:exportResult().formulas,settings:{scenario:inputs.scenario,displayDecimals:3,methods:results.estimates.map(r=>r.source)},results,warnings:el('warn-slot').textContent}));
 if(!window.crypto || !window.crypto.subtle)throw Error('SHA-256 is unavailable. Open this app on localhost or HTTPS to export a checksummed analysis.');
 const digest=await window.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
 return {payload,checksumAlgorithm:'SHA-256',checksum:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')};
}
function csv(bundle) {
 const p=bundle.payload;
 const quote=x=>'"'+String(x===undefined || x===null?'':x).replace(/"/g,'""')+'"';
 const header=['source','mean','sd',...fields,'scenario','app_version','settings_json','build_json','warnings','sha256','payload_json'];
 const rows=p.results.estimates.map(r=>[r.source,r.mean,r.sd,...fields.map(k=>p.inputs[k]),p.inputs.scenario,p.appVersion,JSON.stringify(p.settings),JSON.stringify(p.build),p.warnings,bundle.checksum,JSON.stringify(p)]);
 return [header,...rows].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
}
function download(text,type,name) {
 const url=URL.createObjectURL(new Blob([text],{type}));
 const a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function importText(text) {
 try {
  const raw=parseCSV(text);
  for(const key of fields)el(key).value=raw[key]===undefined?'':raw[key];
  el('scenario').value=raw.scenario; window.runCalc();
  el('import-status').textContent=window.__almLastM2M().refused?'CSV line 2 was refused; see the input check.':'Imported CSV line 2 as '+raw.scenario+'. Results updated.';
 } catch(e) {el('import-status').textContent=e.message+' Existing inputs and results were retained.';}
}
function wire() {
 el('btn-import').addEventListener('click',()=>importText(el('csv-input').value));
 el('csv-file').addEventListener('change',async function(){
  const file=this.files && this.files[0]; if(!file)return;
  try {if(file.size>100000)throw Error('CSV file exceeds the 100 KB input limit.');importText(await file.text());}
  catch(e){el('import-status').textContent=e.message+' Existing inputs and results were retained.';}
  this.value='';
 });
 for(const format of ['json','csv'])el('export-'+format).addEventListener('click',async()=>{
  try {const b=await bundle();download(format==='json'?JSON.stringify(b,null,2)+'\n':csv(b),format==='json'?'application/json':'text/csv','median-to-mean-results.'+format);el('export-status').textContent='Downloaded '+format.toUpperCase()+' with SHA-256 of the compact JSON payload.';}
  catch(e){el('export-status').textContent=e.message;}
 });
}
window.M2MWorkflow={number,validate,flag,parseCSV,bundle,csv,wire,syncFields,exportResult};
})();
