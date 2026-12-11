/* P20 batch 3: metafor 5.2-1 escalc MN, SMN, MC, SMCC; LS variances.
 * See PARITY_BATCH.md for formulas, references and validation limits. */
(function () {
  'use strict';
  const Z = 1.959963984540054;
  const single = ['mi', 'sdi', 'ni'];
  const paired = ['m1i', 'm2i', 'sd1i', 'sd2i', 'ni', 'ri'];
  const labels = {mi:'Mean (mi)', sdi:'SD (sdi)', ni:'Sample size / complete pairs (ni)',
    m1i:'Time 1 mean (m1i)', m2i:'Time 2 mean (m2i)', sd1i:'Time 1 SD (sd1i)',
    sd2i:'Time 2 SD (sd2i)', ri:'Within-person correlation (ri)'};
  const names = {MN:'Raw mean', SMN:'Standardized mean', MC:'Raw mean change', SMCC:'Mean change standardized by change SD'};
  function fields(m) { return m === 'MC' || m === 'SMCC' ? paired : single; }
  function compute(measure, values, correct = true) {
    if (!Object.hasOwn(names, measure)) throw new RangeError('Unknown measure.');
    if (typeof correct !== 'boolean') throw new RangeError('Correction must be true or false.');
    const v = {};
    fields(measure).forEach(k => {
      if (!Number.isFinite(values[k])) throw new RangeError('Enter a finite number for ' + k + '.');
      v[k] = values[k];
    });
    const n = v.ni, isPair = fields(measure) === paired;
    const standardized = measure === 'SMN' || measure === 'SMCC';
    if (!Number.isSafeInteger(n) || n < 1) throw new RangeError('Sample size must be a safe whole number of at least 2.');
    // escalc computes vi from ni = 1 regardless; one observation has no SD, so the page refuses and says why.
    if (n < 2) throw new RangeError('Sample size must be a whole number of at least 2: a standard deviation needs at least 2 observations (escalc would still compute a variance for ni = 1).');
    if (standardized && correct && n < 3) throw new RangeError('Exact Hedges correction needs at least 3 observations or complete pairs.');
    let mean, sd;
    if (isPair) {
      if (v.sd1i < 0 || v.sd2i < 0) throw new RangeError('Both SDs must be non-negative.');
      if (v.ri < -1 || v.ri > 1) throw new RangeError('Within-person correlation must be between -1 and 1.');
      mean = v.m1i - v.m2i;
      // Stable sum of non-negative terms: s1^2+s2^2-2*r*s1*s2.
      sd = Math.hypot(v.sd1i - v.sd2i, Math.sqrt(2 * (1-v.ri)) * Math.sqrt(v.sd1i) * Math.sqrt(v.sd2i));
    } else {
      if (v.sdi < 0) throw new RangeError('SD must be non-negative.');
      mean = v.mi; sd = v.sdi;
    }
    if (standardized && !(sd > 0)) throw new RangeError(isPair ? 'Standardization needs a positive change SD; these inputs imply zero change SD.' : 'Standardization needs a positive SD.');
    let yi = mean, vi = (sd / Math.sqrt(n)) ** 2;
    if (standardized) {
      const helper = window.AlmEffectAccuracy;
      if (correct && (!helper || typeof helper.hedgesJ !== 'function')) throw new RangeError('Hedges correction helper is unavailable.');
      yi = (correct ? helper.hedgesJ(n-1) : 1) * (mean / sd);
      vi = 1/n + yi*yi/(2*n);
    }
    const sei = Math.sqrt(vi), lb = yi-Z*sei, ub = yi+Z*sei;
    if (![yi,vi,sei,lb,ub].every(Number.isFinite)) throw new RangeError('Inputs exceed the finite numerical range; rescale the measurement units.');
    return {measure, inputs:v, correct, yi,vi,sei,lb,ub,
      warning: standardized && correct && n-1 > 100000 ? 'Large df: Hedges correction uses 1 - 3/(4*df - 1), the existing numerical helper approximation, rather than an exact gamma ratio.' : vi === 0 ? 'Zero sampling variance: the Wald interval collapses to the estimate; inverse-variance pooling is undefined.' : ''};
  }
  function sensitivity(measure, v, correct = true) {
    if (fields(measure) !== paired) return [];
    return [...new Set([-0.5, 0, 0.5, 0.9, v.ri])].sort((a,b)=>a-b).map(ri => {
      try { return {ri, result:compute(measure, {...v, ri}, correct)}; }
      catch (e) { if (!(e instanceof RangeError)) throw e; return {ri, error:e.message}; }
    });
  }
  function rScript(r) {
    if (!r) return '';
    const args = fields(r.measure).map(k=>k+' = '+String(r.inputs[k])).join(', ');
    const lines = ['# Batch 3: reference metafor 5.2-1; actual installed version printed below.',
      'if (!requireNamespace("metafor", quietly = TRUE)) not_checked("batch 3", "metafor unavailable") else {',
      '  print(packageVersion("metafor"))',
      '  b3 <- metafor::escalc(measure = "'+r.measure+'", '+args+', correct = '+(r.correct?'TRUE':'FALSE')+', vtype = "LS")',
      '  b3s <- summary(b3, level = 95)'];
    for (const [key, expr] of Object.entries({yi:'b3$yi',vi:'b3$vi',sei:'b3s$sei',lb:'b3s$ci.lb',ub:'b3s$ci.ub'}))
      lines.push('  check("batch 3: '+key+'", as.numeric('+expr+'), '+String(r[key])+')');
    lines.push('}');
    sensitivity(r.measure, r.inputs, r.correct).forEach(row => {
      if (row.result) lines.push('# Sensitivity ri = '+row.ri+'\n'+rScriptSingle(row.result));
    });
    return lines.join('\n');
  }
  // Same R call for sensitivity, without recursively generating a sensitivity table.
  function rScriptSingle(r) {
    const args=fields(r.measure).map(k=>k+' = '+r.inputs[k]).join(', ');
    return 'if (requireNamespace("metafor", quietly = TRUE)) {\n'+
      '  b3sens <- metafor::escalc(measure = "'+r.measure+'", '+args+', correct = '+(r.correct?'TRUE':'FALSE')+', vtype = "LS")\n'+
      '  check("batch 3 sensitivity yi (r='+r.inputs.ri+')", as.numeric(b3sens$yi), '+r.yi+')\n'+
      '  check("batch 3 sensitivity vi (r='+r.inputs.ri+')", as.numeric(b3sens$vi), '+r.vi+')\n}';
  }
  function init() {
    const root=document.getElementById('parity-b3');
    if (!root) return;
    // HTML here is constant developer-owned markup. All values and messages use textContent.
    root.innerHTML='<h2>Single-group means and paired changes</h2><p class="hint">metafor escalc: MN, SMN, MC and SMCC; LS variance and Wald 95% intervals. Paired change is time 1 minus time 2. Use the number of complete pairs.</p>'+ 
      '<div class="grid-2"><label><span class="lbl">Measure</span><select id="b3-measure"></select></label><label><span class="lbl">Small-sample correction (SMN / SMCC)</span><select id="b3-correct"><option value="true">Hedges correction (exact through df 100000)</option><option value="false">Uncorrected (correct = FALSE)</option></select></label></div>'+ 
      '<div id="b3-inputs" class="grid-2"></div><button type="button" id="b3-compute" class="primary">Compute mean / change</button>'+ 
      '<p id="b3-message" role="status" aria-live="polite"></p><div id="b3-output"></div><div id="b3-sensitivity"></div>';
    const el=id=>document.getElementById(id), sel=el('b3-measure');
    Object.entries(names).forEach(([value,label])=>{const o=document.createElement('option');o.value=value;o.textContent=value+' — '+label;sel.appendChild(o);});
    function clear(message) {
      api.result=null; el('b3-output').textContent='';el('b3-sensitivity').textContent='';
      el('b3-message').className='note'; el('b3-message').textContent=message;
    }
    function renderFields() {
      el('b3-inputs').textContent='';
      fields(sel.value).forEach(k=>{
        const label=document.createElement('label'), span=document.createElement('span'), input=document.createElement('input');
        span.className='lbl';span.textContent=labels[k];input.id='b3-'+k;input.type='number';input.step=k==='ni'?'1':'any';
        label.appendChild(span);label.appendChild(input);el('b3-inputs').appendChild(label);
      });
      el('b3-correct').disabled=sel.value==='MN'||sel.value==='MC';
    }
    // keys: data-q of each column (full-precision data-value beside the shown text, as in es-plus.js); rowR: data-r per row.
    function table(target, headers, rows, keys, rowR) {
      const wrap=document.createElement('div');wrap.style.overflowX='auto';
      const t=document.createElement('table'), head=document.createElement('thead'), body=document.createElement('tbody');
      const tr=document.createElement('tr');
      headers.forEach(h=>{const th=document.createElement('th');th.scope='col';th.textContent=h;tr.appendChild(th);});head.appendChild(tr);
      rows.forEach((row,i)=>{const tr=document.createElement('tr');if(rowR)tr.dataset.r=String(rowR[i]);
        row.forEach((value,j)=>{const td=document.createElement('td');td.textContent=typeof value==='number'?value.toPrecision(8):value;
          if(keys&&keys[j]&&typeof value==='number'){td.dataset.q=keys[j];td.dataset.value=String(value);if(rowR)td.dataset.r=String(rowR[i]);}
          tr.appendChild(td);});body.appendChild(tr);});
      t.appendChild(head);t.appendChild(body);wrap.appendChild(t);target.appendChild(wrap);
    }
    sel.addEventListener('change',()=>{clear('Measure changed: enter data and compute.');renderFields();});
    root.addEventListener('input',()=>clear('Inputs changed: compute again to update results and R export.'));
    el('b3-correct').addEventListener('change',()=>clear('Correction changed: compute again.'));
    el('b3-compute').addEventListener('click',()=>{
      clear('');
      try {
        const v={};fields(sel.value).forEach(k=>{const e=el('b3-'+k);v[k]=e.value.trim()===''||e.validity.badInput?NaN:Number(e.value);});
        const r=compute(sel.value,v,el('b3-correct').value==='true');api.result=r;
        table(el('b3-output'),['Measure','Estimate yi','Variance vi','SE','95% lower','95% upper'],[[r.measure,r.yi,r.vi,r.sei,r.lb,r.ub]],[null,'yi','vi','sei','ci.lb','ci.ub']);
        el('b3-message').textContent=r.warning||'Computed. Included in Download R script / Verify in R above.';
        const rows=sensitivity(r.measure,r.inputs,r.correct);
        if (rows.length) {
          const p=document.createElement('p');p.className='hint';p.textContent='Correlation sensitivity: assumed r = -0.5, 0, 0.5, 0.9 plus your input. These are scenarios, not estimated correlations. Other inputs are held fixed.';
          el('b3-sensitivity').appendChild(p);
          table(el('b3-sensitivity'),['Assumed r','Estimate yi','Variance vi','95% lower','95% upper'],rows.map(x=>x.result?[x.ri,x.result.yi,x.result.vi,x.result.lb,x.result.ub]:[x.ri,x.error,'—','—','—']),
            [null,'sens.yi','sens.vi','sens.ci.lb','sens.ci.ub'],rows.map(x=>x.ri));
        }
      } catch(e) { if (!(e instanceof RangeError)) throw e;clear('Refused: '+e.message);el('b3-message').className='note err'; }
    });
    renderFields();
  }
  const api={compute,sensitivity,rScript,result:null,init};window.ParityB3=api;
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',init);else init();
})();
