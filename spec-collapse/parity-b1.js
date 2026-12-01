/* Opt-in single-model diagnostics. No change to the 36-specification analysis.
 * DL + normal 95% intervals on the input analysis scale; local/offline only. */
(function (root) {
  'use strict';
  const core = root.AlmMaCore || (typeof require === 'function' && require('../shared/ma-core.js'));
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function validate(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('No studies to analyse.');
    return rows.map((s,i) => {
      const row = s.row || i+1;
      if (!Number.isFinite(s.est)) throw new Error(`Row ${row}: invalid effect ${s.est}`);
      if (!Number.isFinite(s.se) || s.se === 0 || !Number.isFinite(s.se*s.se) || s.se*s.se===0)
        throw new Error(`Row ${row}: invalid SE ${s.se}; DL needs a finite positive sampling variance.`);
      return {...s, se:Math.abs(s.se), row, label:s.label || `Row ${row}`};
    });
  }
  function pool(rows) {
    const d=validate(rows);
    const fit=core.pool(d.map(s=>s.est),d.map(s=>s.se*s.se),{method:'DL'});
    for(const key of ['mu','se','ciLo','ciHi','tau2','Q','I2'])
      if(!Number.isFinite(fit[key])) throw new Error(`Rows ${d.map(s=>s.row).join(', ')}: non-finite ${key}; check input magnitudes.`);
    return fit;
  }
  function xScale(x,domain) { return 190+490*(x-domain[0])/(domain[1]-domain[0]); }
  function domainFor(values) {
    const lo=Math.min(...values), hi=Math.max(...values), pad=(hi-lo)*.08 || 1;
    return [lo-pad,hi+pad];
  }
  function forest(rows) {
    const d=validate(rows), fit=pool(d), z=core._qnorm(.975);
    const points=d.map((s,i)=>({...s,effect:s.est,lo:s.est-z*s.se,hi:s.est+z*s.se,y:40+i*28}));
    const domain=domainFor(points.flatMap(p=>[p.lo,p.hi]).concat([fit.ciLo,fit.ciHi]));
    points.forEach(p=>{p.x=xScale(p.effect,domain);p.xLo=xScale(p.lo,domain);p.xHi=xScale(p.hi,domain);});
    return {points,domain,fit};
  }
  function forestSVG(out) {
    const y=40+out.points.length*28, h=y+70, x=v=>xScale(v,out.domain);
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Forest plot: DL with normal 95% confidence intervals" viewBox="0 0 740 ${h}" style="width:100%;max-width:1000px;color:inherit"><title>Study effects and DL pooled estimate, 95% confidence intervals</title>`+
      out.points.map(p=>`<g><title>${escape(p.label)}: ${p.effect} [${p.lo}, ${p.hi}]</title><text x="8" y="${p.y+4}" fill="currentColor">${escape(p.label.length>23?p.label.slice(0,22)+'…':p.label)}</text><line x1="${p.xLo}" x2="${p.xHi}" y1="${p.y}" y2="${p.y}" stroke="currentColor"/><circle cx="${p.x}" cy="${p.y}" r="4" fill="currentColor"/></g>`).join('')+
      `<text x="8" y="${y+4}" fill="currentColor">DL pooled</text><polygon data-effect="${out.fit.mu}" points="${x(out.fit.ciLo)},${y} ${x(out.fit.mu)},${y-7} ${x(out.fit.ciHi)},${y} ${x(out.fit.mu)},${y+7}" fill="currentColor"/>`+axis(out.domain,y+25)+`</svg>`;
  }
  function axis(domain,y) {
    return `<line x1="190" x2="680" y1="${y}" y2="${y}" stroke="currentColor"/>`+
      [0,.25,.5,.75,1].map(t=>{const v=domain[0]+t*(domain[1]-domain[0]);return `<text x="${xScale(v,domain)}" y="${y+18}" text-anchor="middle" fill="currentColor" font-size="11">${v.toPrecision(3)}</text>`;}).join('')+
      `<text x="435" y="${y+38}" text-anchor="middle" fill="currentColor" font-size="12">Effect (input analysis scale)</text>`;
  }
  // CSV with quoted labels, including doubled quotes. Errors retain physical line numbers.
  function parse(text) {
    const rows=[], omitted=[];
    text.split(/\r?\n/).forEach((line,i)=>{
      if(!line.trim() || line.trim().startsWith('#')) return;
      const fields=[];let value='',quoted=false;
      for(let j=0;j<line.length;j++) {
        const c=line[j];
        if(c==='"') {if(quoted&&line[j+1]==='"'){value+='"';j++;}else quoted=!quoted;}
        else if((c===','||c==='\t')&&!quoted){fields.push(value.trim());value='';}
        else value+=c;
      }
      fields.push(value.trim());
      if(quoted||fields.length<2) throw new Error(`Row ${i+1}: invalid CSV ${line}`);
      if(fields.slice(0,2).some(v=>v==='NA'||v==='NaN')) {omitted.push(i+1);return;}
      const number=v=>/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)?Number(v):NaN;
      const est=number(fields[0]),se=number(fields[1]);
      if(!Number.isFinite(est)||!Number.isFinite(se)) throw new Error(`Row ${i+1}: invalid effect/SE ${fields.slice(0,2).join(', ')}`);
      rows.push({est,se,label:fields.slice(2).join(', ')||`Row ${i+1}`,row:i+1});
    });
    return {rows:validate(rows),omitted};
  }
  const api={forest,forestSVG,pool,parse,escape,xScale,domainFor,axis,validate};
  root.AlmSpecParity=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  if(typeof document!=='undefined') {
    const section=document.createElement('section');
    section.className='panel'; section.setAttribute('aria-label','Optional single-model diagnostics');
    section.style.margin='1rem';
    section.innerHTML='<details><summary>Optional single-model diagnostics</summary><p>Separate DL analysis with normal 95% confidence intervals. Uses the current study text; does not alter the multiverse. Effects stay on the input analysis scale. Negative SE is squared as in R; NA rows are omitted and named.</p><button type="button" id="parity-run">Run diagnostics</button><p id="parity-status" role="status" aria-live="polite"></p><div id="parity-output"></div></details>';
    document.body.appendChild(section);
    const input=document.getElementById('data'), output=document.getElementById('parity-output'), status=document.getElementById('parity-status');
    function invalidate() { output.innerHTML=''; status.textContent='Inputs changed. Press Run diagnostics to refresh.'; }
    input.addEventListener('input',invalidate);
    document.getElementById('btn-example').addEventListener('click',invalidate);
    document.getElementById('parity-run').addEventListener('click',()=>{
      output.innerHTML='';
      try {
        const parsed=parse(input.value), out=forest(parsed.rows);
        status.textContent=`${out.fit.k} studies; DL pooled effect ${out.fit.mu}, 95% CI [${out.fit.ciLo}, ${out.fit.ciHi}].`+(parsed.omitted.length?` Omitted NA rows: ${parsed.omitted.join(', ')}.`:'');
        output.innerHTML='<h2>Forest plot</h2>'+forestSVG(out);
        if(api.renderExtra) output.innerHTML+=api.renderExtra(parsed.rows);
      } catch(e) {output.innerHTML='';status.textContent=e.message;}
    });
  }
})(typeof window!=='undefined'?window:globalThis);
