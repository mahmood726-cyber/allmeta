/* Opt-in large GOSH workspace. FE/DL use the unchanged page fitter.
 * Synthetic oracle fixtures live under tests/fixtures; no runtime reference data.
 * Retain numeric columns, not a million membership arrays or SVG elements.
 */
(function () {
  'use strict';
  const P30 = typeof module !== 'undefined' ? require('./parity-p30.js') : null;
  const sampling = () => P30 || window.AlmGoshP30;
  const summaryKeys = ["estimate", "QE", "H2", "tau2", "tau", "k"];
  const keys = ['estimate','QE','H2','tau2','tau','k','I2'];
  function options(k, draws) {
    sampling().probabilities(k);
    let n=Math.floor(draws), f=draws-n;
    n=f<.5?n:f>.5?n+1:n%2?n+1:n;
    if(!Number.isFinite(draws)||n<2||n>1000000) throw Error('Draws '+draws+': rounded count must be 2 to 1,000,000.');
    return {count:Math.min(n,2**k-1),exact:n>=2**k-1};
  }
  function allocate(n) { return Object.fromEntries(keys.map(k=>[k,new Float64Array(n)])); }
  function put(v,i,p,model) {
    const t=model==='DL'&&p.k>1?p.tau2:0;
    const row={estimate:p.mu,QE:p.Q,H2:p.k===1?1:p.Q/(p.k-1),tau2:t,tau:Math.sqrt(t),k:p.k,I2:p.I2};
    for(const key of keys) {
      if(!Number.isFinite(row[key])) throw Error('Fit '+(i+1)+': invalid '+key+' value '+row[key]+'.');
      v[key][i]=row[key];
    }
  }
  function columns(points,model) { const v=allocate(points.length); points.forEach((p,i)=>put(v,i,p,model)); return v; }
  function stats(a) {
    if(!a.length) throw Error('No subset fits to summarize.');
    const s=a.slice().sort(), n=s.length;
    let mean=0,correction=0;
    for(const x of a) mean+=x/n;
    for(const x of a) correction+=(x-mean)/n;
    mean+=correction;
    const q=p=>{const h=(n-1)*p,lo=Math.floor(h); return s[lo]+(h-lo)*(s[Math.min(lo+1,n-1)]-s[lo]);};
    return {mean,min:s[0],q1:q(.25),median:q(.5),q3:q(.75),max:s[n-1]};
  }
  function summarize(v,model) {
    return Object.fromEntries(summaryKeys.filter(k=>model==='DL'||!['tau2','tau'].includes(k)).map(k=>[k,stats(v[k])]));
  }
  function density(v) {
    let min=Infinity,max=-Infinity;
    for(const x of v.estimate) { min=Math.min(min,x); max=Math.max(max,x); }
    const bins=new Uint32Array(4096);
    for(let i=0;i<v.estimate.length;i++) {
      const x=max===min?32:Math.min(63,Math.floor(64*(v.estimate[i]-min)/(max-min)));
      const y=Math.min(63,Math.max(0,Math.floor(v.I2[i]*.64)));
      bins[y*64+x]++;
    }
    return {bins,min,max,ymin:0,ymax:100};
  }
  async function run(rows,model,draws,pool,seed=42,control={}) {
    const opt=options(rows.length,draws), raw=seed;
    seed=Number(seed);
    if(String(raw).trim()===''||!Number.isFinite(seed)||Math.trunc(seed)<-2147483647||Math.trunc(seed)>2147483647) throw Error('Seed '+raw+': enter a finite signed R integer.');
    seed=Math.trunc(seed);
    // Validate every row before sampling, even if it would never be drawn.
    sampling().fit(rows,model,pool);
    const next=sampling().random(seed), values=allocate(opt.count);
    const pause=control.pause||(()=>new Promise(resolve=>setTimeout(resolve,0)));
    for(let j=0;j<opt.count;j++) {
      if(j%4096===0) {
        if(control.cancelled&&control.cancelled()) throw Error('Cancelled; no partial results published.');
        if(control.progress) control.progress(j,opt.count);
        await pause();
      }
      const m=opt.exact?rows.map((_,i)=>i).filter(i=>Math.floor((j+1)/2**i)%2):sampling().members(rows.length,next);
      try { put(values,j,pool(m.map(i=>rows[i]),model),model); }
      catch(e) { throw Error('Fit '+(j+1)+' (rows '+m.map(i=>i+1).join(',')+'): '+e.message); }
    }
    if(control.cancelled&&control.cancelled()) throw Error('Cancelled; no partial results published.');
    if(control.progress) control.progress(opt.count,opt.count);
    return {count:opt.count,mode:opt.exact?'exact':'sampled',model,seed,rng:'mulberry32',values,summary:summarize(values,model),density:density(values)};
  }
  const api={options,columns,stats,summarize,density,run};
  if(typeof module!=='undefined') module.exports=api;
  if(typeof document==='undefined') return;
  window.AlmGoshP31=api;
  const el=id=>document.getElementById(id), mount=el('alm-parity-p31');
  mount.className='panel';
  mount.innerHTML='<details><summary>Large GOSH analysis and summaries (up to 1,000,000 fits)</summary><p>Separate FE/DL analysis of current inputs (2â€“100 studies). Uniform nonempty subsets, with replacement; requests covering all subsets enumerate exactly. Mulberry32 is reproducible here but uses a different random stream from R. Density cells retain every fit; quartiles use R type 7. Existing plots and exports are unchanged.</p><label>Requested fits <input id="p31-draws" type="number" min="2" max="1000000" value="1000000"></label> <label>Seed <input id="p31-seed" type="number" value="42"></label> <button id="p31-run" type="button">Run large analysis</button> <button id="p31-cancel" type="button" disabled>Cancel</button><pre id="p31-status" role="status" aria-live="polite">Not run.</pre><pre id="p31-summary"></pre><canvas id="p31-density" width="512" height="320" hidden role="img" aria-label="Subset density: estimate horizontally, I squared vertically"></canvas><p id="p31-range"></p></details>';
  let generation=0;
  function clear() { el('p31-summary').textContent=''; el('p31-density').hidden=true; el('p31-range').textContent=''; }
  function invalidate() { generation++; clear(); el('p31-status').textContent='Inputs changed. Run large analysis again.'; }
  ['src','model','p31-draws','p31-seed'].forEach(id=>['input','change'].forEach(ev=>el(id).addEventListener(ev,invalidate)));
  const inputKey=()=>JSON.stringify(['src','model','p31-draws','p31-seed'].map(id=>el(id).value));
  let lastKey=null;
  // Programmatic source loads may assign .value without dispatching an input event.
  setInterval(()=>{if(lastKey!==null&&lastKey!==inputKey()){lastKey=null;invalidate();}},500);
  el('p31-cancel').addEventListener('click',()=>{generation++;clear();el('p31-status').textContent='Cancelled; no partial results published.';});
  el('p31-run').addEventListener('click',async()=>{
    const token=++generation, key=inputKey(); lastKey=key; clear();
    el('p31-run').disabled=true; el('p31-cancel').disabled=false;
    try {
      const rows=window.__almGoshParse(el('src').value);
      const out=await run(rows,el('model').value,Number(el('p31-draws').value),window.__almGoshParityFit,el('p31-seed').value,{
        cancelled:()=>token!==generation||key!==inputKey(),
        progress:(n,total)=>{el('p31-status').textContent=n+' / '+total+' fits';}
      });
      if(token!==generation||key!==inputKey()) return;
      el('p31-status').textContent=out.mode+'; '+out.count+' fits; seed '+out.seed+' ('+out.rng+').';
      el('p31-summary').textContent=Object.entries(out.summary).map(([k,s])=>k+': '+Object.entries(s).map(([name,v])=>name+' '+v.toPrecision(9)).join(' | ')).join('\n');
      const canvas=el('p31-density'), ctx=canvas.getContext('2d'), d=out.density;
      ctx.clearRect(0,0,512,320);
      let peak=0; for(const n of d.bins) peak=Math.max(peak,n);
      for(let i=0;i<d.bins.length;i++) if(d.bins[i]) {
        ctx.fillStyle='rgba(30,100,190,'+(Math.log1p(d.bins[i])/Math.log1p(peak))+')';
        ctx.fillRect((i%64)*8,(63-Math.floor(i/64))*5,8,5);
      }
      canvas.hidden=false;
      el('p31-range').textContent='Horizontal: estimate '+d.min+' to '+d.max+'. Vertical: IÂ² 0% (bottom) to 100% (top). Darker cells contain more fits (log colour scale). '+out.count+' fits in a 64 Ã— 64 grid.';
    } catch(e) { if(token===generation) el('p31-status').textContent=e.message; }
    finally {el('p31-run').disabled=false;el('p31-cancel').disabled=true;}
  });
})();
