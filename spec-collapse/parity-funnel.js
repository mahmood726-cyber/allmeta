(function(root){
  'use strict';
  const P=root.AlmSpecParity;
  function funnel(rows) {
    const d=P.validate(rows), fit=P.pool(d), maxSE=Math.max(...d.map(s=>s.se))*1.05, z=1.959963984540054;
    const bounds=[{se:0,lo:fit.mu,hi:fit.mu},{se:maxSE,lo:fit.mu-z*maxSE,hi:fit.mu+z*maxSE}];
    const domain=P.domainFor(d.map(s=>s.est).concat(bounds.flatMap(b=>[b.lo,b.hi])));
    const points=d.map(s=>({...s,effect:s.est,x:P.xScale(s.est,domain),y:30+260*s.se/maxSE}));
    return {points,domain,maxSE,center:fit.mu,bounds};
  }
  function funnelSVG(out) {
    const x=v=>P.xScale(v,out.domain), y=v=>30+260*v/out.maxSE;
    return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Funnel plot of study effects against standard errors" viewBox="0 0 740 370" style="width:100%;max-width:1000px;color:inherit"><title>Funnel plot with 95% pseudo-confidence limits around the DL pooled effect</title>'+
      `<path d="M ${x(out.bounds[1].lo)} 290 L ${x(out.center)} 30 L ${x(out.bounds[1].hi)} 290" fill="none" stroke="currentColor" stroke-dasharray="5 4"/>`+
      `<line x1="${x(out.center)}" x2="${x(out.center)}" y1="30" y2="290" stroke="currentColor" stroke-dasharray="2 3"/>`+
      out.points.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="4" fill="currentColor"><title>${P.escape(p.label)}: effect ${p.effect}, SE ${p.se}</title></circle>`).join('')+
      `<text x="12" y="160" fill="currentColor">Standard error</text>`+
      [0,.5,1].map(t=>`<text x="175" y="${y(t*out.maxSE)+4}" text-anchor="end" font-size="11" fill="currentColor">${(t*out.maxSE).toPrecision(3)}</text>`).join('')+
      P.axis(out.domain,310)+'</svg>';
  }
  P.funnel=funnel;P.funnelSVG=funnelSVG;
  const previous=P.renderExtra;
  P.renderExtra=rows=>(previous?previous(rows):'')+'<h2>Funnel plot</h2><p>Dashed lines: 95% pseudo-confidence limits. Asymmetry alone does not establish publication bias.</p>'+funnelSVG(funnel(rows));
})(typeof window!=='undefined'?window:globalThis);
