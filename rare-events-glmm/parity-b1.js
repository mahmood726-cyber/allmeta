/* Optional P30 tools. No default fit, result, or shared engine is modified. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const G = node ? require('../shared/rare-events-glmm.js') : root.AlmRareEventsGLMM;
  const S = node ? require('../shared/stats-qt.js') : root.AlmStats;
  const api = { controls: [], outputs: [] };
  function count(value, row, field) {
    const n = Number(value);
    if (!String(value).trim() || !Number.isSafeInteger(n) || n < 0)
      throw Error(`Row ${row}, ${field}: invalid count ${value}`);
    return n;
  }
  api.parse = function (text, mapping) {
    if (mapping !== 'totals') throw Error('Unknown input mapping');
    const rows = [];
    String(text).split(/\r\n|\r|\n/).forEach((line, i) => {
      if (!line.trim() || line.trim().startsWith('#')) return;
      const p = line.split(',').map(s => s.trim());
      if (p.length !== 5) throw Error(`Row ${i+1}: expected label and four counts; got ${line}`);
      // Explicit column names only: never mistake a malformed first study for a header.
      if (!rows.length && /^(label|study)$/i.test(p[0]) &&
          /^(events_T|ai)$/i.test(p[1]) && /^n_T$/i.test(p[2]) &&
          /^(events_C|ci)$/i.test(p[3]) && /^n_C$/i.test(p[4])) return;
      const v = p.slice(1).map((s,j) => count(s,i+1,['events_T','n_T','events_C','n_C'][j]));
      const nT = v[1];
      const nC = v[3];
      if (![nT,nC].every(n=>Number.isSafeInteger(n)&&n>0) || v[0]>nT || v[2]>nC)
        throw Error(`Row ${i+1}: invalid total or events exceed total (${p.slice(1).join(', ')})`);
      rows.push({label:p[0],events_T:v[0],n_T:nT,events_C:v[2],n_C:nC});
    });
    if (!rows.length) throw Error('No study rows supplied');
    return rows;
  };
  api.analyze = function (text, opts) {
    if (!['UM.FS','CM.AL','CM.EL'].includes(opts.model)) throw Error('UM.RS remains R-only');
    let rows = api.parse(text,opts.mapping);
    if (api.subset) rows = api.subset(rows,opts.subset || '');
    const f = G.fitModel(opts.model,rows);
    if (!f.ok) throw Error(f.error || 'Fit failed');
    const out = {model:opts.model,selectedRows:rows.length,fittedRows:f.k,removedLabels:f.dropped00_labels};
    const note = G.commonEventsNote(opts.model,rows);
    if (note) out.note = note;
    api.outputs.forEach(fn=>Object.assign(out,fn(f,rows,opts)));
    return out;
  };
  function mount() {
    const doc=root.document;
    const section=doc.createElement('section');
    section.className='panel'; section.setAttribute('aria-label','Optional GLMM parity tools');
    const details=doc.createElement('details');section.appendChild(details);
    function el(tag,text,parent) {const e=doc.createElement(tag);if(text)e.textContent=text;(parent||details).appendChild(e);return e;}
    el('summary','Optional input and inference tools');
    el('p','Independent analysis: copy the current Studies data, choose options, then Run optional analysis. Existing results above are unchanged. Counts must be non-negative safe integers; totals must be positive. CSV labels cannot contain commas.');
    const opts={};
    function select(key,label,choices) {
      const l=el('label',label+' ');const s=el('select','',l);
      choices.forEach(([value,text])=>{const o=el('option',text,s);o.value=value;});opts[key]=s;return s;
    }
    // The non-events mapping is held until fractional/missing-count R semantics are supported.
    opts.mapping={value:'totals'};
    el('p','Columns: label, events_T, n_T, events_C, n_C. Uses the existing integer-count input contract.');
    select('model','Optional model',[['UM.FS','UM.FS'],['CM.AL','CM.AL'],['CM.EL','CM.EL']]);
    const label=el('label','Optional study data');const ta=el('textarea','',label);ta.rows=8;
    ta.setAttribute('aria-label','Optional study data');
    const copy=el('button','Copy current Studies');copy.type='button';
    function copyCurrent() {ta.value=doc.getElementById('src').value;opts.mapping.value='totals';}
    let seeded=false;
    details.addEventListener('toggle',()=>{if(details.open&&!seeded){copyCurrent();seeded=true;}});
    api.controls.forEach(c=>{
      if(c.choices) select(c.key,c.label,c.choices);
      else {const l=el('label',c.label+' '),input=el('input','',l);input.type='text';input.value=c.value||'';opts[c.key]=input;}
    });
    const run=el('button','Run optional analysis');run.type='button';
    const result=el('pre');result.style.whiteSpace='pre-wrap';result.setAttribute('role','status');
    const tableBox=el('div');
    function invalidate(){result.textContent='Options changed. Run optional analysis to refresh.';tableBox.replaceChildren();}
    details.addEventListener('input',invalidate);details.addEventListener('change',invalidate);
    copy.addEventListener('click',()=>{copyCurrent();invalidate();});
    run.addEventListener('click',()=>{
      result.textContent='';tableBox.replaceChildren();
      try {
        const values=Object.fromEntries(Object.entries(opts).map(([k,e])=>[k,e.value]));
        const output=api.analyze(ta.value,values);
        const effects=output.studyEffects;delete output.studyEffects;
        result.textContent=JSON.stringify(output,null,2);
        if(effects){
          const table=el('table','',tableBox);el('caption','Study effects: log OR and sampling variance; +0.5 to all four cells only when any cell is zero. These corrections do not enter the GLMM likelihood.',table);
          const tr=el('tr','',el('thead','',table));
          ['Study','Log OR','Variance','GLMM eligible'].forEach(s=>{const th=el('th',s,tr);th.scope='col';});
          const body=el('tbody','',table);
          effects.forEach(r=>{const row=el('tr','',body);[r.label,r.yi,r.vi,r.eligible?'yes':'no'].forEach(v=>el('td',String(v),row));});
        }
      } catch(e) {result.textContent=e.message;}
    });
    // Last element: no existing plot/table is displaced. User text only uses textContent.
    doc.body.appendChild(section);
  }

  api.subset = function (rows, selection) {
    if (!selection.trim()) return rows.slice();
    const indices = selection.split(',').map(s=>Number(s.trim()));
    indices.forEach(i=>{if(!Number.isInteger(i)||i<1||i>rows.length)throw Error(`Subset row ${i} is outside 1..${rows.length}`);});
    return rows.filter((_,i)=>indices.includes(i+1));
  };
  api.controls.push({key:'subset',label:'Include row numbers (comma-separated; blank = all)'});


  api.standardError = function (f) {
    if (!f.ok || !Number.isFinite(f.theta) || !Number.isFinite(f.se_theta) || f.se_theta<=0)
      throw Error('A finite successful fit with positive SE is required');
    return f.se_theta;
  };
  api.outputs.push(f=>({logOR:f.theta,standardErrorLogOR:api.standardError(f)}));


  // Complementary normal probability, evaluated directly in the small tail.
  function normalTwoSided(z) {
    if(z===0)return 1;
    const x=Math.abs(z)/Math.SQRT2,t=1/(1+0.5*x);
    return Math.min(1,t*Math.exp(-x*x-1.26551223+t*(1.00002368+t*(0.37409196+t*(0.09678418+t*(-0.18628806+t*(0.27886807+t*(-1.13520398+t*(1.48851587+t*(-0.82215223+t*0.17087277))))))))));
  }
  api.zTest = function (f) {const statistic=f.theta/api.standardError(f);return {statistic,p:normalTwoSided(statistic),distribution:'normal'};};
  api.outputs.push(f=>({coefficientZ:api.zTest(f)}));


  function levelValue(level) {
    const l=Number(level);
    if(!Number.isFinite(l)||l<=0||l>=100)throw Error(`Confidence level must be between 0 and 100 (got ${level})`);
    // 0.95 is a proportion, not 0.95 per cent: metafor reads level = 0.95 as 95%, and the UM.RS panel refuses it too.
    if(l<1)throw Error(`Type the confidence level in per cent, e.g. 95 (got ${level}; metafor would read it as a proportion)`);
    return l;
  }
  function critical(level) {return -S.qnorm((1-levelValue(level)/100)/2);}
  api.confidence = function (f,level) {const width=critical(level)*api.standardError(f);return {level:levelValue(level),lo:f.theta-width,hi:f.theta+width,scale:'log OR',distribution:'normal'};};
  api.controls.push({key:'level',label:'Confidence level (%)',value:'95'});
  api.outputs.push((f,rows,o)=>({confidence:api.confidence(f,o.level)}));


  function degrees(f) {if(!Number.isInteger(f.k)||f.k<2)throw Error('Positive k-1 degrees of freedom required');return f.k-1;}
  api.tTest = function (f,level) {
    const se=api.standardError(f),df=degrees(f),statistic=f.theta/se;
    const q=-S.qt((1-levelValue(level)/100)/2,df),width=q*se;
    return {statistic,p:2*S.pt(-Math.abs(statistic),df),df,se,lo:f.theta-width,hi:f.theta+width,level:levelValue(level),scale:'log OR',distribution:'t (k-1 df); no HKSJ adjustment'};
  };
  api.controls.push({key:'inference',label:'Additional coefficient inference',["choices"]:[['z','Normal only'],['t','Also Student t (k-1 df)']]});
  api.outputs.push((f,rows,o)=>o.inference==='t'?{coefficientT:api.tTest(f,o.level)}:{});


  api.prediction = function (f,level,test) {
    const se=api.standardError(f);
    if(!Number.isFinite(f.tau2)||f.tau2<0)throw Error('A finite non-negative between-study variance is required');
    if(!['z','t'].includes(test))throw Error('Unknown prediction distribution');
    const q=test==='t'?-S.qt((1-levelValue(level)/100)/2,degrees(f)):critical(level);
    const width=q*Math.sqrt(f.tau2+se*se);
    return {lo:f.theta-width,hi:f.theta+width,level:levelValue(level),scale:'log OR',distribution:test==='t'?'t (k-1 df)':'normal',method:test==='t'?'t (k-1 df) with variance tau2 + SE^2 (Cochrane Handbook); metafor predict.rma uses this only for test="t", its default uses the normal quantile':'metafor default predict.rma (normal quantile); variance = tau2 + SE^2'};
  };
  api.controls.push({key:'prediction',label:'Prediction interval',choices:[['no','Off'],['yes','Show intercept-only PI']]});
  // The displayed PI always uses t(k-1): with the normal quantile a PI equals the CI whenever tau2 = 0, which says no more
  // than the CI. api.prediction(f, level, 'z') stays available for the metafor-default parity tests.
  api.outputs.push((f,rows,o)=>o.prediction==='yes'?{prediction:api.prediction(f,o.level,'t')}:{});


  api.studyEffects = function (rows) {
    return rows.map(r=>{
      let a=r.events_T,b=r.n_T-a,c=r.events_C,d=r.n_C-c;
      const eligible=!((a===0&&c===0)||(b===0&&d===0));
      if([a,b,c,d].some(v=>v===0)){a+=0.5;b+=0.5;c+=0.5;d+=0.5;}
      return {label:r.label,yi:Math.log(a)+Math.log(d)-Math.log(b)-Math.log(c),vi:1/a+1/b+1/c+1/d,eligible};
    });
  };
  api.controls.push({key:'effects',label:'Study effect table',choices:[['no','Off'],['yes','Show log OR and sampling variance']]});
  api.outputs.push((f,rows,o)=>o.effects==='yes'?{studyEffects:api.studyEffects(rows)}:{});

  // FEATURE EXTENSIONS
  if(node) module.exports=api;
  else {root.AlmRareParity=api;if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',mount);else mount();}
})(typeof window!=='undefined'?window:globalThis);
