(function(root){
  'use strict';
  const P=root.AlmSpecParity;
  function cumulative(rows,order) {
    const d=P.validate(rows), ids=d.map(s=>s.row);
    order=order || ids;
    if(order.length!==d.length || new Set(order).size!==d.length || order.some(id=>!ids.includes(id)))
      throw new Error(`Cumulative order must name each input row exactly once; received ${order.join(', ')}; available rows ${ids.join(', ')}.`);
    const sorted=order.map(id=>d.find(s=>s.row===id));
    return sorted.map((s,i)=>({...P.pool(sorted.slice(0,i+1)),addedRow:s.row,label:s.label}));
  }
  function cumulativeHTML(rows,order) {
    return P.fitTable(cumulative(rows,order),'DL cumulative refits, normal 95% confidence intervals','Added input row','addedRow');
  }
  P.cumulative=cumulative;P.cumulativeHTML=cumulativeHTML;
  let readOrder=()=>undefined;
  if(typeof document!=='undefined') {
    const label=document.createElement('label');
    label.innerHTML='Cumulative order (physical input row numbers, comma separated; blank = input order) <input id="parity-order" type="text" placeholder="e.g. 4, 2, 3" style="width:100%">';
    const button=document.getElementById('parity-run');button.parentNode.insertBefore(label,button);
    const input=document.getElementById('parity-order');
    readOrder=()=>input.value.trim()?input.value.split(',').map(s=>/^\d+$/.test(s.trim())?Number(s):NaN):undefined;
    input.addEventListener('input',()=>{document.getElementById('parity-output').innerHTML='';document.getElementById('parity-status').textContent='Order changed. Press Run diagnostics to refresh.';});
  }
  const previous=P.renderExtra;
  P.renderExtra=rows=>(previous?previous(rows):'')+'<h2>Ordered cumulative analysis</h2><p>Each row refits the studies included so far, starting with one study (tau squared = 0). Repeated confidence intervals are descriptive and do not adjust for sequential testing.</p>'+cumulativeHTML(rows,readOrder());
})(typeof window!=='undefined'?window:globalThis);
