/* Independent explicit-break histograms; see PARITY_BATCH.md for scope and formulas. */
(function () {
  'use strict';
  function values(a) {
    if (!Array.isArray(a) || !a.length || a.some(x => typeof x !== 'number' || !Number.isFinite(x)))
      throw Error('Empty or non-finite histogram values refused');
    return a;
  }
  function edges(b) {
    if (!Array.isArray(b) || b.length < 2 || b.length > 201 || b.some((x,i) =>
      !Number.isFinite(x) || (i && (!(x > b[i-1]) || !Number.isFinite(x-b[i-1])))))
      throw Error('Breakpoints must be 2 to 201 finite, strictly increasing numbers');
    if (!Number.isFinite(b[b.length-1]-b[0])) throw Error('Breakpoint range is too large');
    return b;
  }
  function parseBreaks(text) {
    const tokens=String(text).split(',');
    if (tokens.some(t=>!/^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(t)))
      throw Error('Breakpoints must be complete numbers separated by commas');
    return edges(tokens.map(Number));
  }
  function range(a) { let lo=Infinity,hi=-Infinity; for(const x of a){lo=Math.min(lo,x);hi=Math.max(hi,x);} return [lo,hi]; }
  function defaultBreaks(a) {
    values(a); let [lo,hi]=range(a);
    if (lo===hi) { const pad=Math.max(0.5, Math.abs(lo)*0.05); lo-=pad;hi+=pad; }
    const n=Math.min(50,Math.ceil(Math.log2(a.length)+1));
    const b=Array.from({length:n+1},(_,i)=>lo+(hi-lo)*(i/n));b[n]=hi;
    return edges(b);
  }
  function histogram(a,b) {
    values(a);edges(b);
    const widths=b.slice(1).map((x,i)=>x-b[i]), sorted=widths.slice().sort((a,b)=>a-b), n=sorted.length;
    // hist.default documents a 1e-7 bin-width tolerance (small-bin cases use range/min width).
    const med=n%2?sorted[(n-1)/2]:(sorted[n/2-1]/2+sorted[n/2]/2);
    const [lo,hi]=range(a), fuzz=1e-7*(b.length>5?med:b.length<=3?hi-lo:sorted[0]);
    const counts=widths.map(()=>0);let excluded=0;
    for (const x of a) {
      if(x < b[0]-fuzz || x > b[b.length-1]+fuzz){excluded++;continue;}
      let l=1,r=b.length-1;
      while(l<r){const mid=(l+r)>>1;if(x<=b[mid]+fuzz)r=mid;else l=mid+1;}
      counts[l-1]++;
    }
    if(excluded)throw Error(`Breakpoints exclude ${excluded} of ${a.length} subset values; expand the first/last breakpoint. No partial histogram shown.`);
    const density=counts.map((c,i)=>(c/a.length)/widths[i]);
    if(density.some(x=>!Number.isFinite(x)))throw Error('Histogram density exceeds numerical range; use wider breaks');
    return {breaks:b.slice(),counts,density,n:a.length};
  }
  function height(x) {
    if(String(x).trim()==='' || !Number.isFinite(Number(x)) || Number(x)<.1 || Number(x)>2)
      throw Error('Histogram height must be a finite ratio from 0.1 to 2');
    return Number(x);
  }
  const api={histogram,defaultBreaks,parseBreaks,height};
  if(typeof module==='object' && module.exports)module.exports=api;
  if(typeof document==='undefined')return;
  const el=id=>document.getElementById(id), panel=el('alm-parity-b2');if(!panel)return;
  panel.className='panel';panel.style.gridColumn='1 / -1';panel.style.minWidth='0';
  panel.innerHTML=`<h2>Marginal histograms</h2>
    <p>Distributions of the existing preview subset fits. Bar area is probability; overlapping subsets are not independent observations. This panel does not alter the original scatter.</p>
    <label><input id="b2-xhist" type="checkbox" checked> Show estimate histogram (xhist)</label>
    <label><input id="b2-yhist" type="checkbox" checked> Show I² histogram (yhist)</label>
    <label>Estimate breakpoints, comma separated <input id="b2-xbreaks" type="text" placeholder="Automatic explicit edges"></label>
    <label>I² breakpoints, comma separated <input id="b2-ybreaks" type="text" placeholder="Automatic explicit edges"></label>
    <p>Blank breaks use equal-width bins (Sturges count, capped at 50), not R's pretty rounding. Explicit breaks use right-closed intervals, including the lowest endpoint. At most 200 bins.</p>
    <label>Histogram height / 400 px plot reference (hh) <input id="b2-height" type="number" min="0.1" max="2" step="0.05" value="0.25"></label>
    <button id="b2-refresh" type="button">Refresh marginal histograms</button>
    <p id="b2-status" role="status" aria-live="polite">Refresh to plot current inputs.</p>
    <svg id="b2-x-plot" role="img" aria-label="Marginal density histogram of subset estimates"></svg>
    <svg id="b2-y-plot" role="img" aria-label="Marginal density histogram of subset I squared"></svg>
    <details><summary>Inspect bin counts and probability densities</summary><pre id="b2-bins" style="overflow:auto"></pre></details>
    <p><button id="b2-json" type="button" disabled>Download reproducible histogram JSON</button>
    <button id="b2-r" type="button" disabled>Download histogram R script</button></p>`;
  let state=null;
  const key=()=>JSON.stringify(['src','model','n-sample','b2-xbreaks','b2-ybreaks','b2-height'].map(id=>el(id).value)
    .concat(['b2-xhist','b2-yhist'].map(id=>el(id).checked)));
  function clear(message) {
    state=null;el('b2-status').textContent=message;el('b2-bins').textContent='';
    for(const axis of ['x','y'])el('b2-'+axis+'-plot').replaceChildren();
    el('b2-json').disabled=true;el('b2-r').disabled=true;
  }
  function svgNode(tag,attrs,text) {
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
    if(text!==undefined)n.textContent=text;return n;
  }
  function draw(axis,h,label,hh,show) {
    const svg=el('b2-'+axis+'-plot'), H=400*hh;
    svg.replaceChildren();svg.hidden=!show;svg.style.height=H+'px';svg.setAttribute('height',H);
    svg.setAttribute('viewBox',`0 0 640 ${H}`);svg.setAttribute('preserveAspectRatio','none');
    if(!show)return;
    const b=h.breaks,lo=b[0],span=b[b.length-1]-lo,max=Math.max(...h.density);
    const px=x=>50+570*((x-lo)/span), baseline=H-20, room=Math.max(1,H-40);
    h.counts.forEach((count,i)=>{
      const bar=svgNode('rect',{x:px(b[i]),y:baseline-room*h.density[i]/max,
        width:px(b[i+1])-px(b[i]),height:room*h.density[i]/max,fill:'var(--accent)',stroke:'var(--panel)'});
      bar.append(svgNode('title',{},`${i===0?'[':'('}${b[i]}, ${b[i+1]}]: count ${count}; density ${h.density[i]}`));svg.append(bar);
    });
    svg.append(svgNode('text',{x:5,y:12,'font-size':11,fill:'currentColor'},label+' — density; peak '+max.toPrecision(4)),
      svgNode('text',{x:50,y:H-3,'font-size':11,fill:'currentColor'},String(lo)),
      svgNode('text',{x:620,y:H-3,'text-anchor':'end','font-size':11,fill:'currentColor'},String(b[b.length-1])));
  }
  function refresh() {
    try {
      const hh=height(el('b2-height').value);
      const summary=window.AlmGoshSummary.refresh();
      if(!summary)throw Error(el('sum-status').textContent || 'Current subset fits unavailable');
      const xs=summary.rows.map(r=>r.estimate),ys=summary.rows.map(r=>r.I2);
      const xb=el('b2-xbreaks').value.trim(),yb=el('b2-ybreaks').value.trim();
      const x=histogram(xs,xb?parseBreaks(xb):defaultBreaks(xs)),y=histogram(ys,yb?parseBreaks(yb):defaultBreaks(ys));
      state={x,y,key:key(),rows:summary.rows,inputs:{text:el('src').value,model:summary.model,draws:el('n-sample').value},
        sampled:summary.sampled,settings:{hh,xhist:el('b2-xhist').checked,yhist:el('b2-yhist').checked,xbreaks:x.breaks,ybreaks:y.breaks}};
      draw('x',x,'Estimate',hh,state.settings.xhist);draw('y',y,'I² (%)',hh,state.settings.yhist);
      el('b2-bins').textContent=JSON.stringify({x,y},null,2);
      el('b2-status').textContent=`${summary.n} subset fits. `+(summary.sampled
        ? 'Sampled preview only: uniform subset sizes 2..k, fixed seed, repeated memberships retained; not metafor sampling or streamed exact results.'
        : 'All non-empty subsets from the preview.')+' Both histograms integrate to 1. Exports preserve these exact bin edges and memberships.';
      el('b2-json').disabled=false;el('b2-r').disabled=false;return state;
    } catch(e){clear('Refused: '+e.message);return null;}
  }
  function current() {
    if(state && state.key!==key())clear('Inputs or settings changed. Refresh marginal histograms.');
    if(!state)throw Error('Inputs or settings changed, or no current histogram. Refresh marginal histograms.');
    return state;
  }
  function json() {
    const s=current();return JSON.stringify({schema:'allmeta-gosh-marginals-v1',implementation:'parity-b2-v1',
      reference:'metafor 5.2-1 (R oracle pending)',producedBy:window.almBuildInfo || null,
      inputs:s.inputs,sampled:s.sampled,settings:s.settings,rows:s.rows,histograms:{x:s.x,y:s.y}},null,2);
  }
  function histogramR(s) {
    const lines=['# Explicit edges: hist() probability density, no pretty-break or KDE claim.',
      `hh <- ${s.settings.hh}`,`xhist <- ${s.settings.xhist?'TRUE':'FALSE'}`,`yhist <- ${s.settings.yhist?'TRUE':'FALSE'}`,
      '# Separate marginal panels; hh controls exported device height relative to 400 px.',
      'pdf("gosh-marginals.pdf", width=8, height=max(1, 400*hh/72))'];
    for(const [axis,col] of [['x','estimate'],['y','I2']]) {
      lines.push(`${axis} <- c(${s.rows.map(r=>r[col]).join(',')})`,
        `${axis}breaks <- c(${s[axis].breaks.join(',')})`,
        `if (${axis}hist) hist(${axis}, breaks=${axis}breaks, right=TRUE, include.lowest=TRUE, freq=FALSE, main="GOSH ${col}", xlab="${col}")`);
    }
    lines.push('dev.off()');return lines.join('\n')+'\n';
  }
  function rScript() {
    const s=current();
    // User text is never inserted in executable R. Numeric values and validated model only.
    const data=s.inputs.text.split(/\r?\n/).map(l=>l.split(',')).filter(p=>p.length>=2 && p[0].trim() && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])));
    return '# Reproduce the captured memberships; RNG streams differ from metafor.\n'+
      '# Reference metafor 5.2-1; inspect packageVersion("metafor") before comparison.\n'+
      `yi <- c(${data.map(p=>Number(p[0])).join(',')})\nvi <- c(${data.map(p=>Number(p[1])**2).join(',')})\n`+
      `members <- list(${s.rows.map(r=>'c('+r.members.join(',')+')').join(',')})\n`+
      `fits <- lapply(members, function(m) metafor::rma(yi[m], vi[m], method="${s.inputs.model}"))\n`+
      '# Below are the captured plotted values; fits above permit independent numerical comparison.\n'+histogramR(s);
  }
  function download(name,text,type) {
    const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),0);
  }
  el('b2-refresh').addEventListener('click',refresh);
  for(const axis of ['x','y'])el('b2-'+axis+'hist').addEventListener('change',refresh);
  for(const id of ['src','model','n-sample','b2-xbreaks','b2-ybreaks','b2-height'])for(const ev of ['input','change'])
    el(id).addEventListener(ev,()=>clear('Inputs or settings changed. Refresh marginal histograms.'));
  for(const [id,fn,ext,type] of [['b2-json',json,'json','application/json'],['b2-r',rScript,'R','text/plain']])
    el(id).addEventListener('click',()=>{try{download('gosh-marginals.'+ext,fn(),type);}catch(e){clear(e.message);}});
  if(typeof MutationObserver==='function')new MutationObserver(()=>{if(state && state.key!==key())clear('Inputs changed. Refresh marginal histograms.');})
    .observe(el('m-n'),{childList:true,characterData:true,subtree:true});
  // Extend the existing validation R export only for a current, explicitly refreshed histogram.
  const adapter=window.AlmGoshValidationAdapter;
  if(adapter && adapter.live){const original=adapter.live.buildScript;adapter.live.buildScript=function(s){
    const base=original.call(this,s);return base+(state && state.key===key()? '\n'+histogramR(state):'\n# Refresh marginal histograms to include their settings in this export.\n');
  };}
  window.AlmGoshParityB2={...api,refresh,clear,json,rScript,get state(){return state;}};
})();
