/* "Columns and rows" on Analyse my data: the reader says what kind of data the table holds, which column is which, and which
 * rows to use. The choice is written into the data box as comment lines (see readingOf in shared/analyse-my-data.js). */
(function () {
  "use strict";
  var A = window.AlmAnalyse, W = A.WORD;
  var KIND = [["effect", "An effect with its standard error or limits"], ["binary", "Events and totals in two groups"], ["continuous", "Means and SDs in two groups"], ["correlation", "Correlations"], ["proportion", "Events in one group (proportions)"], ["dta", "Diagnostic accuracy (TP, FP, FN, TN)"],
    ["network-effects", "Network: one row per comparison, with an effect"], ["network-groups", "Network: one row per comparison, with the numbers of both groups"], ["network-arms", "Network: one row per study arm"], ["dose", "Dose-response: one row per study and dose"]];
  var ASK = { effect: ["label", "est", "se", "lo", "hi", "vi"], binary: ["label", "ev1", "n1", "ev0", "n0"], continuous: ["label", "m1", "sd1", "n1", "m0", "sd0", "n0"], correlation: ["label", "r", "n"], proportion: ["label", "events", "total"], dta: ["label", "tp", "fp", "fn", "tn"],
    "network-effects": ["label", "t1", "t2", "est", "se", "lo", "hi", "vi"], "network-groups": ["label", "t1", "t2", "ev1", "n1", "ev0", "n0", "m1", "sd1", "m0", "sd0"], "network-arms": ["label", "treat", "events", "total", "mean", "sd", "n"], dose: ["label", "dose", "est", "se", "lo", "hi", "events", "total", "mean", "sd", "n"] };
  var TIP = { effect: "Give the standard error, or both limits, or the variance. For a ratio, the standard error is that of its logarithm.", "network-effects": "The effect is that of the first treatment compared with the second. Give the standard error, or both limits, or the variance. For a ratio, the standard error is that of its logarithm.",
    "network-groups": "Fill in events and people, or means, SDs and people.", "network-arms": "Fill in events and people, or mean, SD and number of people.", dose: "Fill in an effect with its standard error or limits, or events and people, or mean, SD and number of people." };
  var SCALE = [["difference", "a difference (0 means no effect)"], ["OR", "an odds ratio"], ["RR", "a risk ratio"], ["HR", "a hazard ratio"], ["ratio", "another ratio (1 means no effect)"], ["logOR", "a log odds ratio"], ["logRR", "a log risk ratio"], ["logHR", "a log hazard ratio"], ["logratio", "the log of another ratio"]];
  KIND.push(['smd-groups','SMD and group sizes'],['paired-md','Paired mean difference, SD of differences and n'],['network-wide','Network: numbered arm columns']);
  KIND.push(['smcr','Prepare pre/post SMCR (no pooling)'],['prepare-continuous','Prepare effects from two groups (no pooling)'],['binary-cells','Events and non-events in two groups']);
  ASK.smcr=['label','effectid','post','pre','sd','n']; ASK['prepare-continuous']=['label','effectid','m1','sd1','n1','m0','sd0','n0']; ASK['binary-cells']=['label','ev1','none1','ev0','none0'];
  TIP.smcr='Choose the pre measurement SD and number of paired observations. The effect is corrected (post minus pre) / pre SD. Supply one assumed pre/post correlation for the selected table. This prepares sampling variances, not covariances between effects.';
  TIP['prepare-continuous']='Choose one outcome and two independent groups: group 1 minus group 2 (or group 1 / group 2 for lnRR). Every source column is kept in the export, including study/effect IDs and moderators. Multiple effects are not pooled here.';
  TIP['binary-cells']='Select events and non-events in each group. Each total is their sum. Select the intended subset with the row filters first.';
  ASK['smd-groups']=['label','est','n1','n0']; ASK['paired-md']=['label','est','sd','n']; ASK['network-wide']=['label','treat','events','total','mean','sd','n'];
  TIP['smd-groups']="Independent groups only. Confirm whether the supplied effect is Cohen's d or Hedges' g. Variance uses metafor's LS convention; paired or adjusted effects need their reported standard errors.";
  TIP['paired-md']='Selecting this confirms that SD is the SD of within-person differences and n is the number of pairs. An SD from one measurement or one group cannot be used here.';
  TIP['network-wide']='Choose the first numbered column of each series (for example treatment1, resp1, n1). Every matching arm number is retained. Select events and totals, or means, SDs and n, for one outcome only. Completely empty arms are omitted; incomplete arms stop the analysis.';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function btn(text, id, fn) { var b = el("button", null, text); b.type = "button"; b.id = id; b.addEventListener("click", fn); return b; }
  function select(id, list, value) { var s = el("select"); s.id = id; list.forEach(function (q) { var o = el("option", null, q[1]); o.value = q[0]; s.appendChild(o); }); s.value = value === undefined ? "" : String(value); if (s.selectedIndex < 0) s.selectedIndex = 0; return s; }
  function field(label, s) { var d = el("div", "plan-opt"), l = el("label", null, label); l.htmlFor = s.id; d.appendChild(l); d.appendChild(s); return d; }
  function kindOf(d) { return A.kindOf(d); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  // What the name of the effect column says about its scale; "" when it says nothing.
  function scaleOf(h) { h = String(h || "").toLowerCase().replace(/[^a-z0-9]/g, ""); var log = /^(log|ln)/.test(h), s = h.replace(/^(log|ln)/, ""), m = /^(or|oddsratio)$/.test(s) ? "OR" : /^(rr|riskratio)$/.test(s) ? "RR" : /^(hr|hazardratio)$/.test(s) ? "HR" : /^(irr|rateratio|ratio)$/.test(s) ? "ratio" : ""; return m ? (log ? "log" : "") + m : /^(yi|te|smd|md|g|d|gi|hedges|hedgesg|cohensd|diff|meandifference|rd)$/.test(h) ? "difference" : ""; }

  // o: { text, table, det, apply(text, rowsChanged, name) }
  function mount(host, o) {
    var now = A.readingOf(o.text) || { columns: {}, rows: [] }, d = o.det, kind = now.columns.kind || (d.type ? A.kindOf(d) : ""), whole = A.parseTable(A.withReading(o.text, null)), H = whole.headers; if (H.length < 2) return; if (!A.KINDS[kind]) kind = "";
    if (d.type === "network" && d.layout && !d.matched) host.appendChild(btn("Pool these rows as one comparison instead", "pool-one", function () {
      var m = d.mapping, c = { kind: d.layout === "contrast" ? "effect" : m.ev1 !== undefined ? "binary" : "continuous" }; ASK[c.kind].forEach(function (k) { if (m[k] !== undefined) c[k] = name(m[k]); }); if (c.kind === "effect") c.scale = scaleOf(H[m.est]) || "difference"; o.apply(A.withReading(o.text, { columns: c, rows: now.rows }));
    }));
    if (d.ask === "people") {
      var pick = function (people) { return function () { var c = { kind: "continuous" }; ["label", "m1", "sd1", "m0", "sd0"].forEach(function (k) { if (d.mapping[k] !== undefined) c[k] = name(d.mapping[k]); }); c.n1 = c.n0 = name(d.column); if (people) c.people = people; o.apply(A.withReading(o.text, { columns: c, rows: now.rows })); }; }, ask = el("div", "row");
      ask.appendChild(btn("It is the size of each group", "n-each", pick(""))); ask.appendChild(btn("It is the total of both groups", "n-total", pick("total"))); host.appendChild(ask);
    }
    var box = el("details"), body = el("div"), trouble = el("div"), rows = el("fieldset"), picks = []; box.id = "columns"; box.open = !d.type && !d.ask; box.appendChild(el("summary", null, "Columns and rows: change how the table is read")); host.appendChild(box);
    function name(j) { return H.filter(function (h) { return h.toLowerCase() === H[j].toLowerCase(); }).length > 1 || !H[j] ? j : H[j]; } // a number when the name does not point to one column
    var cols = [["", "(none)"]].concat(H.map(function (h, j) { var ex = whole.rows.map(function (r) { return r[j]; }).filter(Boolean)[0]; return [String(j), (h || "Column " + (j + 1)) + (ex ? " (" + (ex.length > 18 ? ex.slice(0, 17) + "\u2026" : ex) + ")" : "")]; }));
    var ks = select("col-kind", [["", "Choose the kind of data"]].concat(KIND), kind); box.appendChild(field("Kind of data", ks)); box.appendChild(body); box.appendChild(rows); trouble.setAttribute("role", "status");
    function draw() {
      body.textContent = ""; kind = ks.value; if (!kind) return; if (TIP[kind]) body.appendChild(el("p", "hint", TIP[kind]));
      var g = el("div", "plan-opts"), scale = null; ASK[kind].forEach(function (k) {
        var at = d.mapping[k]; if (now.columns[k] !== undefined) H.forEach(function (h, j) { if (now.columns[k] === j || String(now.columns[k]).toLowerCase() === h.toLowerCase()) at = j; });
        var s = select("col-" + k, cols, at); g.appendChild(field(cap(W[k]), s));
        if (k === "est" && kind!=='smd-groups' && kind!=='paired-md') { scale = select("col-scale", [["", "Choose"]].concat(SCALE), now.columns.scale || scaleOf(H[at])); g.appendChild(field("The effect is", scale)); s.addEventListener("change", function () { scale.value = scaleOf(H[s.value]); }); }
      });
      if (ASK[kind].indexOf("ev1") >= 0 || ASK[kind].indexOf('events')>=0) g.appendChild(field("The events are given as", select("col-counts", [["", "numbers of people"], ["percent", "percentages of the group"]], now.columns.counts)));
      if(kind==='smd-groups') g.appendChild(field('Definition of the supplied SMD',select('col-definition',[['','Choose'],['g',"Hedges' g (already corrected)"],['d',"Cohen's d (uncorrected)"]],now.columns.definition)));
      if (kind === "continuous") g.appendChild(field("The people are given as", select("col-people", [["", "the size of each group"], ["total", "the total of both groups (one column)"]], now.columns.people)));
      if(kind==='smcr') {var rho=el('input');rho.id='col-rho';rho.type='number';rho.min='-1';rho.max='0.999999';rho.step='0.1';rho.value=now.columns.rho===undefined?'':now.columns.rho;rho.addEventListener('change',function(){document.getElementById('col-apply').click();});g.appendChild(field('Assumed pre/post correlation (changing it recalculates)',rho));}
      if(kind==='prepare-continuous') {
        g.appendChild(field('Effect measure',select('col-measure',[['','Choose'],['SMD',"SMD (Hedges’ g)"],['MD','Mean difference'],['ROM','lnRR (log ratio of means)']],now.columns.measure)));
        g.appendChild(field('Group sizes',select('col-people',[['','Separate group sizes'],['each','Shared n is the size of EACH group']],now.columns.people)));
      }
      body.appendChild(g);
    }
    ks.addEventListener("change", draw); draw();
    // choosing rows: any column whose values repeat
    var groups = H.map(function (h, j) { var v = [], seen = Object.create(null); whole.rows.forEach(function (r) { var x = String(r[j] || "").trim(), k = x.toLowerCase(); if (x && !seen[k]) { seen[k] = true; v.push(x); } }); return { j: j, v: v }; }).filter(function (c) { return c.v.length > 1; });
    rows.hidden = !groups.length; rows.appendChild(el("legend", null, "Use only some of the rows"));
    Array.from({length:Math.max(2,now.rows.length)},function(_,i){return i;}).forEach(function (i) {
      var was = now.rows[i], g = el("div", "plan-opts"), at = was ? groups.filter(function (c) { return c.j === was.column || H[c.j].toLowerCase() === String(was.column).toLowerCase(); })[0] : null;
      var a = select("row-col-" + i, [["", i ? "(no second condition)" : "(use all rows)"]].concat(groups.map(function (c) { return [String(c.j), H[c.j] || "Column " + (c.j + 1)]; })), at ? at.j : ""), b = select("row-val-" + i, [["", ""]], "");
      var op=select('row-op-'+i,[['=','is'],['!=','is not'],['in','is one of (select several)']],was&&was.op||'=');
      function fill(v) { var c = groups.filter(function (q) { return String(q.j) === a.value; })[0]; b.textContent = ""; b.multiple=op.value==='in'; var values=Array.isArray(v)?v:v===undefined?[]:[v]; (c ? c.v : []).forEach(function (x) { var e = el("option", null, x); e.value = x; b.appendChild(e); if (values.some(function(v){return x.toLowerCase()===v.toLowerCase();})) e.selected=true; }); b.disabled = !c; }
      fill(was && was.value); a.addEventListener("change", function () { fill(); }); op.addEventListener('change',function(){fill(b.value);}); g.appendChild(field(i ? "And where" : "Only where", a)); g.appendChild(field('Match',op)); g.appendChild(field("Value", b)); rows.appendChild(g); picks.push([a, b, op]);
    });
    var r = el("div", "row");
    r.appendChild(btn("Read the table this way", "col-apply", function () {
      var c = {}, val = function (id) { var e = document.getElementById(id); return e ? e.value : ""; }, f = picks.filter(function (p) { return p[0].value !== ""; }).map(function (p) { var q={ column: name(Number(p[0].value)), value: p[2].value==='in'?Array.from(p[1].selectedOptions,function(o){return o.value;}):p[1].value }; if(p[2].value!=='=') q.op=p[2].value; return q; });
      trouble.textContent = "";
      if (!ks.value && f.length) {o.apply(A.withReading(o.text,{columns:{},rows:f}),true,f.map(function(x){return x.value;}).join(', '));return;}
      if (!ks.value) { trouble.appendChild(el("div", "msg warn", "Choose the kind of data first.")); ks.focus(); return; }
      c.kind = ks.value; ASK[c.kind].forEach(function (k) { var v = val("col-" + k); if (v !== "") c[k] = name(Number(v)); });
      if(c.kind==='smd-groups') c.definition=val('col-definition');
      if(c.kind==='smcr') c.rho=val('col-rho');
      if(c.kind==='prepare-continuous') c.measure=val('col-measure');
      if (c.est !== undefined && c.kind!=='smd-groups' && c.kind!=='paired-md') { c.scale = val("col-scale"); if (!c.scale) { trouble.appendChild(el("div", "msg warn", "Say what kind of effect the column \"" + (H[val("col-est")] || "") + "\" holds. A ratio and its logarithm look alike, so the page does not guess.")); document.getElementById("col-scale").focus(); return; } }
      if (val("col-people")) c.people = val("col-people");
      if (val("col-counts")) c.counts = val("col-counts");
      // Only the rows were chosen: the boxes still show the page's own guess. Writing that guess into the data as "matched by the
      // reader" would drop the page's warnings (for example about repeated "Std err" headings) and credit the choice to the reader.
      var untouched = d.type && !Object.keys(now.columns).length && c.kind === kindOf(d) && ASK[c.kind].every(function (k) { var v = val("col-" + k); return v === "" ? d.mapping[k] === undefined : d.mapping[k] !== undefined && Number(v) === d.mapping[k]; }) && (c.est === undefined || c.scale === scaleOf(H[c.est])) && !c.people && !c.counts && ["definition", "rho", "measure"].every(function (k) { return !c[k]; });
      if (untouched) { o.apply(A.withReading(o.text, { columns: {}, rows: f }), JSON.stringify(f) !== JSON.stringify(now.rows), f.map(function (x) { return x.value; }).join(", ")); return; }
      o.apply(A.withReading(o.text, { columns: c, rows: f }), JSON.stringify(f) !== JSON.stringify(now.rows), f.map(function (x) { return x.value; }).join(", "));
    }));
    if (now.rows.length || Object.keys(now.columns).length) r.appendChild(btn("Back to the page's own reading", "col-auto", function () { o.apply(A.withReading(o.text, null), now.rows.length > 0, ""); }));
    box.appendChild(r); box.appendChild(trouble);
    if(o.table.prepared) {
      var prepared=o.table.prepared, area=el('textarea');area.id='prepared-effects';area.readOnly=true;area.value=prepared.csv;
      host.appendChild(field('Prepared effects (full precision; source columns retained)',area));
      host.appendChild(btn('Download prepared effects CSV','prepared-download',function(){var u=URL.createObjectURL(new Blob([prepared.csv],{type:'text/csv;charset=utf-8'})),a=el('a');a.href=u;a.download='prepared-effects.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u);},1500);}));
      host.appendChild(el('p','hint','Multilevel hand-off: copy study, yi, sei and effect_id into multilevel-ma in that order (study, effect, SE, label). Study is the cluster. For crossed-ma use yi, vi and the retained study/effect IDs as random factors. Configure dependence on the destination page; covariance is not supplied by this table. For the Full Bayesian pairwise panel use yi and sei only when the rows are independent.'));
      var links=el('div','row');[['multilevel-ma','Multilevel analysis'],['crossed-ma','Crossed random effects'],['bayesian-ma','Bayesian pairwise analysis']].forEach(function(p){var a=el('a','btn',p[1]);a.href='../'+p[0]+'/';links.appendChild(a);});host.appendChild(links);
    }
  }
  window.AlmColumnsUI = { mount: mount };
})();
