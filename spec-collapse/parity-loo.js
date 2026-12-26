(function(root){
  'use strict';
  const P=root.AlmSpecParity;
  function leaveOneOut(rows) {
    const d=P.validate(rows);
    if(d.length<2) throw new Error('Leave-one-out requires at least 2 studies.');
    return d.map((s,i)=>({...P.pool(d.filter((_,j)=>j!==i)),omittedRow:s.row,label:s.label}));
  }
  function fitTable(fits,caption,heading,key) {
    return `<div role="region" aria-label="${P.escape(caption)}" tabindex="0" style="overflow:auto"><table><caption>${P.escape(caption)}</caption><thead><tr><th scope="col">${heading}</th><th scope="col">Label</th><th scope="col">k</th><th scope="col">Effect</th><th scope="col">SE</th><th scope="col">95% CI lower</th><th scope="col">95% CI upper</th><th scope="col">Tau squared</th><th scope="col">Q</th><th scope="col">I squared (%)</th></tr></thead><tbody>`+
      fits.map(f=>'<tr>'+[f[key],f.label,f.k,f.mu,f.se,f.ciLo,f.ciHi,f.tau2,f.Q,f.I2].map(v=>`<td>${P.escape(v)}</td>`).join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function leaveOneOutHTML(rows) {
    return fitTable(leaveOneOut(rows),'DL leave-one-out refits, normal 95% confidence intervals','Omitted input row','omittedRow');
  }
  P.leaveOneOut=leaveOneOut;P.leaveOneOutHTML=leaveOneOutHTML;P.fitTable=fitTable;
  const previous=P.renderExtra;
  P.renderExtra=rows=>(previous?previous(rows):'')+'<h2>Complete leave-one-out analysis</h2>'+(rows.length>1?leaveOneOutHTML(rows):'<p>Leave-one-out requires at least 2 studies.</p>');
})(typeof window!=='undefined'?window:globalThis);
