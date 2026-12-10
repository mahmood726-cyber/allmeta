/* Page-local pure SVG generation and bounded axes. */
(function(root) {
"use strict";
    function escapeXml(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;"); }
    function fmt(x,d) { if (!isFinite(x)) return "--"; return x.toFixed(d==null?3:d); }
    function niceTicks(lo,hi,n) {
      if (!(hi>lo)) return [lo];
      const r=hi-lo, s0=r/Math.max(1,n);
      const m=Math.pow(10,Math.floor(Math.log10(s0))), nm=s0/m;
      let step = nm<1.5?m:(nm<3?2*m:(nm<7?5*m:10*m));
      const start=Math.ceil(lo/step)*step; const t=[];
      for (let v=start; t.length<100 && v<=hi+Math.abs(step)*1e-9; v+=step) { t.push(v); if (!(v+step>v)) break; }
      return t;
    }

    function normalPdf(x, mu, sd) { const z = (x-mu)/sd; return Math.exp(-0.5*z*z) / (sd * Math.sqrt(2*Math.PI)); }

    function buildSvg(state, studies, post, mu0, tau0) {
      const W=720, H=480, L=70, R=30, T=40, B=80;
      const plotW=W-L-R, plotH=H-T-B;
      const threshold = parseFloat(state.threshold);
      const rope = parseFloat(state.rope);

      // Domain: cover both prior and posterior 4-sigma ranges
      const priorLo = mu0 - 4*tau0, priorHi = mu0 + 4*tau0;
      const postLo = post.mu - 4*post.sd, postHi = post.mu + 4*post.sd;
      let xLo = Math.min(priorLo, postLo), xHi = Math.max(priorHi, postHi);
      if (isFinite(threshold)) { xLo = Math.min(xLo, threshold); xHi = Math.max(xHi, threshold); }
      if (isFinite(rope) && rope > 0) { xLo = Math.min(xLo, -rope*1.2); xHi = Math.max(xHi, rope*1.2); }
      // Add padding
      const pad = (xHi-xLo)*0.05; xLo -= pad; xHi += pad;

      // Sample densities
      const N = 240;
      const xs = [];
      for (let i=0;i<=N;i++) xs.push(xLo + (i/N)*(xHi-xLo));
      // Resolve the posterior even when its width is tiny relative to the prior.
      // Keep the existing domain and numeric axis labels unchanged.
      for (let i=0;i<=N;i++) xs.push(post.mu + (i/N*8-4)*post.sd);
      xs.sort((a,b) => a-b);
      const priorY = xs.map(x => normalPdf(x, mu0, tau0));
      const postY = xs.map(x => normalPdf(x, post.mu, post.sd));
      const yMax = Math.max(normalPdf(mu0, mu0, tau0), normalPdf(post.mu, post.mu, post.sd)) * 1.05;

      function x(v) { return L + (v - xLo)/(xHi - xLo) * plotW; }
      function y(v) { return T + plotH - (v/yMax) * plotH; }

      const p = [];
      p.push("<?xml version=\"1.0\" encoding=\"UTF-8\"?>");
      p.push("<svg role=\"img\" aria-labelledby=\"posterior-title posterior-desc\" xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 "+W+" "+H+"\" width=\""+W+"\" height=\""+H+"\" font-family=\"system-ui, sans-serif\">");
      p.push("<rect x=\"0\" y=\"0\" width=\""+W+"\" height=\""+H+"\" fill=\"#fff\"/>");
      p.push("<text x=\""+(W/2)+"\" y=\"26\" text-anchor=\"middle\" font-size=\"14\" font-weight=\"700\" fill=\"#15181d\">Prior &amp; Posterior — effect θ</text>");

      p.push("<title id=\"posterior-title\">Prior and conditional posterior</title><desc id=\"posterior-desc\">Orange shows the normal prior; blue shows the normal posterior conditional on the selected heterogeneity variance. Vertical marks indicate the posterior mean and credible interval. Numeric results are provided beside this plot.</desc>");

      // Frame
      p.push("<rect x=\""+L+"\" y=\""+T+"\" width=\""+plotW+"\" height=\""+plotH+"\" fill=\"#fbfaf6\" stroke=\"#d9d5cc\"/>");

      // ROPE band
      if (isFinite(rope) && rope > 0) {
        p.push("<rect x=\""+x(-rope)+"\" y=\""+T+"\" width=\""+(x(rope)-x(-rope))+"\" height=\""+plotH+"\" fill=\"#e8f0f7\" stroke=\"none\"/>");
      }

      // Threshold line
      if (isFinite(threshold)) {
        p.push("<line x1=\""+x(threshold)+"\" y1=\""+T+"\" x2=\""+x(threshold)+"\" y2=\""+(T+plotH)+"\" stroke=\"#7a8294\" stroke-dasharray=\"3 3\"/>");
        p.push("<text x=\""+x(threshold)+"\" y=\""+(T-6)+"\" text-anchor=\"middle\" font-size=\"10\" fill=\"#5c6470\">c = "+fmt(threshold,2)+"</text>");
      }

      // Prior (orange, thinner)
      const priorPath = xs.map((x_, i) => x(x_)+","+y(priorY[i])).join(" ");
      p.push("<polyline points=\""+priorPath+"\" fill=\"none\" stroke=\"#b05a1c\" stroke-width=\"1.4\" stroke-opacity=\"0.7\"/>");

      // Posterior (blue, filled)
      const postPath = xs.map((x_, i) => x(x_)+","+y(postY[i])).join(" ");
      const postFillPath = "M" + x(xs[0]) + "," + y(0) + " L" + postPath.replace(/ /g, " L") + " L" + x(xs[xs.length-1]) + "," + y(0) + " Z";
      p.push("<path d=\""+postFillPath+"\" fill=\"#2c5e8a\" fill-opacity=\"0.22\" stroke=\"none\"/>");
      p.push("<polyline points=\""+postPath+"\" fill=\"none\" stroke=\"#2c5e8a\" stroke-width=\"2\"/>");

      // 95% CrI marks on posterior
      p.push("<line x1=\""+x(post.lo)+"\" y1=\""+y(0)+"\" x2=\""+x(post.lo)+"\" y2=\""+y(normalPdf(post.lo, post.mu, post.sd))+"\" stroke=\"#2c5e8a\" stroke-dasharray=\"2 2\"/>");
      p.push("<line x1=\""+x(post.hi)+"\" y1=\""+y(0)+"\" x2=\""+x(post.hi)+"\" y2=\""+y(normalPdf(post.hi, post.mu, post.sd))+"\" stroke=\"#2c5e8a\" stroke-dasharray=\"2 2\"/>");
      p.push("<line x1=\""+x(post.mu)+"\" y1=\""+y(0)+"\" x2=\""+x(post.mu)+"\" y2=\""+y(normalPdf(post.mu, post.mu, post.sd))+"\" stroke=\"#2c5e8a\" stroke-width=\"1.5\"/>");

      // X-axis
      const axisY = T+plotH;
      p.push("<line x1=\""+L+"\" y1=\""+axisY+"\" x2=\""+(L+plotW)+"\" y2=\""+axisY+"\" stroke=\"#15181d\"/>");
      const ticks = niceTicks(xLo, xHi, 6);
      for (const t of ticks) {
        p.push("<line x1=\""+x(t)+"\" y1=\""+axisY+"\" x2=\""+x(t)+"\" y2=\""+(axisY+4)+"\" stroke=\"#15181d\"/>");
        p.push("<text x=\""+x(t)+"\" y=\""+(axisY+16)+"\" text-anchor=\"middle\" font-size=\"10\" fill=\"#5c6470\">"+fmt(t,2)+"</text>");
      }
      p.push("<text x=\""+(L+plotW/2)+"\" y=\""+(axisY+36)+"\" text-anchor=\"middle\" font-size=\"11\" fill=\"#15181d\">Effect θ</text>");

      // Legend
      p.push("<rect x=\""+(L+plotW-148)+"\" y=\""+(T+4)+"\" width=\"142\" height=\"36\" fill=\"#fff\" stroke=\"#d9d5cc\"/>");
      p.push("<line x1=\""+(L+plotW-140)+"\" y1=\""+(T+14)+"\" x2=\""+(L+plotW-120)+"\" y2=\""+(T+14)+"\" stroke=\"#b05a1c\" stroke-width=\"1.4\" stroke-opacity=\"0.7\"/>");
      p.push("<text x=\""+(L+plotW-114)+"\" y=\""+(T+17)+"\" font-size=\"10\" fill=\"#15181d\">Prior N("+fmt(mu0,2)+", "+fmt(tau0,2)+"²)</text>");
      p.push("<line x1=\""+(L+plotW-140)+"\" y1=\""+(T+30)+"\" x2=\""+(L+plotW-120)+"\" y2=\""+(T+30)+"\" stroke=\"#2c5e8a\" stroke-width=\"2\"/>");
      p.push("<text x=\""+(L+plotW-114)+"\" y=\""+(T+33)+"\" font-size=\"10\" fill=\"#15181d\">Posterior N("+fmt(post.mu,2)+", "+fmt(post.sd,2)+"²)</text>");

      p.push("</svg>");
      return p.join("");
    }

  root.BayesPlot = {buildSvg, niceTicks};
})(typeof window !== "undefined" ? window : globalThis);
