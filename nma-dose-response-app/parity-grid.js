/* Optional styling of a separate view of the current network. Never changes fit or plots. */
(function(root) {
  'use strict';
  function graph(state, style) {
    if (!state || !Array.isArray(state.treatments) || !state.treatments.length || !Array.isArray(state.edges))
      throw new Error('Run the current analysis first: no treatment network is available.');
    for (const key of ['nodeColor','edgeColor'])
      if (!/^#[0-9a-f]{6}$/i.test(style[key])) throw new Error(`${key} value ${style[key]}: choose a six-digit colour.`);
    if (![0,.5,1,2,4].includes(style.nodeSize)) throw new Error(`nodeSize value ${style.nodeSize}: choose an offered size.`);
    const names=new Set(state.treatments);
    const nodes=state.treatments.map((label,i)=>{
      if(typeof label!=='string' || !label || names.size!==state.treatments.length) throw new Error(`node row ${i+1}: invalid label ${label}`);
      const angle=2*Math.PI*i/state.treatments.length;
      return {label,color:style.nodeColor,size:style.nodeSize,x:300+190*Math.cos(angle),y:220+150*Math.sin(angle)};
    });
    const edges=state.edges.map((e,i)=>{
      if(!names.has(e.a)||!names.has(e.b)||!Number.isFinite(e.weight)||e.weight<0)
        throw new Error(`edge row ${i+1}: invalid value ${e.a} / ${e.b} / ${e.weight}`);
      return {a:e.a,b:e.b,weight:e.weight,color:style.edgeColor};
    });
    return {nodes,edges};
  }
  root.NmaParityGrid={graph};
  if(typeof document==='undefined') return;
  function el(tag,text,parent) {
    const e=document.createElement(tag);
    if(text!==undefined) e.textContent=String(text);
    if(parent) parent.appendChild(e);
    return e;
  }
  const section=el('section',undefined,document.body);
  section.setAttribute('aria-label','Optional current-network styling');
  const details=el('details',undefined,section);
  el('summary','Style a copy of the current treatment network',details);
  el('p','Uses the current analysis on each click. Colours and relative node sizes match netgraph controls; layout and pixel sizes are local. Existing plots are unchanged. Click again after rerunning the analysis.',details);
  function color(label,value) {
    const input=el('input',undefined,el('label',label,details));input.type='color';input.value=value;return input;
  }
  const nodeColor=color('Node colour ','#abcdef'),edgeColor=color('Edge colour ','#123456');
  const nodeSize=el('select',undefined,el('label','Relative node size ',details));
  [0,.5,1,2,4].forEach(n=>{const option=el('option',n,nodeSize);option.value=String(n);});nodeSize.value='1';
  const button=el('button','Draw styled network',details);button.type='button';
  const output=el('div',undefined,details);output.setAttribute('aria-live','polite');
  function svgEl(tag,attrs,parent,text) {
    const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
    Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,String(v)));
    if(text!==undefined)e.textContent=String(text);
    parent.appendChild(e);return e;
  }
  button.addEventListener('click',()=>{
    output.replaceChildren();
    try {
      const g=graph(root._nmaState,{nodeColor:nodeColor.value,edgeColor:edgeColor.value,nodeSize:Number(nodeSize.value)});
      const svg=svgEl('svg',{viewBox:'0 0 600 440',width:600,role:'img','aria-label':'Styled current network; study counts in the following table'},output);
      const lookup=new Map(g.nodes.map(n=>[n.label,n]));
      g.edges.forEach(e=>{
        const a=lookup.get(e.a),b=lookup.get(e.b);
        svgEl('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:e.color,'stroke-width':2},svg);
      });
      g.nodes.forEach(n=>{
        svgEl('circle',{cx:n.x,cy:n.y,r:6*n.size,fill:n.color},svg);
        svgEl('text',{x:n.x,y:n.y+30,'text-anchor':'middle',fill:'currentColor'},svg,n.label);
      });
      // Accessible, non-colour representation: available even when nodes are hidden.
      const table=el('table',undefined,output);
      el('caption','Current network study counts',table);
      const header=el('tr',undefined,el('thead',undefined,table));
      ['Treatment 1','Treatment 2','Studies'].forEach(v=>{el('th',v,header).scope='col';});
      const body=el('tbody',undefined,table);
      g.edges.forEach(e=>{const row=el('tr',undefined,body);[e.a,e.b,e.weight].forEach(v=>el('td',v,row));});
      const json=el('textarea',undefined,el('label','Styled network JSON (copy to export)',output));
      json.readOnly=true;json.rows=6;json.value=JSON.stringify(g,null,2);
    } catch(e) { output.replaceChildren();el('p',e.message,output); }
  });
})(globalThis);
