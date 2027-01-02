/* Optional DL single-model sensitivity controls. The original multiverse is untouched. */
(function(root){
  'use strict';
  const base=root.AlmSpecParity || require('./parity-b1.js');
  const core=root.AlmMaCore || require('../shared/ma-core.js');
  function parse(text,input) {
    if(input==='se') return base.parse(text);
    if(input!=='vi') throw new Error(`Invalid input column value: ${input}`);
    const rows=[],omitted=[];
    text.split(/\r?\n/).forEach((line,i)=>{
      if(!line.trim()||line.trim().startsWith('#')) return;
      const fields=[];let value='',quoted=false;
      for(let j=0;j<line.length;j++) {
        const c=line[j];
        if(c==='"') {if(quoted&&line[j+1]==='"'){value+='"';j++;}else quoted=!quoted;}
        else if((c===','||c==='\t')&&!quoted){fields.push(value.trim());value='';}else value+=c;
      }
      fields.push(value.trim());
      if(quoted||fields.length<2) throw new Error(`Row ${i+1}: invalid CSV ${line}`);
      if(fields.slice(0,2).some(v=>v==='NA'||v==='NaN')) {omitted.push(i+1);return;}
      const number=v=>/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)?Number(v):NaN;
      const est=number(fields[0]),vi=number(fields[1]);
      if(!Number.isFinite(est)||!Number.isFinite(vi)||vi<=0) throw new Error(`Row ${i+1}: invalid effect/variance ${fields[0]}, ${fields[1]}; DL needs positive variance.`);
      rows.push({est,se:Math.sqrt(vi),vi,row:i+1,label:fields.slice(2).join(', ')||`Row ${i+1}`});
    });
    return {rows:base.validate(rows),omitted};
  }
  function analyze(text,options={}) {
    const original=text.split(/\r?\n/),excluded=[];
    if(options.subset!==undefined&&String(options.subset).trim()!=='') {
      const raw=String(options.subset),tokens=raw.split(',').map(v=>v.trim());
      if(tokens.some(v=>!v||!Number.isFinite(Number(v)))) throw new Error(`Invalid subset row value: ${raw}`);
      // R round(): nearest integer, ties to even.
      const ids=tokens.map(v=>{const x=Number(v),lo=Math.floor(x);return x-lo===.5?(lo%2===0?lo:lo+1):Math.round(x);});
      if(ids.some(v=>v>original.length)||ids.some(v=>v>0)&&ids.some(v=>v<0)) throw new Error(`Invalid subset row values: ${raw}; available physical rows 1 through ${original.length}.`);
      const negative=ids.some(v=>v<0);
      text=original.map((line,i)=>{
        const keep=negative?!ids.includes(-(i+1)):ids.includes(i+1);
        if(!keep&&line.trim()&&!line.trim().startsWith('#')) excluded.push(i+1);
        return keep?line:'';
      }).join('\n');
      if(!text.split('\n').some(s=>s.trim()&&!s.trim().startsWith('#'))) throw new Error(`Subset row values ${raw} select no studies.`);
    }
    const parsed=parse(text,options.input||'se'), rows=parsed.rows;
    const test=options.test || 'z';
    if(!['z','knha','adhoc'].includes(test)) throw new Error(`Invalid inference value: ${test}`);
    const supplied=options.level===undefined?95:options.level;
    if(!Number.isFinite(supplied)||supplied<0||supplied>100) throw new Error(`Invalid confidence level value: ${supplied}; use 0 through 100.`);
    const level=supplied>0&&supplied<1?Math.max(supplied,1-supplied):supplied/100;
    if(options.tau2!==undefined&&!Number.isFinite(options.tau2)) throw new Error(`Invalid supplied tau-squared value: ${options.tau2}`);
    const tau2=options.tau2===undefined?undefined:Math.max(0,options.tau2);
    const fit=core.pool(rows.map(s=>s.est),rows.map(s=>s.vi===undefined?s.se*s.se:s.vi),{method:'DL',knha:test!=='z',knhaFloor:test==='adhoc',level:level>0&&level<1?level:.95,tau2});
    // The core takes levels strictly between 0 and 1; R also gives a zero-width 0% and an unbounded 100% interval.
    if(level===0) fit.ciLo=fit.ciHi=fit.mu;
    if(level===1) {fit.ciLo=-Infinity;fit.ciHi=Infinity;}
    return {fit,rows,omitted:parsed.omitted,test:rows.length===1?'z (one study, as in R)':test,level,excluded,tauSource:tau2===undefined?'estimated DL':'supplied (negative values constrained to zero, as in R)'};
  }
  const api={analyze};root.AlmSpecParityB2=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  if(typeof document==='undefined') return;
  const panel=document.createElement('div');
  panel.setAttribute('role','region');panel.setAttribute('aria-label','Optional model sensitivity');
  panel.innerHTML='<details><summary>Optional model sensitivity</summary><p>Separate single-model DL analysis on the input scale; does not change the multiverse or earlier diagnostics. HKSJ uses t(k-1): unfloored uses Q_RE/(k-1); floored uses max(1, Q_RE/(k-1)).</p>'+
    '<label>Inference <select id="b2-test"><option value="z">Normal</option><option value="knha">HKSJ unfloored (R knha)</option><option value="adhoc">HKSJ floored (R adhoc)</option></select></label>'+
    '<label>Second input column <select id="b2-input"><option value="se">Standard error</option><option value="vi">Sampling variance (vi)</option></select></label><p>Uses the current study text: effect, SE or variance, optional label; no header. NA rows are omitted and named. This selector only affects this panel; earlier diagnostics still read SE.</p>'+
    '<label>Study subset <input id="b2-subset" type="text" placeholder="e.g. 1,3,6"></label><p>Comma-separated physical input row numbers; blank = all. Negative numbers exclude rows; do not mix signs. As in R numeric subsets, duplicates count once, zero selects nothing, and fractional indices round (ties to even). Input order is retained.</p>'+
    '<label>Supplied tau-squared <input id="b2-tau" type="number" step="any" placeholder="blank = estimate DL"></label><p>Blank estimates heterogeneity by DL; a number fixes tau-squared for this model. Negative values are constrained to zero, as in R.</p>'+
    '<label>Confidence level <input id="b2-level" type="number" value="95" min="0" max="100" step="any"></label><p>Level uses R conventions: 80 means 80%; fractions 0.95 and 0.05 both mean 95%. Endpoints 0 and 100 give zero-width and unbounded intervals. Applies only to this model interval.</p>'+
    '<button type="button" id="b2-run">Run model sensitivity</button><p id="b2-status" role="status" aria-live="polite"></p><div id="b2-output"></div></details>';
  const old=document.getElementById('parity-run');old.parentNode.insertBefore(panel,old);
  const get=id=>document.getElementById(id),output=get('b2-output'),status=get('b2-status');
  function invalidate(){output.textContent='';status.textContent='Inputs changed. Press Run model sensitivity to refresh.';}
  const controls=['data','b2-test','b2-level','b2-input','b2-subset','b2-tau'];
  for(const id of controls) {get(id).addEventListener('input',invalidate);get(id).addEventListener('change',invalidate);}
  get('btn-example').addEventListener('click',invalidate);
  get('b2-run').addEventListener('click',()=>{
    output.textContent='';
    try {
      const out=analyze(get('data').value,{test:get('b2-test').value||'z',level:get('b2-level').value.trim()===''?NaN:Number(get('b2-level').value),input:get('b2-input').value||'se',subset:get('b2-subset').value,tau2:get('b2-tau').value.trim()===''?undefined:Number(get('b2-tau').value)}),f=out.fit;
      status.textContent=`${f.k} studies; inference ${out.test}.`+(out.omitted.length?` Omitted NA rows: ${out.omitted.join(', ')}.`:'');
      status.textContent+=` Included input rows: ${out.rows.map(s=>s.row).join(', ')}.`+(out.excluded.length?` Excluded rows: ${out.excluded.join(', ')}.`:'');
      output.textContent=`Effect ${f.mu}; SE ${f.se}; ${out.level*100}% CI [${f.ciLo}, ${f.ciHi}]; tau-squared ${f.tau2} (${out.tauSource}).`;
    } catch(e) {status.textContent=e.message;}
  });
})(typeof window!=='undefined'?window:globalThis);
