/* AlmEditorialReport: one self-contained, interactive HTML file for an Analyse my data run, in the site's editorial
 * (newspaper) style, meant to be attached to a journal submission or deposited with the data.
 *
 *   build(ctx) -> string   (a complete HTML document)
 *
 * ctx: { title, fx, an, A, findings[{severity,msg}], interpretation[], methods, script, text, measureName,
 *        buildInfo, when, rcheck:{line,versions}|null, sourceName }
 *   A  is AlmAnalyse (shared/analyse-my-data.js): every number in the file is produced by the same functions the page
 *   uses (A.analyse, A.figures), so the report cannot differ from the page. The leave-one-out results are computed HERE,
 *   once, with A.analyse, and embedded; the script inside the file only draws and switches between embedded numbers.
 *
 * The file makes no network request (a Content-Security-Policy in the file forbids it), uses system fonts only, and
 * carries its data (as entered), its results, and the R script inside itself so the reader can download them.
 * Pure and deterministic: no clock (the caller passes ctx.when). */
(function (global) {
  "use strict";
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function jsonSafe(o) { return JSON.stringify(o).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029"); }
  function back(v, sc) { return sc === "log" ? Math.exp(v) : sc === "fisher" ? Math.tanh(v) : sc === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
  var Z = 1.959964;

  // Everything the in-file script needs, with display strings made by the page's own formatter.
  function payload(c) {
    var fx = c.fx, an = c.an, A = c.A, sc = fx.scale;
    function pooledOf(a) {
      var S = a.shown, fp = A.figures(S.lo, S.hi, sc === "logit" ? undefined : sc === "log" ? 1 : 0);
      return { est: S.est, lo: S.lo, hi: S.hi, str: fp(S.est) + " (95% CI " + fp(S.lo) + " to " + fp(S.hi) + ")", estS: fp(S.est), ciS: fp(S.lo) + " to " + fp(S.hi),
        pi: S.pi ? { lo: S.pi.lo, hi: S.pi.hi, str: fp(S.pi.lo) + " to " + fp(S.pi.hi) } : null, tau2: a.tau2, I2: a.I2, k: a.k };
    }
    var wt = fx.studies.map(function (s) { return 1 / (s.vi + an.tau2); }), wsum = wt.reduce(function (a, b) { return a + b; }, 0);
    var studies = fx.studies.map(function (s, i) {
      var se = Math.sqrt(s.vi), lo = back(s.yi - Z * se, sc), hi = back(s.yi + Z * se, sc), est = back(s.yi, sc), fs = A.figures(lo, hi);
      var o = { label: String(s.label), t: s.yi, tlo: s.yi - Z * se, thi: s.yi + Z * se, se: se, est: est, lo: lo, hi: hi, estS: fs(est), ciS: fs(lo) + " to " + fs(hi), w: 100 * wt[i] / wsum };
      return o;
    });
    studies.forEach(function (s) { s.wS = s.w.toFixed(1); });
    var loo = null;
    if (fx.studies.length >= 3) {
      loo = fx.studies.map(function (s, i) {
        try { var sub = {}; for (var k in fx) sub[k] = fx[k]; sub.studies = fx.studies.filter(function (_, j) { return j !== i; }); return pooledOf(A.analyse(sub, {})); } catch (e) { return null; }
      });
    }
    return { scale: sc, nullT: sc === "logit" ? null : 0, measure: c.measureName || fx.measure || "effect", k: fx.studies.length, studies: studies, pooled: pooledOf(an), loo: loo,
      method: an.method, knha: !!an.knha, Q: an.Q, counts: A.countText(fx.studies) };
  }

  var CSS = ':root{--ink:#121212;--mut:#5a5a5a;--rule:#dfdfdf;--link:#1f4e8c;--paper:#fff;--tint:#f7f7f5;--red:#b3261e}' +
    '@media(prefers-color-scheme:dark){:root{--ink:#f2f0ea;--mut:#b3b0a8;--rule:#3a3a38;--link:#8db8e8;--paper:#141414;--tint:#1c1c1b;--red:#ff8a80}}' +
    '*{box-sizing:border-box;border-radius:0}html{background:var(--paper)}' +
    'body{margin:0;color:var(--ink);background:var(--paper);font:18px/1.55 Charter,"Bitstream Charter","Iowan Old Style","Palatino Linotype",Georgia,"Liberation Serif","Times New Roman",serif}' +
    '.sans,button,.kick,.note,.tip,th,figcaption,.meta{font-family:"Franklin Gothic Medium","Helvetica Neue",Helvetica,Arial,"Liberation Sans",system-ui,sans-serif}' +
    'main{max-width:46rem;margin:0 auto;padding:1.2rem 1.1rem 4rem}' +
    '.mast{border-bottom:4px double var(--ink);padding:.6rem 0 .5rem;font:700 .74rem/1 "Helvetica Neue",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--mut);display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap}' +
    '.kick{margin:1.6rem 0 .3rem;color:var(--link);font-weight:700;font-size:.74rem;letter-spacing:.1em;text-transform:uppercase}' +
    'h1{font-size:clamp(1.9rem,5vw,2.9rem);line-height:1.1;letter-spacing:-.012em;margin:.1rem 0 .5rem}' +
    'h2{font-size:1.35rem;margin:2.4rem 0 .5rem;padding-top:.7rem;border-top:1px solid var(--ink)}' +
    '.dek{font-size:1.2rem;color:#333;margin:.2rem 0 1rem}@media(prefers-color-scheme:dark){.dek{color:#ddd}}' +
    '.meta{font-size:.78rem;color:var(--mut);border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);padding:.5rem 0;margin:1rem 0}' +
    '.big{font-size:2.2rem;line-height:1.1;margin:.2rem 0;font-weight:700}.big small{display:block;font:400 .95rem/1.4 "Helvetica Neue",Arial,sans-serif;color:var(--mut)}' +
    '.note{font-size:.82rem;color:var(--mut)}.warn{color:#8a4b00}.err{color:var(--red)}' +
    'figure{margin:1.2rem 0}figcaption{font-size:.78rem;color:var(--mut);margin-top:.3rem}' +
    'svg{width:100%;height:auto;display:block;overflow:visible}svg text{fill:var(--ink);font-family:"Helvetica Neue",Arial,sans-serif}' +
    '.row{cursor:pointer}.row:focus{outline:2px solid var(--link);outline-offset:1px}.row:hover .sq,.row.on .sq{fill:var(--link)}.row.off{opacity:.35}' +
    '.sq{fill:var(--ink)}.ci{stroke:var(--ink)}.dia{fill:var(--red)}.nl{stroke:var(--mut);stroke-dasharray:3 3}.ghost{fill:none;stroke:var(--red);stroke-width:1.5}' +
    '.tools{display:flex;gap:.4rem;flex-wrap:wrap;margin:.6rem 0}button{border:1px solid var(--ink);background:var(--paper);color:var(--ink);font-size:.8rem;padding:.4rem .7rem;cursor:pointer;letter-spacing:.02em}' +
    'button:hover,button[aria-pressed=true]{background:var(--ink);color:var(--paper)}button:focus-visible{outline:2px solid var(--link);outline-offset:2px}' +
    '.tip{position:fixed;z-index:9;background:var(--paper);border:1px solid var(--ink);padding:.4rem .6rem;font-size:.78rem;pointer-events:none;max-width:16rem;display:none}' +
    '.live{border-left:3px solid var(--link);background:var(--tint);padding:.6rem .8rem;font-size:.95rem;margin:.6rem 0;min-height:3.2rem}' +
    'table{border-collapse:collapse;width:100%;font-size:.85rem}th,td{border-bottom:1px solid var(--rule);padding:.3rem .5rem;text-align:left;font-variant-numeric:tabular-nums}th{border-bottom:2px solid var(--ink);font-size:.72rem;text-transform:uppercase;letter-spacing:.05em}' +
    'pre{background:var(--tint);padding:.8rem;overflow:auto;font-size:.76rem;line-height:1.4;border:1px solid var(--rule)}code,pre{font-family:ui-monospace,Consolas,Menlo,monospace}' +
    '.tw{overflow-x:auto}.stamp{font-family:ui-monospace,Consolas,monospace;font-size:.72rem;word-break:break-all;color:var(--mut)}' +
    '@media print{.tools,.tip{display:none}main{max-width:none}h2{break-after:avoid}figure{break-inside:avoid}}';

  // The script inside the report. Vanilla, no network, reads the embedded JSON only.
  var SCRIPT = '(function(){"use strict";\n' +
    'var D=JSON.parse(document.getElementById("ahm-data").textContent),R=JSON.parse(document.getElementById("ahm-raw").textContent);\n' +
    'var NS="http://www.w3.org/2000/svg",sel=-1,order="entered";\n' +
    'function $(i){return document.getElementById(i)}\n' +
    'function mk(n,a,t){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);if(t!==undefined)e.textContent=t;return e}\n' +
    'function tv(v){return D.scale==="log"?Math.exp(v):D.scale==="fisher"?Math.tanh(v):D.scale==="logit"?1/(1+Math.exp(-v)):v}\n' +
    'function t(v){return D.scale==="log"?Math.log(v):D.scale==="fisher"?Math.atanh(v):D.scale==="logit"?Math.log(v/(1-v)):v}\n' +
    'function ticks(lo,hi){var a=tv(lo),b=tv(hi),o=[];if(D.scale==="log"){[0.05,0.1,0.2,0.25,0.5,1,2,4,5,10,20].forEach(function(x){if(x>=a&&x<=b)o.push([Math.log(x),String(x)])});if(o.length<3){o=[[lo,a.toPrecision(2)],[0,"1"],[hi,b.toPrecision(2)]].filter(function(p){return p[0]>=lo&&p[0]<=hi})}}else{var s=(hi-lo)/4;for(var i=0;i<=4;i++){var v=lo+i*s;o.push([v,tv(v).toFixed(2)])}}return o}\n' +
    'var tip=$("ahm-tip");function showTip(e,h){tip.innerHTML=h;tip.style.display="block";var x=(e.clientX||0)+14,y=(e.clientY||0)+14;if(x+250>innerWidth)x=innerWidth-260;tip.style.left=x+"px";tip.style.top=y+"px"}function hideTip(){tip.style.display="none"}\n' +
    'function rowsInOrder(){var ix=D.studies.map(function(_,i){return i});if(order==="effect")ix.sort(function(a,b){return D.studies[a].t-D.studies[b].t});if(order==="weight")ix.sort(function(a,b){return D.studies[b].w-D.studies[a].w});return ix}\n' +
    'function current(){return sel>=0&&D.loo&&D.loo[sel]?D.loo[sel]:D.pooled}\n' +
    'function note(){var c=current(),p=D.pooled;if(sel<0||!D.loo||!D.loo[sel]){$("ahm-live").textContent="Click a study (or press Enter on it) to see the pooled result without it. Every number shown is one the analysis page produced; nothing is recomputed in this file.";return}\n' +
    '$("ahm-live").innerHTML="<b>Without "+esc(D.studies[sel].label)+":</b> pooled "+esc(D.measure)+" "+esc(c.str)+", against "+esc(p.str)+" with all "+D.k+" studies. I\\u00b2 "+c.I2.toFixed(0)+"% (was "+p.I2.toFixed(0)+"%)."}\n' +
    'function esc(s){return String(s).replace(/[&<>"\']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",\'"\':"&quot;","\'":"&#39;"}[c]})}\n' +
    'function forest(){var host=$("ahm-forest");host.textContent="";var ix=rowsInOrder(),k=ix.length,L=200,PW=340,RW=150,rh=24,top=34,W=L+PW+RW,H=top+(k+2)*rh+40;\n' +
    'var lo=Infinity,hi=-Infinity;D.studies.forEach(function(s){lo=Math.min(lo,s.tlo);hi=Math.max(hi,s.thi)});var p=D.pooled;if(D.nullT!==null){lo=Math.min(lo,D.nullT);hi=Math.max(hi,D.nullT)}lo=Math.min(lo,t(p.lo));hi=Math.max(hi,t(p.hi));\n' +
    'var pad=(hi-lo)*.05||.5;lo-=pad;hi+=pad;function X(v){return L+(v-lo)/(hi-lo)*PW}\n' +
    'var svg=mk("svg",{viewBox:"0 0 "+W+" "+H,role:"img","aria-label":"Forest plot of "+k+" studies and the pooled result"});\n' +
    'svg.appendChild(mk("text",{x:4,y:18,"font-weight":700,"font-size":12},"Study"));svg.appendChild(mk("text",{x:L+PW+10,y:18,"font-weight":700,"font-size":12},D.measure+" (95% CI)"));\n' +
    'if(D.nullT!==null)svg.appendChild(mk("line",{class:"nl",x1:X(D.nullT),x2:X(D.nullT),y1:top-6,y2:top+(k+1)*rh}));\n' +
    'ix.forEach(function(i,r){var s=D.studies[i],y=top+r*rh+rh/2,g=mk("g",{class:"row"+(sel===i?" on":"")+(sel>=0&&sel!==i?" off":""),tabindex:0,role:"button","aria-label":s.label+": "+s.estS+", 95% CI "+s.ciS+", weight "+s.wS+"%. Press Enter to leave this study out."});\n' +
    'g.appendChild(mk("rect",{x:0,y:y-rh/2,width:W,height:rh,fill:"transparent"}));g.appendChild(mk("text",{x:4,y:y+4,"font-size":12},s.label.length>30?s.label.slice(0,29)+"\\u2026":s.label));\n' +
    'g.appendChild(mk("line",{class:"ci",x1:X(s.tlo),x2:X(s.thi),y1:y,y2:y}));var sd=4+9*Math.sqrt(s.w/100*k)/2;sd=Math.min(sd,16);g.appendChild(mk("rect",{class:"sq",x:X(s.t)-sd/2,y:y-sd/2,width:sd,height:sd}));\n' +
    'g.appendChild(mk("text",{x:L+PW+10,y:y+4,"font-size":12},s.estS+" ("+s.ciS+")"));\n' +
    'function tp(e){showTip(e,"<b>"+esc(s.label)+"</b><br>"+esc(D.measure)+" "+esc(s.estS)+"<br>95% CI "+esc(s.ciS)+"<br>Weight "+esc(s.wS)+"%")}g.addEventListener("mousemove",tp);g.addEventListener("mouseleave",hideTip);g.addEventListener("blur",hideTip);\n' +
    'function pick(){sel=sel===i?-1:i;hideTip();draw()}g.addEventListener("click",pick);g.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();pick()}});svg.appendChild(g)});\n' +
    'var c=current(),yp=top+k*rh+rh/2+8;function dia(a,cls){svg.appendChild(mk("polygon",{class:cls,points:X(t(a.lo))+","+yp+" "+X(t(a.est))+","+(yp-8)+" "+X(t(a.hi))+","+yp+" "+X(t(a.est))+","+(yp+8)}))}\n' +
    'function t(v){return D.scale==="log"?Math.log(v):D.scale==="fisher"?Math.atanh(v):D.scale==="logit"?Math.log(v/(1-v)):v}\n' +
    'if(sel>=0&&c!==p){dia(p,"ghost");}dia(c,"dia");svg.appendChild(mk("text",{x:4,y:yp+4,"font-size":12,"font-weight":700},sel>=0&&c!==p?"Pooled without study":"Random-effects pool"));svg.appendChild(mk("text",{x:L+PW+10,y:yp+4,"font-size":12,"font-weight":700},c.estS+" ("+c.ciS+")"));\n' +
    'var ya=H-28;svg.appendChild(mk("line",{x1:L,x2:L+PW,y1:ya,y2:ya,stroke:"currentColor"}));ticks(lo,hi).forEach(function(q){svg.appendChild(mk("line",{x1:X(q[0]),x2:X(q[0]),y1:ya,y2:ya+4,stroke:"currentColor"}));svg.appendChild(mk("text",{x:X(q[0]),y:ya+17,"text-anchor":"middle","font-size":11},q[1]))});\n' +
    'host.appendChild(svg)}\n' +
    'function funnel(){var host=$("ahm-funnel");if(!host)return;host.textContent="";var W=460,H=320,L=50,Rr=20,T=20,B=46,ses=D.studies.map(function(s){return s.se}),mx=Math.max.apply(null,ses)*1.05||1,mu=t(D.pooled.est),lo=Infinity,hi=-Infinity;D.studies.forEach(function(s){lo=Math.min(lo,s.t);hi=Math.max(hi,s.t)});lo=Math.min(lo,mu-1.96*mx);hi=Math.max(hi,mu+1.96*mx);\n' +
    'function X(v){return L+(v-lo)/(hi-lo)*(W-L-Rr)}function Y(se){return T+se/mx*(H-T-B)}var svg=mk("svg",{viewBox:"0 0 "+W+" "+H,role:"img","aria-label":"Funnel plot"});\n' +
    'svg.appendChild(mk("polygon",{points:X(mu)+","+Y(0)+" "+X(mu-1.96*mx)+","+Y(mx)+" "+X(mu+1.96*mx)+","+Y(mx),fill:"var(--tint)",stroke:"var(--mut)"}));svg.appendChild(mk("line",{x1:X(mu),x2:X(mu),y1:Y(0),y2:Y(mx),stroke:"var(--red)"}));\n' +
    'D.studies.forEach(function(s,i){var c=mk("circle",{cx:X(s.t),cy:Y(s.se),r:5,fill:"var(--ink)",tabindex:0,"aria-label":s.label+": "+s.estS});c.addEventListener("mousemove",function(e){showTip(e,"<b>"+esc(s.label)+"</b><br>"+esc(s.estS)+"<br>SE "+s.se.toFixed(3))});c.addEventListener("mouseleave",hideTip);svg.appendChild(c)});\n' +
    'svg.appendChild(mk("line",{x1:L,x2:W-Rr,y1:H-B,y2:H-B,stroke:"currentColor"}));svg.appendChild(mk("line",{x1:L,x2:L,y1:T,y2:H-B,stroke:"currentColor"}));svg.appendChild(mk("text",{x:(L+W-Rr)/2,y:H-10,"text-anchor":"middle","font-size":12},"Effect"+(D.scale==="log"?" (log scale, labelled on the ratio scale)":"")));ticks(lo,hi).forEach(function(q){svg.appendChild(mk("text",{x:X(q[0]),y:H-B+16,"text-anchor":"middle","font-size":11},q[1]))});svg.appendChild(mk("text",{x:8,y:T+10,"font-size":11},"SE 0"));svg.appendChild(mk("text",{x:8,y:H-B,"font-size":11},"SE "+mx.toFixed(2)));host.appendChild(svg)}\n' +
    'function draw(){forest();note();}\n' +
    'function dl(name,text,type){var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:type||"text/plain;charset=utf-8"}));a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},1500)}\n' +
    'function csvCell(x){x=String(x);if(/^[=+\\-@\\t\\r]/.test(x)&&!/^[-+]?[0-9.]+(e[-+]?[0-9]+)?$/i.test(x))x="\'"+x;return /[",\\n]/.test(x)?\'"\'+x.replace(/"/g,\'""\')+\'"\':x}\n' +
    '$("ahm-dl-data").addEventListener("click",function(){dl("data-as-entered.txt",R)});\n' +
    '$("ahm-dl-csv").addEventListener("click",function(){var h=["study","effect","ci_low","ci_high","weight_percent"],l=[h.join(",")];D.studies.forEach(function(s){l.push([s.label,s.estS,s.ciS.split(" to ")[0],s.ciS.split(" to ")[1],s.wS].map(csvCell).join(","))});dl("study-results.csv",l.join("\\n")+"\\n","text/csv;charset=utf-8")});\n' +
    '$("ahm-dl-json").addEventListener("click",function(){dl("results.json",JSON.stringify({app:D.app,pooled:D.pooled,studies:D.studies,leaveOneOut:D.loo},null,1),"application/json")});\n' +
    '$("ahm-dl-r").addEventListener("click",function(){dl("analysis.R",$("ahm-rscript").textContent)});\n' +
    '$("ahm-print").addEventListener("click",function(){print()});\n' +
    'Array.prototype.forEach.call(document.querySelectorAll("[data-order]"),function(b){b.addEventListener("click",function(){order=b.getAttribute("data-order");Array.prototype.forEach.call(document.querySelectorAll("[data-order]"),function(x){x.setAttribute("aria-pressed",String(x===b))});draw()})});\n' +
    'if(!D.loo){var n=$("ahm-loo-note");if(n)n.textContent="Fewer than 3 studies: leave-one-out is not shown."}\n' +
    'if(window.crypto&&crypto.subtle){crypto.subtle.digest("SHA-256",new TextEncoder().encode(R)).then(function(h){var s=Array.prototype.map.call(new Uint8Array(h),function(b){return("0"+b.toString(16)).slice(-2)}).join("");$("ahm-hash").textContent=s;var w=$("ahm-hash-want").textContent;$("ahm-hash-ok").textContent=w===s?"matches the value stored when the report was made":"DOES NOT match the value stored when the report was made"})}\n' +
    'document.documentElement.className="js";draw();funnel();\n})();';

  function sha256Hex(text) {
    // Only used by Node tests (the browser passes ctx.dataHash computed with crypto.subtle).
    try { return require("crypto").createHash("sha256").update(text, "utf8").digest("hex"); } catch (e) { return ""; }
  }

  function build(c) {
    var fx = c.fx, an = c.an, A = c.A || global.AlmAnalyse, bi = c.buildInfo || global.AlmBuildInfo || {}, Rep = global.AlmReport;
    c.A = A;
    var P = payload(c); P.app = { name: "Ahmadmeta", page: "Analyse my data", version: bi.version || "", sha: bi.shortSha || "", url: bi.url || "" };
    var raw = String(c.text || "").replace(/\r\n?/g, "\n"), hash = c.dataHash || sha256Hex(raw);
    var title = c.title || "Meta-analysis report", o = [];
    var csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
    o.push('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="' + csp + '"><title>' + esc(title) + '</title><style>' + CSS + '</style></head><body><main>');
    o.push('<div class="mast"><span>Ahmadmeta</span><span>Analysis report' + (bi.version ? " &middot; " + esc(bi.version) + (bi.shortSha && bi.shortSha !== "0000000" ? " (" + esc(bi.shortSha) + ")" : "") : "") + '</span></div>');
    o.push('<p class="kick">Meta-analysis</p><h1>' + esc(title) + '</h1>');
    o.push('<p class="dek">' + esc(P.counts) + '; random effects, ' + esc(an.method) + (an.knha ? ', Hartung-Knapp interval (variance factor at least 1)' : '') + '.</p>');
    o.push('<p class="meta">' + (c.when ? esc(c.when) + ' &middot; ' : '') + 'Made in the reader\'s browser by Ahmadmeta, Analyse my data' + (bi.version ? ', version ' + esc(bi.version) : '') + '. The data stayed on the computer that made this file. This file makes no network request, and the data, the results and the R script are inside it.</p>');
    o.push('<div class="big" aria-live="polite"><span id="ahm-pool">' + esc(P.pooled.str) + '</span><small id="ahm-pool-sub">Pooled ' + esc(P.measure) + ', all ' + P.k + ' studies</small></div>');
    (c.interpretation || []).forEach(function (t) { o.push('<p>' + esc(t) + '</p>'); });
    o.push('<h2>Forest plot</h2><div class="tools sans" role="group" aria-label="Order of studies"><button type="button" data-order="entered" aria-pressed="true">As entered</button><button type="button" data-order="effect" aria-pressed="false">By effect</button><button type="button" data-order="weight" aria-pressed="false">By weight</button></div>');
    o.push('<figure><div id="ahm-forest">' + (Rep && Rep.forestSvg ? Rep.forestSvg(fx, an) : '') + '</div><figcaption>Squares are studies (size = random-effects weight) with 95% confidence intervals; the diamond is the pooled result. Click a study, or press Enter on it, to leave it out: the pooled result is shown without it (the red outline is the result with all studies).</figcaption></figure>');
    o.push('<div class="live" id="ahm-live" role="status"></div><p class="note" id="ahm-loo-note"></p>');
    o.push('<h2>Funnel plot</h2>' + (an.k >= 3 ? '<figure><div id="ahm-funnel">' + (Rep && Rep.funnelSvg ? Rep.funnelSvg(fx, an) : '') + '</div><figcaption>Each dot is a study. With fewer than 10 studies a funnel plot cannot reliably show small-study effects; read it as a picture, not a test.</figcaption></figure>' : '<p class="note">Fewer than 3 studies: no funnel plot.</p>'));
    o.push('<h2>Studies</h2><div class="tw"><table><thead><tr><th>Study</th><th>Effect</th><th>95% CI</th><th>Weight %</th></tr></thead><tbody>');
    P.studies.forEach(function (s) { o.push('<tr><td>' + esc(s.label) + '</td><td>' + esc(s.estS) + '</td><td>' + esc(s.ciS) + '</td><td>' + esc(s.wS) + '</td></tr>'); });
    o.push('<tr><td><b>Pooled</b></td><td><b>' + esc(P.pooled.estS) + '</b></td><td><b>' + esc(P.pooled.ciS) + '</b></td><td>100</td></tr></tbody></table></div>');
    o.push('<p class="note">Heterogeneity: I&sup2; ' + esc(String(Math.round(an.I2))) + '%, &tau;&sup2; ' + esc(String(an.tau2.toPrecision(3))) + (P.pooled.pi ? '; 95% prediction interval ' + esc(P.pooled.pi.str) : '') + '.</p>');
    o.push('<h2>Checks on the data</h2>');
    if (!c.findings || !c.findings.length) o.push('<p>No problems found by the automatic checks (impossible values, duplicates, outliers). These checks do not replace reading the source papers.</p>');
    else { o.push('<ul>'); c.findings.forEach(function (f) { o.push('<li class="' + (f.severity === "error" ? "err" : f.severity === "warn" ? "warn" : "") + '">' + esc((f.severity === "error" ? "Problem: " : f.severity === "warn" ? "Check: " : "Note: ") + f.msg) + '</li>'); }); o.push('</ul>'); }
    if (fx.dropped && fx.dropped.length) o.push('<p class="warn">' + fx.dropped.length + ' row(s) could not be used and were left out: ' + esc(fx.dropped.map(function (d) { return d.label; }).join(", ")) + '.</p>');
    o.push('<h2>Methods</h2><p>' + esc(c.methods || "") + '</p>');
    o.push('<h2>Check against R</h2>');
    if (c.rcheck && c.rcheck.line) o.push('<p>Comparison with R run in the browser: <b>' + esc(c.rcheck.line) + '</b>' + (c.rcheck.versions ? ' (' + esc(c.rcheck.versions) + ')' : '') + '.</p>');
    else o.push('<p>The pooled result has <b>not</b> been compared with R for this report. Run the R script below (metafor), or press "Check in R" on the page before making the report.</p>');
    o.push('<pre id="ahm-rscript" tabindex="0">' + esc(c.script || "") + '</pre>');
    o.push('<h2>Data and downloads</h2><div class="tools sans"><button type="button" id="ahm-dl-data">Data as entered</button><button type="button" id="ahm-dl-csv">Study results (.csv)</button><button type="button" id="ahm-dl-json">All results (.json)</button><button type="button" id="ahm-dl-r">R script</button><button type="button" id="ahm-print">Print / save as PDF</button></div>');
    o.push('<p class="note">The downloads need JavaScript. If it is off, the data, the results and the R script are all visible on this page.</p>');
    o.push('<h2>Provenance</h2><p class="note">Made by Ahmadmeta' + (bi.version ? ' ' + esc(bi.version) : '') + (bi.sha && !/^0+$/.test(bi.sha) ? ', commit ' + esc(bi.sha) : '') + (bi.url ? ' (' + esc(bi.url) + ')' : '') + '. Every number in this file was produced by the same functions the analysis page uses; the script inside only draws them and switches between the stored leave-one-out results.</p>');
    o.push('<p class="note">SHA-256 of the data as entered:<br><span class="stamp" id="ahm-hash">' + esc(hash) + '</span><br><span class="stamp">Stored when made: <span id="ahm-hash-want">' + esc(hash) + '</span></span> <span class="stamp" id="ahm-hash-ok"></span></p>');
    o.push('<p class="note">Automatic checks and wording are rule-based aids. They do not assess risk of bias, whether studies are comparable, or whether the pooled number answers your question.</p>');
    o.push('<div class="tip" id="ahm-tip" role="presentation"></div>');
    o.push('<script type="application/json" id="ahm-data">' + jsonSafe(P) + '</script>');
    o.push('<script type="application/json" id="ahm-raw">' + jsonSafe(raw) + '</script>');
    o.push('<script>' + SCRIPT + '</script></main></body></html>');
    return o.join("\n");
  }
  var api = { build: build, payload: payload, CSS: CSS, esc: esc, jsonSafe: jsonSafe };
  global.AlmEditorialReport = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
