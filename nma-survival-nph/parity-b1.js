/* Opt-in interval diagnostics. Existing fits and output are not modified. */
(function (global) {
  'use strict';
  const engine = typeof module !== 'undefined' && module.exports ? require('../shared/nma-multiarm-v1.js') : global.AlmNmaMultiarm;
  const survival = typeof module !== 'undefined' && module.exports ? require('../shared/nma-survival-nph.js') : global.AlmNmaSurvivalNPH;
  function normalized(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('No comparison rows in this interval.');
    rows.forEach((r,i)=>{
      for (const key of ['t1','t2','study']) if (!r || typeof r[key] !== 'string' || !r[key].trim()) throw new Error('Row '+(i+1)+': invalid '+key+' value '+String(r && r[key]));
      if (r.t1===r.t2) throw new Error('Row '+(i+1)+': identical treatment value '+r.t1);
    });
    const labels=[...new Set(rows.flatMap(r=>[r.t1,r.t2]))].sort();
    const studies=[...new Set(rows.map(r=>r.study))];
    // Safe internal identifiers prevent user labels colliding with object properties in the shared engine.
    const token=t=>'T'+String(labels.indexOf(t)).padStart(6,'0');
    return {labels, rows:rows.map(r=>({...r,t1:token(r.t1),t2:token(r.t2),study:'S'+studies.indexOf(r.study)}))};
  }
  function analysis(rows, direction) {
    const input=normalized(rows);
    const reached=new Set([input.labels[0]]);
    for(let k=0;k<input.labels.length;k++) rows.forEach(r=>{if(reached.has(r.t1)||reached.has(r.t2)){reached.add(r.t1);reached.add(r.t2);}});
    if(reached.size!==input.labels.length) throw new Error('Disconnected network: no global statistical fit; inspect connected components.');
    rows.forEach((r,i)=>{
      if (!Number.isFinite(r.est)) throw new Error('Row '+(i+1)+': invalid effect value '+r.est);
      if (!Number.isFinite(r.se) || r.se<=0) throw new Error('Row '+(i+1)+': invalid SE value '+r.se);
    });
    const a=engine.analyse(input.rows,{smallValues:direction || 'desirable'});
    if (!a.ok) throw new Error(a.error);
    a.treatments=input.labels;
    return a;
  }
  function designQ(rows) {
    const a=analysis(rows), designs=new Map();
    rows.forEach(r=>{if(!designs.has(r.study))designs.set(r.study,new Set());designs.get(r.study).add(r.t1).add(r.t2);});
    if(new Set([...designs.values()].map(s=>JSON.stringify([...s].sort()))).size===1)return null;
    return a.decomp;
  }
  function components(rows) {
    const {labels}=normalized(rows), neighbors=new Map(labels.map(t=>[t,new Set()]));
    rows.forEach(r=>{neighbors.get(r.t1).add(r.t2);neighbors.get(r.t2).add(r.t1);});
    const visited=new Set(), groups=[];
    for(const t of labels) {
      if(visited.has(t))continue;
      const queue=[t];visited.add(t);
      for(let i=0;i<queue.length;i++)for(const next of neighbors.get(queue[i]))if(!visited.has(next)){visited.add(next);queue.push(next);}
      groups.push(queue.sort());
    }
    return groups;
  }
  function distances(rows) {
    const {labels}=normalized(rows), n=labels.length;
    const matrix=labels.map((_,i)=>labels.map((_,j)=>i===j?0:Infinity));
    rows.forEach(r=>{const i=labels.indexOf(r.t1),j=labels.indexOf(r.t2);matrix[i][j]=matrix[j][i]=1;});
    for(let k=0;k<n;k++)for(let i=0;i<n;i++)for(let j=0;j<n;j++)matrix[i][j]=Math.min(matrix[i][j],matrix[i][k]+matrix[k][j]);
    return {labels,matrix:matrix.map(row=>row.map(v=>Number.isFinite(v)?v:null))};
  }
  function ranking(rows, model, direction) {
    if(model!=='common' && model!=='random')throw new Error('Unsupported ranking model: '+model);
    if(direction!=='desirable' && direction!=='undesirable')throw new Error('Choose a ranking direction: desirable or undesirable.');
    const a=analysis(rows,direction);
    return {labels:a.treatments,scores:a.pscore[model]};
  }
  function intervalContrasts(rows, opts) {
    // Keep raw labels out of the legacy grouping objects; use Maps for reversible encoding.
    const maps={study:new Map(),treatment:new Map(),interval:new Map()};
    function code(k,v) { const m=maps[k], s=String(v); if(!m.has(s)) m.set(s,k[0]+m.size); return m.get(s); }
    const encoded=rows.map(r=>({...r,study:code('study',r.study),treatment:code('treatment',r.treatment),interval:code('interval',r.interval)}));
    const contrasts=survival.buildContrasts(encoded,opts.cc,opts.ccTo);
    const treatments=new Map([...maps.treatment].map(([k,v])=>[v,k]));
    return [...maps.interval].map(([label,id])=>({label,rows:(contrasts[id] || []).map(r=>({...r,t1:treatments.get(r.t1),t2:treatments.get(r.t2)}))}));
  }
  function element(doc, tag, text) {const n=doc.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;}
  function table(doc, parent, headings, rows) {
    const t=element(doc,'table'), head=element(doc,'thead'), hr=element(doc,'tr');
    headings.forEach(h=>{const c=element(doc,'th',h);c.setAttribute('scope','col');hr.appendChild(c);});
    head.appendChild(hr);t.appendChild(head);const body=element(doc,'tbody');
    rows.forEach(row=>{const tr=element(doc,'tr');row.forEach(v=>tr.appendChild(element(doc,'td',v===null?'Not estimable':v)));body.appendChild(tr);});
    t.appendChild(body);parent.appendChild(t);
  }
  function render(doc, parent, state, direction) {
    parent.textContent='';
    if (!state) throw new Error('No current analysis. Correct the input and fit again.');
    parent.appendChild(element(doc,'p','Common-effect design Q diagnostics; interval-specific, with no adjustment for dependence between intervals.'));
    for (const iv of intervalContrasts(state.rows,state.opts)) {
      parent.appendChild(element(doc,'h3','Interval '+iv.label));
      try {
        const groups=components(iv.rows);
        parent.appendChild(element(doc,'p','Connected components: '+groups.length));
        table(doc,parent,['Component','Treatment membership'],groups.map((g,i)=>[i+1,g.join(', ')]));
        const distance=distances(iv.rows);
        parent.appendChild(element(doc,'h4','Network distances (fewest direct links; unreachable = no path)'));
        table(doc,parent,['Treatment',...distance.labels],distance.matrix.map((r,i)=>[distance.labels[i],...r.map(v=>v===null?'Unreachable':v)]));
        const q=designQ(iv.rows);
        if(q) table(doc,parent,['Component','Q','df','p'],['Total','Within designs','Between designs'].map((s,i)=>[s,q.Q[i],q.df[i],q.pval[i]]));
        else parent.appendChild(element(doc,'p','Design decomposition is not available for this network.'));
        const model=state.opts.model==='re'?'random':'common';
        if(model==='random' && state.opts.method && state.opts.method!=='DL') {
          parent.appendChild(element(doc,'p','P-scores support common effect or DL only. Choose DL for rankings; the current fit is unchanged.'));
          continue;
        }
        const rank=ranking(iv.rows,model,direction || 'desirable');
        parent.appendChild(element(doc,'h4','Interval P-scores: '+(model==='random'?'random effects (DL)':'common effect')+'; '+(direction==='undesirable'?'larger':'smaller')+' hazards preferred'));
        table(doc,parent,['Treatment','P-score'],rank.labels.map((t,i)=>[t,rank.scores[i]]).sort((a,b)=>b[1]-a[1]));
      } catch(e) {parent.appendChild(element(doc,'p',e.message));}
    }
  }
  function mount(doc) {
    const section=element(doc,'section');section.setAttribute('aria-label','Optional interval diagnostics');section.className='panel';
    const details=element(doc,'details');details.appendChild(element(doc,'summary','Optional interval diagnostics'));
    const button=element(doc,'button','Calculate diagnostics');button.type='button';
    const label=element(doc,'label','P-score direction '), direction=element(doc,'select');
    direction.setAttribute('aria-label','P-score direction');
    for(const [value,text] of [['desirable','Smaller hazards preferred'],['undesirable','Larger hazards preferred']]) {
      const option=element(doc,'option',text);option.value=value;direction.appendChild(option);
    }
    direction.value='desirable';label.appendChild(direction);details.appendChild(label);
    const output=element(doc,'div');output.setAttribute('aria-live','polite');
    button.addEventListener('click',()=>{
      doc.getElementById('run').click();
      try {render(doc,output,global.__almNphLast,direction.value);}catch(e){output.textContent=e.message;}
    });
    direction.addEventListener('change',()=>{output.textContent='Direction changed. Calculate diagnostics again.';});
    for(const id of ['data','model','tau-method','cc','cc-to','reference']) {
      for(const event of ['input','change']) doc.getElementById(id).addEventListener(event,()=>{output.textContent='Inputs changed. Calculate diagnostics again.';});
    }
    doc.getElementById('run').addEventListener('click',()=>{output.textContent='Fit updated. Calculate diagnostics again.';});
    details.appendChild(button);details.appendChild(output);section.appendChild(details);doc.body.appendChild(section);
    return {section,details,button,output,direction};
  }
  const api={designQ,components,distances,ranking,intervalContrasts,render,mount};
  if(typeof module!=='undefined' && module.exports)module.exports=api;
  global.AlmNphParity=api;
  if(global.document) {
    if(global.document.readyState==='loading')global.document.addEventListener('DOMContentLoaded',()=>mount(global.document));
    else mount(global.document);
  }
})(typeof window!=='undefined'?window:globalThis);
