/* Optional interval views. No default fit, table, or batch-1 behavior is changed. */
(function(global){
  'use strict';
  const node=typeof module!=='undefined'&&module.exports;
  const b1=node?require('./parity-b1.js'):global.AlmNphParity;
  const engine=node?require('../shared/nma-multiarm-v1.js'):global.AlmNmaMultiarm;
  function validate(rows) {
    if(!Array.isArray(rows)||!rows.length)throw new Error('No comparison rows in this interval.');
    rows.forEach((r,i)=>{
      for(const k of ['study','t1','t2'])if(!r||typeof r[k]!=='string'||!r[k].trim())throw new Error('Row '+(i+1)+': invalid '+k+' value '+String(r&&r[k]));
      if(r.t1===r.t2)throw new Error('Row '+(i+1)+': identical treatment value '+r.t1);
      for(const k of ['est','se'])if(!Number.isFinite(r[k])||(k==='se'&&r[k]<=0))throw new Error('Row '+(i+1)+': invalid '+k+' value '+r[k]);
    });
    return [...new Set(rows.flatMap(r=>[r.t1,r.t2]))].sort();
  }
  function graph(rows) {
    const labels=validate(rows), links=new Map();
    rows.forEach(r=>{const [t1,t2]=[r.t1,r.t2].sort(),key=JSON.stringify([t1,t2]);
      if(!links.has(key))links.set(key,{t1,t2,ids:new Set()});links.get(key).ids.add(r.study);});
    return {labels,edges:[...links.values()].map(e=>({t1:e.t1,t2:e.t2,studies:e.ids.size}))};
  }
  function league(rows,model){
    const labels=validate(rows);
    if(!['common','random'].includes(model))throw new Error('Unsupported league model '+model+'; choose common or random (DL).');
    if(b1.components(rows).length!==1)throw new Error('Disconnected network: all-comparison league is not estimable.');
    const studies=[...new Set(rows.map(r=>r.study))],token=t=>'T'+String(labels.indexOf(t)).padStart(6,'0');
    const a=engine.analyse(rows.map(r=>({...r,t1:token(r.t1),t2:token(r.t2),study:'S'+studies.indexOf(r.study)})));
    if(!a.ok)throw new Error(a.error);
    return {labels,...a[model]};
  }
  function forest(effects){
    return Object.keys(effects).sort().map((label,i)=>{
      const e=effects[label],where='Row '+(i+1)+' ('+label+'): ';
      if(!e||!Number.isFinite(e.logHR))throw new Error(where+'invalid effect value '+(e&&e.logHR));
      if(!Number.isFinite(e.se)||e.se<0)throw new Error(where+'invalid SE value '+e.se);
      const lower=e.logHR-1.959963984540054*e.se,upper=e.logHR+1.959963984540054*e.se;
      if(!Number.isFinite(lower)||!Number.isFinite(upper))throw new Error(where+'confidence interval outside numeric range');
      return {label,TE:e.logHR,seTE:e.se,lower,upper};
    });
  }
  function drawForest(doc,parent,rows,reference){
    if(!rows.length)throw new Error('No interval effects to plot.');
    const lo=Math.min(0,...rows.map(r=>r.lower)),hi=Math.max(0,...rows.map(r=>r.upper));
    // Normalize before subtraction to avoid overflow for large finite values.
    const unit=Math.max(1,Math.abs(lo),Math.abs(hi)),span=hi/unit-lo/unit||1,x=v=>220+360*(v/unit-lo/unit)/span;
    const height=70+rows.length*34,svg=svgEl(doc,'svg',{viewBox:'0 0 640 '+height,role:'img','aria-label':'Interval forest plot: log-HR versus '+reference,width:'100%',height});
    svg.appendChild(svgEl(doc,'line',{x1:x(0),x2:x(0),y1:15,y2:height-35,stroke:'currentColor','stroke-dasharray':'4 4'}));
    rows.forEach((r,i)=>{const y=30+i*34;svg.appendChild(svgEl(doc,'text',{x:5,y:y+4,fill:'currentColor'},r.label));
      svg.appendChild(svgEl(doc,'line',{x1:x(r.lower),x2:x(r.upper),y1:y,y2:y,stroke:'currentColor','stroke-width':2}));
      for(const v of [r.lower,r.upper])svg.appendChild(svgEl(doc,'line',{x1:x(v),x2:x(v),y1:y-5,y2:y+5,stroke:'currentColor'}));
      svg.appendChild(svgEl(doc,'circle',{cx:x(r.TE),cy:y,r:4,fill:'currentColor'}));});
    svg.appendChild(svgEl(doc,'text',{x:220,y:height-10,fill:'currentColor'},lo.toPrecision(4)));
    svg.appendChild(svgEl(doc,'text',{x:580,y:height-10,fill:'currentColor','text-anchor':'end'},hi.toPrecision(4)));
    parent.appendChild(svg);table(doc,parent,['Treatment vs '+reference,'log-HR','SE','Lower 95%','Upper 95%'],rows.map(r=>[r.label,r.TE,r.seTE,r.lower,r.upper]));
  }
  function el(doc,tag,text){const n=doc.createElement(tag);if(text!==undefined)n.textContent=String(text);return n;}
  function table(doc,parent,head,rows){
    const t=el(doc,'table'),h=el(doc,'tr');head.forEach(x=>{const th=el(doc,'th',x);th.setAttribute('scope','col');h.appendChild(th);});
    const thead=el(doc,'thead');thead.appendChild(h);t.appendChild(thead);const body=el(doc,'tbody');
    rows.forEach(r=>{const tr=el(doc,'tr');r.forEach(x=>tr.appendChild(el(doc,'td',x)));body.appendChild(tr);});t.appendChild(body);parent.appendChild(t);
  }
  function svgEl(doc,tag,attrs,text){const n=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs||{}))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=String(text);return n;}
  function drawGraph(doc,parent,g){
    const svg=svgEl(doc,'svg',{viewBox:'0 0 640 440',role:'img','aria-label':'Network graph; edge labels are distinct study counts',width:'100%',height:440});
    const points=new Map(g.labels.map((t,i)=>{const a=2*Math.PI*i/g.labels.length;return [t,[320+185*Math.cos(a),220+155*Math.sin(a)]];}));
    g.edges.forEach(e=>{const [x1,y1]=points.get(e.t1),[x2,y2]=points.get(e.t2);
      svg.appendChild(svgEl(doc,'line',{x1,y1,x2,y2,stroke:'currentColor','stroke-width':1+Math.log2(1+e.studies)}));
      svg.appendChild(svgEl(doc,'text',{x:(x1+x2)/2,y:(y1+y2)/2-6,fill:'currentColor','text-anchor':'middle'},e.studies));});
    g.labels.forEach(t=>{const [x,y]=points.get(t);svg.appendChild(svgEl(doc,'circle',{cx:x,cy:y,r:5,fill:'currentColor'}));svg.appendChild(svgEl(doc,'text',{x,y:y-12,fill:'currentColor','text-anchor':'middle'},t));});
    parent.appendChild(svg);table(doc,parent,['Treatment 1','Treatment 2','Distinct studies'],g.edges.map(e=>[e.t1,e.t2,e.studies]));
  }
  function render(doc,parent,state){
    parent.textContent='';if(!state)throw new Error('No current analysis. Correct inputs and fit again.');
    for(const iv of b1.intervalContrasts(state.rows,state.opts)){
      parent.appendChild(el(doc,'h3','Interval '+iv.label));
      try{drawGraph(doc,parent,graph(iv.rows));}catch(e){parent.appendChild(el(doc,'p',e.message));}
      try{
        if(state.opts.model==='re'&&state.opts.method&&state.opts.method!=='DL')throw new Error('League table supports common effect or DL only; current fit is unchanged.');
        const model=state.opts.model==='re'?'random':'common',a=league(iv.rows,model);
        parent.appendChild(el(doc,'h4','All-comparison log-HR (normal 95% CI): row treatment versus column; '+(model==='random'?'random effects (DL)':'common effect')));
        table(doc,parent,['Treatment',...a.labels],a.labels.map((t,i)=>[t,...a.labels.map((_,j)=>i===j?'Reference':a.TE[i][j].toFixed(4)+' ('+a.lower[i][j].toFixed(4)+', '+a.upper[i][j].toFixed(4)+')')]));
      }catch(e){parent.appendChild(el(doc,'p',e.message));}
      try{
        const block=state.res.intervals[iv.label];if(!block)throw new Error('Forest unavailable: interval was not fitted.');
        parent.appendChild(el(doc,'h4','Interval forest: current fit, normal 95% CI; log-HR'));
        parent.appendChild(el(doc,'p','Intervals may be dependent. These plots do not pool intervals or treatments.'));
        drawForest(doc,parent,forest(block.effects),block.refTreat);
      }catch(e){parent.appendChild(el(doc,'p',e.message));}
    }
  }
  function mount(doc){
    const section=el(doc,'section');section.className='panel';section.setAttribute('aria-label','Optional interval views');
    const details=el(doc,'details');details.appendChild(el(doc,'summary','Optional interval views'));
    const button=el(doc,'button','Calculate interval views');button.type='button';const output=el(doc,'div');output.setAttribute('aria-live','polite');
    button.addEventListener('click',()=>{doc.getElementById('run').click();try{render(doc,output,global.__almNphLast);}catch(e){output.textContent=e.message;}});
    for(const id of ['data','model','tau-method','cc','cc-to','reference'])for(const event of ['input','change'])doc.getElementById(id).addEventListener(event,()=>{output.textContent='Inputs changed. Calculate interval views again.';});
    doc.getElementById('run').addEventListener('click',()=>{output.textContent='Fit updated. Calculate interval views again.';});
    details.appendChild(button);details.appendChild(output);section.appendChild(details);doc.body.appendChild(section);
    return {section,details,button,output};
  }
  const api={graph,league,forest,render,mount};if(node)module.exports=api;global.AlmNphParityB2=api;
  if(global.document){if(global.document.readyState==='loading')global.document.addEventListener('DOMContentLoaded',()=>mount(global.document));else mount(global.document);}
})(typeof window!=='undefined'?window:globalThis);
