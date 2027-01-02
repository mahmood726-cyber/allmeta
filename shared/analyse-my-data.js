/* shared/analyse-my-data.js — the engine behind the "Analyse my data" front door.
 * parseTable -> detect -> validate -> toEffects -> analyse -> interpret / methods text / R script.
 * It decides nothing silently: every guess carries its reason, every check its severity, and data it cannot pool
 * in the page (diagnostic 2x2, network arms, dose-response) is routed to the page that can, not faked.
 * Pooling is shared/ma-core.js (REML, Hartung-Knapp, t_{k-1} prediction interval; checked against metafor to 1e-7).
 */
(function (global) {
  "use strict";
  var Z975 = 1.959963984540054;

  // ---------- table parsing ----------
  function splitLine(line, d) {
    var out = [], cur = "", q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === d) { out.push(cur); cur = ""; }
      else cur += c;
    }
    out.push(cur); return out;
  }
  /* The reader can say how the columns are to be read. The choice is kept in the text itself, as comment lines above the table,
   * so that it stays with the data wherever they are saved, compared or checked again:
   *   # columns: kind="effect" label="Study" est="Hedges" se="se_Hedges" scale="difference"
   *   # rows: "Outcome"="Mortality"
   * A column is given by its name, or by its number (est=3) when the name is empty or used twice. */
  /* A comment line is a reading line only when it holds a column (quoted, numbered, or for columns a plain name) followed by =, != or in.
   * Other comments such as "# rows: 20 studies" stay ordinary comments and are ignored. */
  function readingLine(l) {
    var h = /^\s*#\s*(columns|rows)\s*:(.*)$/i.exec(l); if (!h) return null;
    var key = h[1].toLowerCase() === "rows" ? /(?:("(?:[^"\\]|\\.)*"|\d+)\s*(?:!=|\bin\b|=)|\b\w+\s*(?:!=|=)\s*"|\b\w+\s+in\s*\[)/ : /("(?:[^"\\]|\\.)*"|\w+)\s*(?:!=|\bin\b|=)/;
    return key.test(h[2]) ? h : null;
  }
  function readingOf(text) {
    var o = { columns: {}, rows: [], any: false };
    String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).forEach(function (l) {
      var h = readingLine(l), re = /("(?:[^"\\]|\\.)*"|\w+)\s*(!=|\bin\b|=)\s*(\[(?:"(?:[^"\\]|\\.)*"\s*,?\s*)*\]|"(?:[^"\\]|\\.)*"|\d+)/g, q; if (!h) return;
      function un(x) { return x.charAt(0) === '"' ? x.slice(1, -1).replace(/\\(.)/g, "$1") : x; }
      var isRows=h[1].toLowerCase()==='rows', end=0, invalid=false;
      while ((q = re.exec(h[2]))) {
        if(h[2].slice(end,q.index).trim()) invalid=true; end=re.lastIndex; o.any = true; var v;
        try {v = q[3].charAt(0) === '[' ? JSON.parse(q[3]) : q[3].charAt(0) === '"' ? un(q[3]) : Number(q[3]) - 1;} catch(e) {invalid=true;continue;}
        if(isRows) {var f={column:/^\d+$/.test(q[1])?Number(q[1])-1:un(q[1]),value:Array.isArray(v)?v:String(v)};if(q[2]!=='=') f.op=q[2];if((f.op==='in')!==Array.isArray(v)) invalid=true;o.rows.push(f);}
        else {if(q[2]!=='=' || Array.isArray(v)) invalid=true;o.columns[un(q[1])]=v;}
      }
      if((isRows || end) && (invalid || h[2].slice(end).trim())) {o.any=true;o.problems=(o.problems||[]).concat('The '+h[1].toLowerCase()+' reading line is incomplete or invalid. Use Columns and rows to choose it again.');}
    });
    return o.any ? o : null;
  }
  function withReading(text, o) { // the text with its reading lines replaced by o (null: none)
    var q = function (x) { return '"' + String(x).replace(/["\\]/g, "\\$&") + '"'; }, L = [], body = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter(function (l) { return !readingLine(l); });
    if (o && Object.keys(o.columns).length) L.push("# columns: " + Object.keys(o.columns).map(function (k) { var v = o.columns[k]; return k + "=" + (typeof v === "number" ? v + 1 : q(v)); }).join(" "));
    if (o && o.rows.length) L.push("# rows: " + o.rows.map(function (f) { return (typeof f.column === "number" ? f.column + 1 : q(f.column)) + (f.op === 'in' ? ' in ' : f.op || '=') + (Array.isArray(f.value) ? JSON.stringify(f.value) : q(f.value)); }).join(" "));
    return L.concat(body).join("\n");
  }
  function columnAt(headers, c) { if (typeof c === "number") return c >= 0 && c < headers.length ? c : -1; var i = headers.indexOf(String(c).trim()); return i >= 0 ? i : headers.map(function (h) { return h.toLowerCase(); }).indexOf(String(c).trim().toLowerCase()); }
  function same(a, b) { return String(a === undefined ? "" : a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
  function rowChoice(f, headers) { return (typeof f.column === "number" ? headers[f.column] : f.column) + (f.op === '!=' ? ' != ' : f.op === 'in' ? ' is one of ' : ' = ') + (Array.isArray(f.value) ? f.value.join(', ') : f.value); }
  // Keep the rows the reader chose, and turn percentages into numbers of people, before anything else looks at the table.
  function applyReading(t, o) {
    t.reading = o; t.problems = (o.problems||[]).slice();
    o.rows.forEach(function (f) {
      var j = columnAt(t.headers, f.column); if (j < 0) { t.problems.push("There is no column \"" + f.column + "\" to choose rows by."); return; }
      if (f.op && f.op !== '!=' && f.op !== 'in' || f.op === 'in' && (!Array.isArray(f.value) || !f.value.length)) { t.problems.push('The row selection for ' + t.headers[j] + ' is incomplete.'); return; }
      var keep = [], n = t.rows.length; t.rows.forEach(function (r, i) { if (f.op === 'in' ? f.value.some(function (v) { return same(r[j],v); }) : f.op === '!=' ? !same(r[j],f.value) : same(r[j], f.value)) keep.push(i); });
      t.widthErrors = t.widthErrors.filter(function (w) { return keep.indexOf(w.row - 1) >= 0; }).map(function (w) { return { row: keep.indexOf(w.row - 1) + 1, found: w.found, expected: w.expected }; });
      t.rows = keep.map(function (i) { return t.rows[i]; }); if (!t.rows.length) t.problems.push("No row has \"" + f.value + "\" in the column " + t.headers[j] + ".");
      t.notes.push("Only the rows with " + rowChoice(f,t.headers) + " are used: " + t.rows.length + " of " + n + ". Row numbers on this page count these rows.");
    });
    if (o.columns.kind === 'smcr' || o.columns.kind === 'prepare-continuous' || o.columns.kind === 'binary-cells') return prepareInput(t,o);
    if (o.columns.kind === 'network-wide') return expandWide(t,o);
    if (o.columns.kind === 'smd-groups' || o.columns.kind === 'paired-md') return deriveUncertainty(t,o);
    if (o.columns.events !== undefined || o.columns.ev1 !== undefined) if (o.columns.counts === "percent") {
      var wide = badWidth(t), n = 0; t.rows = t.rows.map(function (r) { return r.slice(); });
      [["ev1", "n1"], ["ev0", "n0"], ["events", "total"]].forEach(function (p) { if (o.columns[p[0]] === undefined || o.columns[p[1]] === undefined) return; var e = columnAt(t.headers, o.columns[p[0]]), m = columnAt(t.headers, o.columns[p[1]]);
        if (e >= 0 && m >= 0) t.rows.forEach(function (r, i) { var x = num(String(r[e]).trim().replace(/%$/, "")), N = num(r[m]); if (!wide[i + 1] && isFinite(x) && isFinite(N)) { r[e] = x >= 0 && x <= 100 ? String(Math.round(x * N / 100)) : "NA"; n++; } }); });
      t.notes.push("Events were worked out from the percentages, rounded to whole people (" + n + " numbers).");
    }
    if (o.columns.people === "total") { // one column with the total of both groups: half in each
      var a = columnAt(t.headers, o.columns.n1), b = columnAt(t.headers, o.columns.n0), bad = badWidth(t), at = t.headers.length;
      if (o.columns.n1 === undefined || a < 0 || a !== b) { t.problems.push("The total of both groups must be one column, chosen for group 1 and for group 2."); return t; }
      t.rows = t.rows.map(function (r, i) { if (bad[i + 1]) return r; var N = num(r[a]), ok = isFinite(N) && r[a] !== ""; return r.concat(ok ? [String(Math.ceil(N / 2)), String(Math.floor(N / 2))] : ["NA", "NA"]); });
      t.headers = t.headers.concat(["Half of " + t.headers[a] + ", group 1", "Half of " + t.headers[a] + ", group 2"]); t.reading = { columns: Object.assign({}, o.columns, { n1: at, n0: at + 1 }), rows: o.rows, any: true };
      t.notes.push("The total number of people was split equally between the two groups. If the groups differ in size, the standard errors are only approximate.");
    }
    return t;
  }
  // Explicit readings only: an SMD's correction and the meaning of a paired SD cannot be inferred from numbers.
  function deriveUncertainty(t,o) {
    var c=o.columns, smd=c.kind==='smd-groups', keys=smd?['est','n1','n0']:['est','sd','n'], m={}, at=t.headers.length;
    keys.concat(c.label===undefined?[]:['label']).forEach(function(k){
      m[k]=columnAt(t.headers,c[k]);
      if(c[k]===undefined || m[k]<0) t.problems.push('Still to match: '+WORD[k]+'.');
      else if(typeof c[k]!=='number' && t.headers.filter(function(h){return same(h,c[k]);}).length!==1) t.problems.push('Ambiguous column '+c[k]+': choose it by column number.');
    });
    if(new Set(keys.map(function(k){return m[k];})).size!==keys.length) t.problems.push('The effect, SD and group sizes must use separate columns.');
    if(smd && c.definition!=='g' && c.definition!=='d') t.problems.push("Say whether the SMD is Cohen's d or Hedges' g. Their sampling variances differ.");
    if(t.problems.length) return t;
    var bad=badWidth(t);
    t.rows=t.rows.map(function(r,i){
      var y=num(r[m.est]), a=num(r[m[smd?'n1':'n']]), b=num(r[m[smd?'n0':'sd']]), v;
      if(bad[i+1] || ![y,a,b].every(isFinite) || a<2 || a%1 || (smd?(b<2 || b%1):b<=0)) { t.problems.push('Row '+(i+1)+': '+(smd?'SMD needs finite effects and whole group sizes of at least 2.':'Paired mean difference needs a positive SD of differences and a whole number of pairs of at least 2.')); return r.concat(['NA','NA']); }
      if(smd) { if(c.definition==='d') y*=hedgesJ(a+b-2); v=1/a+1/b+y*y/(2*(a+b)); } else v=b*b/a;
      return r.concat([String(y),String(v)]);
    });
    t.headers=t.headers.concat(['Derived effect','Derived sampling variance']);
    var columns={kind:'effect',est:at,vi:at+1,scale:'difference'};
    if(m.label!==undefined) columns.label=m.label;
    keys.filter(function(k){return k!=='est';}).forEach(function(k){columns[k]=m[k];});
    t.reading={columns:columns,rows:o.rows}; t.derivedMeasure=smd?'SMD':'MD';
    t.notes.push(smd?(c.definition==='d'?"Cohen's d was converted to Hedges' g using the exact small-sample correction. ":"The supplied Hedges' g was kept unchanged. ")+"Variance = 1/n1 + 1/n2 + g^2 / (2*(n1+n2)), metafor's LS convention for independent groups.":'You selected paired mean differences: SD means the SD of within-person differences, n the number of pairs. Variance = SD^2/n; the within-person correlation is already represented in that SD.');
    return t;
  }
  // Explicit preparation does not pool rows: they can share subjects, outcomes or controls.
  function prepareInput(t,o) {
    var c=o.columns, change=c.kind==='smcr', cells=c.kind==='binary-cells', measure=change?'SMCR':c.measure;
    var keys=['label'].concat(c.effectid===undefined?[]:['effectid']).concat(cells?['ev1','none1','ev0','none0']:change?['post','pre','sd','n']:['m1','sd1','n1','m0','sd0','n0']);
    var m={},used={},rho=num(c.rho),bad=badWidth(t),S=[],totals=[];
    keys.forEach(function(k){
      var j=columnAt(t.headers,c[k]);m[k]=j;
      if(c[k]===undefined || j<0) t.problems.push('Still to match: '+WORD[k]+'.');
      else if(typeof c[k]!=='number' && t.headers.filter(function(h){return same(h,c[k]);}).length!==1) t.problems.push('Ambiguous column '+c[k]+': choose it by column number.');
      else if(used[j] && !(k==='n0' && used[j]==='n1' && c.people==='each')) t.problems.push('Ambiguous mapping: '+WORD[k]+' and '+WORD[used[j]]+' use the same column. For shared n, confirm the size of EACH group.');
      else used[j]=k;
    });
    if(change && (!isFinite(rho) || rho< -1 || rho>=1)) t.problems.push('Choose an assumed pre/post correlation from -1 to less than 1. No correlation is inferred from the table.');
    if(!change && !cells && ['SMD','MD','ROM'].indexOf(measure)<0) t.problems.push('Choose the effect measure: SMD, mean difference or log ratio of means.');
    if(t.problems.length) return t;
    t.rows.forEach(function(r,i){
      function v(k){return num(r[m[k]]);}
      var yi,vi,label=r[m.label],id=c.effectid===undefined?String(i+1):r[m.effectid];
      if(bad[i+1] || !label || !id || /^(NA|N\/A)$/i.test(label) || /^(NA|N\/A)$/i.test(id)) {t.problems.push('Row '+(i+1)+': a complete row and nonempty study/effect identifiers are required.');return;}
      if(cells) {
        var counts=['ev1','none1','ev0','none0'].map(v),n1=counts[0]+counts[1],n0=counts[2]+counts[3];
        if(counts.some(function(x){return !Number.isSafeInteger(x) || x<0;}) || !Number.isSafeInteger(n1) || !Number.isSafeInteger(n0) || n1<=0 || n0<=0) t.problems.push('Row '+(i+1)+': events and non-events must be nonnegative whole counts with positive totals.');
        totals.push([String(n1),String(n0)]);return;
      }
      if(change) {
        var n=v('n'),sd=v('sd'),post=v('post'),pre=v('pre');
        if(![post,pre,sd,n].every(isFinite) || sd<=0 || n<3 || !Number.isSafeInteger(n)) {t.problems.push('Row '+(i+1)+': SMCR needs finite pre/post means, a positive pre SD and at least 3 paired observations.');return;}
        yi=hedgesJ(n-1)*(post-pre)/sd;vi=2*(1-rho)/n+yi*yi/(2*n);
      } else {
        var a=v('m1'),b=v('m0'),sa=v('sd1'),sb=v('sd0'),na=v('n1'),nb=v('n0');
        if(![a,b,sa,sb,na,nb].every(isFinite) || sa<0 || sb<0 || sa+sb===0 || !Number.isSafeInteger(na) || !Number.isSafeInteger(nb) || na<2 || nb<2 || measure==='ROM' && (a<=0 || b<=0)) {t.problems.push('Row '+(i+1)+': require finite means, nonnegative SDs (not both zero), whole group sizes of at least 2; log ratios also need positive means.');return;}
        if(measure==='ROM') {yi=Math.log(a/b);vi=sa*sa/(na*a*a)+sb*sb/(nb*b*b);}
        else if(measure==='MD') {yi=a-b;vi=sa*sa/na+sb*sb/nb;}
        else {var sp=Math.sqrt(((na-1)*sa*sa+(nb-1)*sb*sb)/(na+nb-2));yi=hedgesJ(na+nb-2)*(a-b)/sp;vi=1/na+1/nb+yi*yi/(2*(na+nb));}
      }
      if(!isFinite(yi) || !isFinite(vi) || vi<=0) {t.problems.push('Row '+(i+1)+': effect or sampling variance is not finite and positive.');return;}
      S.push({label:label,id:id,yi:yi,vi:vi,row:i+1});
    });
    if(t.problems.length) return t;
    if(cells) {
      var at=t.headers.length;t.headers=t.headers.concat(['Derived group 1 total','Derived group 2 total']);t.rows=t.rows.map(function(r,i){return r.concat(totals[i]);});
      t.reading={columns:{kind:'binary',label:m.label,ev1:m.ev1,ev0:m.ev0,n1:at,n0:at+1},rows:o.rows};
      t.notes.push('You selected events and non-events. Each total is their sum within that group; no cells were exchanged.');return t;
    }
    var seen=Object.create(null);S.forEach(function(s){var key=JSON.stringify([s.label,s.id]);if(seen[key]) t.problems.push('Duplicate study/effect identifiers: '+s.label+' / '+s.id+'. Choose unique effect IDs.');seen[key]=true;});
    if(t.problems.length || !S.length) return t;
    // Text a spreadsheet would run as a formula gets a leading apostrophe; numbers stay as they are.
    var quote=function(x){x=String(x);if(/^[=+@\t\r]/.test(x) || (x.charAt(0)==="-" && isNaN(Number(x)))) x="'"+x;return /[",\r\n]/.test(x)?'"'+x.replace(/"/g,'""')+'"':x;};
    var headers=['study','effect_id','yi','vi','sei'].concat(t.headers.map(function(h,i){return 'source_'+(i+1)+'_'+h;}));
    var csv=[headers].concat(S.map(function(s){return [s.label,s.id,s.yi,s.vi,Math.sqrt(s.vi)].concat(t.rows[s.row-1]);})).map(function(r){return r.map(quote).join(',');}).join('\n');
    t.prepared={measure:measure,studies:S,csv:csv,rho:change?rho:null};
    t.notes.push(change?'SMCR: corrected (post minus pre) / pre SD, with table-wide assumed correlation r = '+rho+'. Variance uses metafor LS: 2*(1-r)/n + g^2/(2*n). Changing r recalculates every variance.':'Independent-group '+(measure==='ROM'?'lnRR (uncorrected log ratio of means), group 1 / group 2':measure)+': group 1 minus group 2 for differences; metafor LS sampling variances.');
    if(!change && m.n1===m.n0) t.notes.push('You confirmed that the shared n column is the size of EACH group.');
    if(c.effectid===undefined) t.notes.push('No effect ID column was chosen; effect_id is the selected row number, not a source identifier.');
    t.notes.push('Effects are prepared only, not pooled. Repeated effects, outcomes or shared controls need a dependence model. The CSV keeps every source column; sampling covariances are not computed.');return t;
  }
  function wideArms(t) { return t.headers.filter(function(h){return /^(treatment|treat|arm)\d+$/.test(norm(h));}).length>=3; }
  function expandWide(t,o) {
    var c=o.columns, count=c.events!==undefined, keys=count?['treat','events','total']:['treat','mean','sd','n'], series={}, label=columnAt(t.headers,c.label), out=[], bad=badWidth(t);
    if(count && (c.mean!==undefined || c.sd!==undefined || c.n!==undefined)) t.problems.push('Ambiguous wide outcome: choose events and totals OR means, SDs and n, not both.');
    if(c.label===undefined || label<0) t.problems.push('Choose the study column for this wide arm table.');
    keys.forEach(function(k){var j=columnAt(t.headers,c[k]), h=j>=0?t.headers[j]:'', match=/^(.*?)(\d+)$/.exec(h); if(!match) {t.problems.push('Choose a numbered column for '+WORD[k]+' (for example '+(k==='treat'?'treatment1':k+'1')+').');return;} var stem=match[1]; series[k]={}; t.headers.forEach(function(x,i){var q=/^(.*?)(\d+)$/.exec(x); if(q && same(q[1],stem)) { if(series[k][q[2]]!==undefined) t.problems.push('Ambiguous duplicate column '+x+'.'); series[k][q[2]]=i; }});});
    if(t.problems.length) return t;
    var chosen=keys.map(function(k){return Object.values(series[k]);}).reduce(function(a,b){return a.concat(b);},[]);
    if(new Set(chosen).size!==chosen.length || chosen.indexOf(label)>=0) {t.problems.push('Ambiguous wide columns: the study, treatments and outcome numbers must use separate columns.');return t;}
    var arms=Object.keys(series.treat).sort(function(a,b){return Number(a)-Number(b);});
    keys.slice(1).forEach(function(k){Object.keys(series[k]).forEach(function(a){if(series.treat[a]===undefined) t.problems.push('Selected outcome data for arm '+a+' have no matching treatment column.');});});
    if(arms.length<2) t.problems.push('A wide arm table needs at least two numbered treatment columns.');
    arms.forEach(function(a){keys.forEach(function(k){if(series[k][a]===undefined) t.problems.push('Missing '+WORD[k]+' column for arm '+a+'.');});});
    if(t.problems.length) return t;
    var missing=function(x){return x===undefined || /^(|NA|N\/A)$/i.test(String(x).trim());}, seen=Object.create(null);
    t.rows.forEach(function(r,i){
      if(bad[i+1]) {t.problems.push('Row '+(i+1)+': wrong number of fields in the wide table.');return;}
      var id=r[label], idKey=String(id).toLowerCase(), used=Object.create(null), n=0;
      if(missing(id) || seen[idKey]) t.problems.push('Row '+(i+1)+': wide tables need one row per study and a unique, nonempty study label.'); seen[idKey]=true;
      arms.forEach(function(a){var cells=keys.map(function(k){return r[series[k][a]];}); if(cells.every(missing)) return;
        if(cells.some(missing)) {t.problems.push('Row '+(i+1)+', arm '+a+': treatment or selected outcome data are missing.');return;}
        var name=String(cells[0]).toLowerCase(); if(used[name]) t.problems.push('Row '+(i+1)+': treatment '+cells[0]+' occurs twice; combine or distinguish those arms first.'); used[name]=true;
        out.push([id].concat(cells));n++;
      }); if(n<2) t.problems.push('Row '+(i+1)+': fewer than two complete arms.');
    });
    if(t.problems.length) return t;
    t.headers=['study'].concat(count?['treatment','events','total']:['treatment','mean','sd','n']); t.rows=out;t.widthErrors=[];
    t.notes.push('The selected wide columns were expanded to '+out.length+' arm rows, keeping every numbered arm of each study. Only the selected outcome is used.');
    var columns={kind:'network-arms',label:0,treat:1}; keys.slice(1).forEach(function(k,i){columns[k]=i+2;}); if(c.counts) columns.counts=c.counts;
    var originalRows=o.rows.map(function(f){return Object.assign({},f,{column:typeof f.column==='number'?o.sourceHeaders[f.column]:f.column});});
    applyReading(t,{columns:columns,rows:[]}); t.reading.rows=originalRows;
    return t;
  }
  function parseTable(text) { var t = parseLines(text), o = t.rows.length ? readingOf(text) : null; if(o) o.sourceHeaders=t.headers.slice(); return o ? applyReading(t, o) : t; }
  // Split records outside quotes. A quote opens a field only at its start and only if it is closed again at the end of a
  // field; a stray quote (5" catheter, or one never closed) must not swallow the rows below it.
  function splitRecords(text) {
    var records = [], start = 0;
    function closing(i) {
      for (i++; i < text.length; i++) if (text[i] === '"') { if (text[i + 1] === '"') i++; else return /^[ ]*([,;\t|\r\n]|$)/.test(text.slice(i + 1, i + 40)) ? i : -1; }
      return -1;
    }
    for (var i = 0; i < text.length; i++) {
      if (text[i] === '"' && /(^|[,;\t|])[ ]*$/.test(text.slice(start, i)) && !/^\s*#/.test(text.slice(start, i))) { var e = closing(i); if (e > 0) i = e; }
      else if (text[i] === "\n" || text[i] === "\r") {
        records.push(text.slice(start, i));
        if (text[i] === "\r" && text[i + 1] === "\n") i++;
        start = i + 1;
      }
    }
    records.push(text.slice(start)); return records;
  }
  // Every column may hold numbers (a moderator such as age has no role) except study, group and treatment names.
  function numericColumns(headers, reading) {
    var numeric = {}, textual = /^(label|effectid|treat|t1|t2)$/;
    headers.forEach(function (h, j) {
      var roles = Object.keys(ROLE).filter(function (role) { return ROLE[role].test(norm(h)); });
      numeric[j] = !roles.length || roles.some(function (role) { return !textual.test(role); });
    });
    if (reading) Object.keys(reading.columns).forEach(function (role) {
      if (!WORD[role]) return; var j = columnAt(headers, reading.columns[role]);
      if (j >= 0) numeric[j] = !textual.test(role);
    });
    return numeric;
  }
  // 1,000 can be one or one thousand; 0,125 and 1234,567 can only be decimals.
  var AMBIGUOUS = /^[+-]?[1-9]\d{0,2},\d{3}$/;
  function ambiguousComma(table, r) {
    if (table.delimiter === ";") return false;
    var numeric = numericColumns(table.headers, table.reading);
    return r.some(function (v, j) { return numeric[j] && AMBIGUOUS.test(v); });
  }
  var DECIMAL_CHOICE = "Ambiguous comma followed by three digits. Choose a decimal convention: use decimal points, remove thousands separators, or use semicolon-delimited decimal-comma data.";
  function parseLines(text) {
    var lines = splitRecords(String(text || "").replace(/^\uFEFF/, "")).filter(function (l) { return l.trim() && !/^\s*#/.test(l); });
    if (lines.length < 2) return { headers: [], rows: [], delimiter: "", notes: ["Need a header line and at least one data row."] };
    var best = "", bestN = -1, cand = ["\t", ";", ",", "|"];
    cand.forEach(function (d) { var n = splitLine(lines[0], d).length; if (n > bestN && n > 1) { best = d; bestN = n; } });
    var notes = [], headers = splitLine(lines[0], best).map(function (h) { return h.trim(); });
    var rows = lines.slice(1).map(function (l) { return splitLine(l, best).map(function (c) { return c.trim(); }); });
    // Only numeric columns are normalised; study and treatment identifiers are source text.
    var numeric = numericColumns(headers, readingOf(text)), typoMinus = false, decComma = false;
    // One clear decimal comma settles 1,250 in the same table, unless decimal points are used there too.
    var cells = [].concat.apply([], rows.map(function (r) { return r.filter(function (c, j) { return numeric[j]; }); }));
    var settled = best === ";" || (cells.some(function (c) { return /^[+\-\u2212\u2012\u2013]?\s*\d+,\d+$/.test(c) && !AMBIGUOUS.test(c.replace(/^[\u2212\u2012\u2013]\s*/, "-")); }) && !cells.some(function (c) { return /^[^\d]*\d*\.\d+$/.test(c); }));
    rows = rows.map(function (r) { return r.map(function (c, j) {
      if (!numeric[j]) return c;
      if (/^[\u2212\u2012\u2013]\s*(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?$/.test(c)) { typoMinus = true; c = "-" + c.slice(1).trim(); }
      if ((best === ";" || best === "\t" || best === "") && /^[+-]?\d+,\d+$/.test(c) && (settled || !AMBIGUOUS.test(c))) { decComma = true; c = c.replace(",", "."); }
      return c;
    }); });
    if (typoMinus) notes.push("Typographic minus signs (\u2212) were read as ordinary minus signs.");
    if (decComma) notes.push("Decimal commas found (e.g. 0,25); they were read as decimal points.");
    // A row with a different number of fields than the header cannot be assigned to the columns (an unquoted
    // delimiter in a label, a decimal comma in a comma-separated table, a missing cell): it is never read with its
    // numbers shifted. Empty cells after the last column (a trailing delimiter) are not fields.
    var widthErrors = [];
    rows = rows.map(function (r, i) {
      var n = r.length; while (n > headers.length && r[n - 1] === "") n--;
      if (n !== headers.length) widthErrors.push({ row: i + 1, found: n, expected: headers.length });
      return n < r.length && n >= headers.length ? r.slice(0, n) : r;
    });
    return { headers: headers, rows: rows, delimiter: best === "\t" ? "tab" : best, notes: notes, widthErrors: widthErrors };
  }
  function badWidth(table) { var o = {}; (table.widthErrors || []).forEach(function (w) { o[w.row] = w; }); return o; }
  function norm(h) { return String(h).toLowerCase().replace(/[^a-z0-9]/g, ""); }
  // Extract and RCT-extractor exports carry the scale in a column ("measure"/"type": HR, MD) and the interval level in another ("ci_level": 90); the heading of the
  // estimate column ("estimate", "effect") says nothing. Found by the 1 Jan 2027 sweep: an HR export was read as a difference and every 90% interval as a 95% one.
  function sideCols(table, m) {
    var used = Object.keys(m).map(function (k) { return m[k]; }), out = { measure: -1, level: -1 };
    table.headers.forEach(function (h, j) { var n = norm(h); if (used.indexOf(j) >= 0) return;
      if (out.measure < 0 && /^(measure|type|effecttype|effectmeasure|outcomemeasure)$/.test(n)) out.measure = j;
      if (out.level < 0 && /^(cilevel|ciconfidence|confidencelevel|levelci)$/.test(n)) out.level = j; });
    return out;
  }
  // The measure a cell names, or "" for any other text: a column headed "type" can hold "surgical" and "medical".
  var MEASURE_NAMES = { oddsratio: "or", or: "or", riskratio: "rr", relativerisk: "rr", rr: "rr", hazardratio: "hr", hr: "hr", rateratio: "irr", irr: "irr", ratio: "ratio", riskdifference: "rd", rd: "rd", ard: "rd", meandifference: "md", md: "md", standardizedmeandifference: "smd", standardisedmeandifference: "smd", smd: "smd" };
  // A Measure cell that says the estimate is ALREADY a log ratio ("log OR", "ln HR"), as the IPD-Meta-Pro export writes it: the value is on the log scale,
  // so it is not logged again and the result is shown back on the ratio scale.
  var LOGGED_NAMES = { logor: "OR", lnor: "OR", logrr: "RR", lnrr: "RR", loghr: "HR", lnhr: "HR", logirr: "IRR", lnirr: "IRR" };
  function loggedInCell(x) { var n = norm(x === undefined || x === null ? "" : x); return Object.prototype.hasOwnProperty.call(LOGGED_NAMES, n) ? LOGGED_NAMES[n] : ""; }
  function measureInCell(x) { var n = norm(x === undefined || x === null ? "" : x); return Object.prototype.hasOwnProperty.call(MEASURE_NAMES, n) ? MEASURE_NAMES[n] : ""; }
  function num(x) { if (x === undefined || x === null) return NaN; var s = String(x).trim(); if (s === "" || /^(na|n\/a|nan|\.|-)$/i.test(s)) return NaN; return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN; }

  // ---------- column roles ----------
  // Whole words only. "treat\\w*" and "int\\w*" used to match any word that starts so: "Intervention Mean" and "Treatment Mean" then
  // matched <T>+"n" (one letter n at the end) and were read as the group size, so means ended up in the sample-size boxes.
  var T = "((t|e|trt|tx|treat|treated|treatment|treatments|int|intervention|interventions|exp|expt|exposed|experimental|active|drug|1)(group|arm)?)", C = "((c|ctrl|ctl|control|controls|controlled|plac|placebo|comp|comparator|comparison|0|2)(group|arm)?)";
  function R(s) { return new RegExp("^(" + s + ")$"); }
  var ROLE = {
    label: R("study|studlab|studlabel|studyid|studylabel|trial|trialid|id|author|authors|firstauthor|name|reference|ref|label|studyname|record"),
    year: R("year|pubyear|publicationyear|yr"),
    ev1: R("e1|ei|e1i|ai|events1|event1|ev1|x1|r1|xt|" + T + "events?|events?" + T + "|eventst|eventsintervention|interventionevents|numevents1"),
    n1: R("n1|ni|n1i|total1|nt|" + T + "n|n" + T + "|total" + T + "|" + T + "total|ntotal1|ntreat|ntreatment|nintervention|nexp"),
    ev0: R("e0|e2|ci|ci0|events0|events2|event0|ev0|x0|x2|r0|r2|xc|" + C + "events?|events?" + C + "|eventsc|eventscontrol|controlevents|numevents0"),
    n0: R("n0|n2|n0i|n2i|total0|total2|nc|" + C + "n|n" + C + "|total" + C + "|" + C + "total|ncontrol|nctrl|nplacebo"),
    m1: R("m1|m1i|mean1|meant|" + T + "mean|mean" + T + "|meantreatment|meanintervention"),
    sd1: R("sd1|sd1i|sdt|" + T + "sd|sd" + T + "|sdtreatment|sdintervention"),
    m0: R("m0|m2|m2i|mean0|mean2|meanc|" + C + "mean|mean" + C + "|meancontrol"),
    sd0: R("sd0|sd2|sd2i|sdc|" + C + "sd|sd" + C + "|sdcontrol"),
    est: R("yi|te|est|estimate|effect|effectsize|logor|logrr|loghr|lnor|lnrr|lnhr|hedgesg|hedges|gi|cohensd|oddsratio|riskratio|hazardratio|meandifference|logratio|lnratio|smd|md|es|coef|beta|diff|rd|or|rr|hr|irr|rateratio|ratio|g|d"),
    se: R("se|sei|sete|sey|stderr|stderror|standarderror|selogor|selogrr|seloghr|sdlog|seyi|seg|sehedges|sehedgesg|sesmd|semd|sed|selnrr|selnor|selnhr|sete\\w*"),
    vi: R("vi|var|variance|vari"),
    lo: R("lo|lci|lcl|lower|ll|cilo|cil|cilower|lowerci|lowerlimit|ci95lo|cilow|lb|lcl95|lower95"),
    hi: R("hi|uci|ucl|upper|ul|cihi|ciu|ciupper|upperci|upperlimit|ci95hi|cihigh|ub|ucl95|upper95"),
    r: R("r|ri|cor|corr|correlation|pearson|rho|rxy"),
    n: R("n|ni|samplesize|size|total|npairs|nobs"),
    tp: R("tp|truepos|truepositive|truepositives"), fp: R("fp|falsepos|falsepositive|falsepositives"),
    fn: R("fn|falseneg|falsenegative|falsenegatives"), tn: R("tn|trueneg|truenegative|truenegatives"),
    treat: R("treatment|treat|arm|intervention|drug|trt|group|comparator|t|tx|regimen"),
    dose: R("dose|doses|dosage|exposure|level|concentration|dosemg|intake"),
    events: R("events?|cases?|x|count|numevents|nevents|ev|positives?"), total: R("total|n|ntotal|size|sample|samplesize|denominator|npop|participants"),
    mean: R("mean|m|avg|average"), sd: R("sd|stdev|std|standarddeviation")
  };
  // Two columns that name the treatments of each row: treat1 and treat2, or intervention and comparator.
  var TREAT = "(treatment|treat|trt|tx|arm|drug|intervention|group|t)", T1 = R(TREAT + "(1|a)|(1|a)" + TREAT), T2 = R(TREAT + "(2|b)|(2|b)" + TREAT), TNAME = R("treatment|treat|trt|tx|drug|intervention|experimental|active|exposure"), CNAME = R("comparator|control|referencetreatment|versus|vs|comparedwith|against");
  function treatPair(headers) {
    var a = -1, b = -1, i, h = headers.map(norm); function find(re) { for (i = 0; i < h.length; i++) if (re.test(h[i])) return i; return -1; }
    a = find(T1); b = find(T2); if (a >= 0 && b >= 0) return [a, b]; a = find(TNAME); b = find(CNAME); return a >= 0 && b >= 0 ? [a, b] : null;
  }
  // For the effect, standard error and variance roles the most specific name wins, not the leftmost column:
  // "study, g, yi, sei" (g a subgroup code) used to pool g as the effect and ignore yi. The names of a role are
  // tried in the order they are written in ROLE; other columns that match the same role are kept in
  // map._also[role] so that detect() can say they were not used.
  var RANKED = { est: 1, se: 1, vi: 1 };
  function rankOf(role, name) { var list = ROLE[role].source.replace(/^\^\(|\)\$$/g, "").split("|"); var k = list.indexOf(name); return k < 0 ? list.length : k; }
  function mapColumns(headers, pair, empty) {
    var map = {}, used = Object.assign({}, empty), also = {}; if (pair) { map.t1 = pair[0]; map.t2 = pair[1]; used[pair[0]] = used[pair[1]] = true; }
    var order = ["label", "year", "tp", "fp", "fn", "tn", "dose", "treat", "ev1", "n1", "ev0", "n0", "m1", "sd1", "m0", "sd0", "est", "se", "vi", "lo", "hi", "r", "mean", "sd", "events", "total", "n"];
    order.forEach(function (role) {
      var cands = [];
      for (var i = 0; i < headers.length; i++) {
        if (used[i]) continue;
        if (ROLE[role].test(norm(headers[i]))) { if (!RANKED[role]) { map[role] = i; used[i] = true; return; } cands.push(i); }
      }
      if (!cands.length) return;
      var best = cands[0];
      cands.forEach(function (i) { if (rankOf(role, norm(headers[i])) < rankOf(role, norm(headers[best]))) best = i; });
      map[role] = best; used[best] = true;
      if (cands.length > 1) also[role] = cands.filter(function (i) { return i !== best; });
    });
    // a column that matched the standard-error or variance role but lost to a better name stays unused
    // (it must not be picked up by a later role such as sd or n)
    Object.keys(also).forEach(function (role) { also[role].forEach(function (i) { used[i] = true; }); });
    Object.defineProperty(map, "_also", { value: also, enumerable: false });
    return map;
  }
  var RATIO_NAME = /^(or|rr|hr|oddsratio|riskratio|hazardratio|ratio|irr|rateratio)$/;
  // Several columns can be the effect. The name decides first, but the cells must agree with it: a text column
  // ("effect" = "death") cannot be the effect, and with confidence limits the effect is the column the limits belong to
  // ("HR, lower, upper, logHR": the limits are for HR, although logHR is the more specific name). A column belongs to
  // the limits when it lies near their middle, on the log scale for a ratio name.
  function chooseEffect(m, table) {
    var also = m._also && m._also.est; if (!also) return;
    var limits = m.lo !== undefined && m.hi !== undefined && m.se === undefined;
    function fit(i) { // median distance from the middle of the limits, in half-widths; 0 without limits; Infinity = unusable
      var log = RATIO_NAME.test(norm(table.headers[i])), d = [], n = 0;
      table.rows.forEach(function (r) {
        var e = num(r[i]); if (isNaN(e)) return; n++;
        if (!limits) return;
        var l = num(r[m.lo]), h = num(r[m.hi]); if (isNaN(l) || isNaN(h) || !(h > l)) return;
        if (log) { e = Math.log(e); l = Math.log(l); h = Math.log(h); }
        var x = Math.abs(e - (l + h) / 2) / ((h - l) / 2); d.push(isFinite(x) ? x : Infinity);
      });
      return !n ? Infinity : d.length ? median(d) : 0;
    }
    var all = [m.est].concat(also).sort(function (a, b) { return rankOf("est", norm(table.headers[a])) - rankOf("est", norm(table.headers[b])); });
    var fits = all.map(fit), best = 0;
    if (!(fits[0] <= 0.25)) fits.forEach(function (x, j) { if (x < fits[best]) best = j; });
    m.est = all[best]; m._also.est = all.filter(function (i) { return i !== m.est; });
  }
  function has(m) { for (var i = 1; i < arguments.length; i++) if (m[arguments[i]] === undefined) return false; return true; }

  // ---------- detection ----------
  // Limits belong to one effect column. With "OR, logOR, lower, upper" the most specific name is logOR, but the limits are
  // the odds ratio's: when the chosen column does not lie inside the limits in every row and another effect column does,
  // that column is the effect.
  function preferInsideLimits(table, m) {
    var also = (m._also || {}).est; if (!also || !also.length) return;
    function num(x) { return x === undefined || String(x).trim() === "" ? NaN : Number(String(x).trim().replace(",", ".")); }
    function inside(c) { var n = 0, ok = table.rows.every(function (r) { var e = num(r[c]), l = num(r[m.lo]), h = num(r[m.hi]); if (!(isFinite(e) && isFinite(l) && isFinite(h))) return true; n++; return e >= l && e <= h; }); return ok && n > 0; }
    if (inside(m.est)) return;
    for (var i = 0; i < also.length; i++) if (inside(also[i])) { var old = m.est; m.est = also[i]; also[i] = old; return; }
  }
  // Columns that also carry an effect / SE / variance name but were not chosen are named, never dropped silently.
  function notUsed(table, m, role, what) {
    var out = ((m._also || {})[role] || []).map(function (i) { return table.headers[i]; });
    return out.length ? ["Column" + (out.length > 1 ? "s " : " ") + out.join(", ") + (out.length > 1 ? " also look like " : " also looks like ") + what + " and " + (out.length > 1 ? "are" : "is") + " not used. Rename or remove " + (out.length > 1 ? "them" : "it") + " if that is wrong."] : [];
  }
  function othersNotUsed(table, m) {
    var why = notUsed(table, m, "est", "an effect size"); if (m.se === undefined && m.vi === undefined) return why;
    why = why.concat(m.se !== undefined ? notUsed(table, m, "se", "a standard error") : notUsed(table, m, "vi", "a variance"));
    if (m.se !== undefined && m.vi !== undefined) why.push("Column " + table.headers[m.vi] + " (a variance) is not used, because a standard error column is present.");
    return why;
  }
  // Several columns carry the same heading ("Std err" three times: one for the uncorrected SMD, one for Hedges' g, one for the raw
  // difference). The name cannot say which belongs to the effect, so the column NEXT TO the effect is the only one the page
  // takes, and it says so; when no single column is next to the effect, nothing is pooled until the reader chooses.
  function tiedSpread(table, m, role) {
    var also = (m._also || {})[role]; if (m[role] === undefined || !also || !also.length) return null;
    var nm = norm(table.headers[m[role]]), tied = [m[role]].concat(also.filter(function (i) { return rankOf(role, norm(table.headers[i])) === rankOf(role, nm); }));
    return tied.length > 1 ? tied.sort(function (a, b) { return a - b; }) : null;
  }
  function letter(j) { var s = ""; for (j++; j > 0; j = Math.floor((j - 1) / 26)) s = String.fromCharCode(65 + (j - 1) % 26) + s; return s; }
  function resolveTies(table, m, role) {
    var tied = tiedSpread(table, m, role); if (!tied) return null;
    var H = table.headers, what = role === "se" ? "standard error" : "variance", list = tied.map(function (i) { return "column " + letter(i) + " (" + H[i] + ")"; }).join(", ");
    var next = tied.filter(function (i) { return i === m.est + 1; }), before = tied.filter(function (i) { return i === m.est - 1; }), pick = next.length === 1 ? next[0] : !next.length && before.length === 1 ? before[0] : -1;
    var block = tied.some(function (i) { return tied.indexOf(i + 1) >= 0; }); if (pick < 0 || block) return { stop: "Several columns have the same heading as the " + what + ": " + list + ", and none can be told apart as the one right beside the effect (" + H[m.est] + ", column " + letter(m.est) + "). The page does not guess which one belongs to the effect. Rename them, or choose one under Columns and rows." };
    m[role] = pick; m._also[role] = m._also[role].filter(function (i) { return i !== pick; }).concat(tied.filter(function (i) { return i !== pick && m._also[role].indexOf(i) < 0; }));
    return { note: "Several columns have the same heading as the " + what + ": " + list + ". The one right beside the effect (" + H[m.est] + ") was taken: column " + letter(pick) + ". Check that it belongs to the effect; if not, choose another under Columns and rows." };
  }
  // The kinds of data and the columns each needs; one of the alternatives must be complete.
  var EFFECT = [["est", "se"], ["est", "vi"], ["est", "lo", "hi"]];
  var KINDS = {
    smcr:{need:[['label','post','pre','sd','n']]}, 'prepare-continuous':{need:[['label','m1','sd1','n1','m0','sd0','n0']]}, 'binary-cells':{need:[['label','ev1','none1','ev0','none0']]},
    'smd-groups': {need:[['est','n1','n0']]}, 'paired-md': {need:[['est','sd','n']]}, 'network-wide': {need:[['label','treat','events','total'],['label','treat','mean','sd','n']]},
    binary: { need: [["ev1", "n1", "ev0", "n0"]] }, continuous: { need: [["m1", "sd1", "n1", "m0", "sd0", "n0"]] }, effect: { need: EFFECT }, correlation: { need: [["r", "n"]] }, proportion: { need: [["events", "total"]] },
    dta: { need: [["tp", "fp", "fn", "tn"]] }, "network-arms": { need: [["label", "treat", "events", "total"], ["label", "treat", "mean", "sd", "n"]] }, "network-effects": { need: EFFECT.map(function (e) { return ["t1", "t2"].concat(e); }) },
    "network-groups": { need: [["t1", "t2", "ev1", "n1", "ev0", "n0"], ["t1", "t2", "m1", "sd1", "n1", "m0", "sd0", "n0"]] }, dose: { need: [["label", "dose", "est", "se"], ["label", "dose", "est", "lo", "hi"], ["label", "dose", "events", "total"], ["label", "dose", "mean", "sd", "n"]] }
  };
  var WORD = { label: "study", year: "year", est: "effect", se: "standard error", vi: "variance", lo: "lower limit", hi: "upper limit", ev1: "events in group 1", n1: "people in group 1", ev0: "events in group 2", n0: "people in group 2", m1: "mean in group 1", sd1: "SD in group 1", m0: "mean in group 2", sd0: "SD in group 2",
    r: "correlation", n: "number of people", tp: "true positives", fp: "false positives", fn: "false negatives", tn: "true negatives", treat: "treatment", t1: "first treatment", t2: "second treatment", dose: "dose", events: "events", total: "people", mean: "mean", sd: "SD" };
  Object.assign(WORD,{effectid:'effect ID (optional)',post:'post mean',pre:'pre mean',none1:'non-events in group 1',none0:'non-events in group 2'});
  function kindOf(det) { return det.type === "effect-se" || det.type === "effect-ci" ? "effect" : det.type === "network" ? (det.layout === "contrast" ? "network-effects" : det.layout === "wide" ? "network-groups" : "network-arms") : det.type === "dose-response" ? "dose" : det.type; }
  function blankColumns(table) { var o = {}; table.headers.forEach(function (_, j) { if (table.rows.length && table.rows.every(function (r) { return r[j] === undefined || r[j] === ""; })) o[j] = true; }); return o; }
  // The columns as the reader matched them.
  function detectAs(table) {
    var c = table.reading.columns, H = table.headers, m = {}, missing = [], K = KINDS[c.kind];
    function no(why) { return { type: null, kind: K ? c.kind : null, mapping: m, confidence: "none", reasons: [why], headers: H }; }
    if (!K) return no("The kind of data \"" + c.kind + "\" is not one this page knows.");
    Object.keys(c).forEach(function (k) { if (k === "kind" || k === "scale" || k === "counts" || k === "people") return; var j = WORD[k] ? columnAt(H, c[k]) : -1; if (j < 0) missing.push(typeof c[k] === "number" ? "column " + (c[k] + 1) : "\"" + c[k] + "\""); else m[k] = j; });
    if (missing.length) return no("The table has no " + missing.join(" or ") + ". Its columns are: " + H.join(", ") + ".");
    var full = K.need.filter(function (L) { return L.every(function (k) { return m[k] !== undefined; }); })[0];
    if (!full) { var near = K.need.map(function (L) { return L.filter(function (k) { return m[k] === undefined; }); }).sort(function (a, b) { return a.length - b.length; }); return no("Still to match: " + near.filter(function (L) { return L.length === near[0].length; }).map(function (L) { return L.map(function (k) { return WORD[k]; }).join(" and "); }).join(", or ") + "."); }
    var used = {}; Object.keys(m).forEach(function (k) { used[m[k]] = true; }); if (m.label === undefined || m.year === undefined || c.kind === "effect") { var auto = mapColumns(H.map(function (h, j) { return used[j] ? "" : h; })); ["label", "year"].concat(c.kind === "effect" ? auto.n1 !== undefined && auto.n0 !== undefined ? ["n1", "n0"] : ["total", "n"] : []).forEach(function (k) { if (m[k] === undefined && auto[k] !== undefined) m[k] = auto[k]; }); }
    var say = "Read as you matched the columns: " + full.map(function (k) { return WORD[k] + " = " + H[m[k]]; }).join(", ") + ".", d = { type: c.kind, mapping: m, confidence: "high", reasons: [say], headers: H, matched: true };
    if (c.kind === "effect") d.type = m.se !== undefined || m.vi !== undefined ? "effect-se" : "effect-ci"; else if (c.kind === "dose") d.type = "dose-response"; else if (/^network/.test(c.kind)) { d.type = "network"; if (c.kind !== "network-arms") d.layout = c.kind === "network-effects" ? "contrast" : "wide"; }
    if (m.est !== undefined && c.scale) { d.effectIs = String(c.scale); say = { difference: "a difference (0 means no effect)" }[c.scale]; d.reasons.push("The effect is " + (say || (/^log/.test(c.scale) ? "already on the log scale" : "a ratio (1 means no effect)")) + ", as you chose."); }
    return d;
  }
  function detect(table) {
    if (table.problems && table.problems.length) return { type: null, mapping: {}, confidence: "none", reasons: table.problems.slice(), headers: table.headers };
    if(table.prepared) return {type:null,mapping:{},confidence:'none',headers:table.headers,reasons:['Prepared '+table.prepared.studies.length+' '+table.prepared.measure+' effects. Download or copy the table below; no pooled estimate has been calculated.']};
    var pair = treatPair(table.headers), named = pair && namedPairs(table, pair), empty = blankColumns(table), H = table.headers, d;
    if(!(table.reading && table.reading.columns.kind)) {
      var packed=H.filter(function(h,j){return table.rows.some(function(r){return /(?:\bE\d*|\bC)\s*:\s*[+-]?\d.*(?:±|\+\/-|\d\s*\/\s*\d)/i.test(r[j]||'');});});
      if(packed.length) return {type:null,mapping:mapColumns(H,null,empty),confidence:'none',headers:H,reasons:['Ambiguous packed arm cells in '+packed.join(', ')+'. Separate means, SDs and group sizes, or events and totals, into numeric columns and identify each treatment. The page does not infer arm identities, combine arms or guess whether ± is SD or SE.']};
    }
    if (!(table.reading && table.reading.columns.kind) && wideArms(table)) return {type:null,mapping:mapColumns(H,null,empty),confidence:'none',headers:H,reasons:['This is a wide table with several numbered treatment arms. Choose Network: numbered arm columns under Columns and rows, then choose the outcome columns. No arm or outcome is selected automatically.']};
    // RevMan exports can contain several analyses, including different outcomes for the same study.
    var analysis=H.findIndex(function(h){return /^(analysis|analysisid|analysisname|analysisnumber)$/.test(norm(h));});
    if(analysis>=0 && H.some(function(h,j){return norm(h)==='estimate' && empty[j];}) && H.some(function(h,j){return norm(h)==='se' && empty[j];})) {
      var values=Array.from(new Set(table.rows.map(function(r){return r[analysis];}).filter(Boolean)));
      if(values.length>1) return {type:null,mapping:mapColumns(H,null,empty),confidence:'none',headers:H,reasons:['Column '+H[analysis]+' contains several analyses: '+values.join(', ')+'. Choose one analysis under Columns and rows before pooling. The empty estimate and se columns are not used.']};
    }
    if (table.reading && table.reading.columns.kind) { d = detectAs(table); if (d.layout === "contrast") d.reasons.push(direction(table, d)); }
    else if (named) {
      var q = mapColumns(H, pair, empty), effect = has(q, "est") && (has(q, "se") || has(q, "vi") || has(q, "lo", "hi")), arms = has(q, "ev1", "n1", "ev0", "n0") || has(q, "m1", "sd1", "n1", "m0", "sd0", "n0");
      if ((effect || arms) && named.pairs > 1) {
        chooseEffect(q, table);
        d = { type: "network", layout: arms ? "wide" : "contrast", mapping: q, confidence: "high", headers: H, pairs: named.pairs, reasons: ["Columns " + H[pair[0]] + " and " + H[pair[1]] + " name the two treatments of each row, and the rows hold " + named.pairs + " different comparisons of " + named.names + " treatments: a network. Pooling them as one comparison would mix different questions."] };
        d.reasons.push(arms ? "The first group's numbers are read as " + H[pair[0]] + ", the second group's as " + H[pair[1]] + "." : direction(table, d)); if (!arms) d.reasons = d.reasons.concat(othersNotUsed(table, q)); return d;
      }
      if (effect || arms) { delete q.t1; delete q.t2; d = detectPlain(table, q); }
    }
    if (!d) d = detectPlain(table, mapColumns(H, null, empty));
    if(pair && (!d.type || d.type==='network' && d.layout==='contrast' && d.mapping.est===undefined)) return {type:null,mapping:mapColumns(H,null,empty),confidence:'none',headers:H,reasons:['Ambiguous wide table: '+H[pair[0]]+' and '+H[pair[1]]+' name treatments, but no complete outcome columns were selected. Choose one outcome and its events/totals or means/SDs/n under Columns and rows; treatment names alone cannot define a network.']};
    if(table.derivedMeasure) d.derivedMeasure=table.derivedMeasure;
    if (named && named.pairs > 1 && /^(effect-se|effect-ci|binary|continuous)$/.test(d.type)) d.pooled = named.pairs;
    return d;
  }
  function direction(table, d) { var m = d.mapping, H = table.headers, f = table.rows.filter(function (r) { return r[m.t1] && r[m.t2]; })[0]; return "Each effect is read as " + H[m.t1] + " compared with " + H[m.t2] + ", as R's netmeta does" + (f ? ". In the first row that is " + f[m.t1] + " compared with " + f[m.t2] : "") + "."; }
  // How many different pairs of treatments the rows compare (A with B and B with A are one pair, but two here if both occur, because their signs differ).
  function namedPairs(table, pair) {
    var seen = {}, names = {}, n = 0, k = 0, first = null, wide = badWidth(table);
    table.rows.forEach(function (r, i) { if (wide[i + 1]) return; var a = String(r[pair[0]]).trim(), b = String(r[pair[1]]).trim(); if (!a || !b) return; if (!first) first = [a, b]; [a, b].forEach(function (x) { x = x.toLowerCase(); if (!names["_" + x]) { names["_" + x] = true; k++; } }); var q = (a + "\u0000" + b).toLowerCase(); if (!seen["_" + q]) { seen["_" + q] = true; n++; } });
    if (!first || k > table.rows.length + 1 && Object.keys(names).every(function (x) { return isFinite(num(x.slice(1))); })) return null; // numbers that rarely repeat are sizes or doses, not codes of treatments
    return { pairs: n, names: k };
  }
  function detectPlain(table, m) {
    var reasons = [], type = null, conf = "high";
    // "ni" is the total sample size (metafor) unless a second arm's n is there to pair it with.
    if (m.n1 !== undefined && m.n === undefined && m.n0 === undefined && norm(table.headers[m.n1]) === "ni") { m.n = m.n1; delete m.n1; }
    if (m.r !== undefined && m.n === undefined && m.n1 !== undefined && m.n0 === undefined && m.ev1 === undefined) { m.n = m.n1; delete m.n1; }
    if (m.r !== undefined && m.n === undefined && m.total !== undefined) { m.n = m.total; delete m.total; }
    if (m.r === undefined && m.events !== undefined && m.total === undefined && m.n !== undefined) { m.total = m.n; delete m.n; }
    chooseEffect(m, table);
    if (m.dose === undefined && m.label !== undefined) otherDoseHeading(m, table);
    // "level" can as well name a subgroup level: beside a subgroup column it is left as an ordinary column.
    var levelIsAmbiguous = m.dose !== undefined && norm(table.headers[m.dose]) === "level" && table.headers.some(function (h, j) { return j !== m.dose && /sub.?group|^\s*(group|category|stratum|strata)\s*$/i.test(h); });
    function fin(t, why, c) { return { type: t, mapping: m, confidence: c || conf, reasons: why, headers: table.headers }; }
    if (has(m, "tp", "fp", "fn", "tn")) return fin("dta", ["Columns TP, FP, FN, TN found: diagnostic accuracy 2x2 tables."]);
    var labelsRepeat = false;
    if (m.label !== undefined) { var seen = {}, rep = 0; table.rows.forEach(function (r) { var k = r[m.label]; if (seen[k]) rep++; seen[k] = 1; }); labelsRepeat = rep > 0 && rep >= table.rows.length / 4; }
    if (has(m, "label", "treat") && labelsRepeat && (has(m, "events", "total") || has(m, "mean", "sd") ))
      return fin("network", ["A study column that repeats and a treatment/arm column: one row per study arm, the layout of a network meta-analysis."]);
    if (m.dose !== undefined && (has(m, "est", "se") || has(m, "events", "total") || has(m, "mean", "sd") ))
      return fin("dose-response", ["A dose/exposure column next to an effect or counts: dose-response data."]);
    if (m.dose !== undefined && !levelIsAmbiguous && m.label !== undefined && (has(m, "est", "lo", "hi") || has(m, "est", "vi")) && dosesNotNumbers(table, m))
      return { type: null, mapping: m, confidence: "none", headers: table.headers, reasons: ["This looks like a dose-response table: several rows per study, each at its own dose, so they are not pooled as separate studies. The doses are not plain numbers (a unit, a range or words). Write each as one number (10, not 10 mg, 5-10 or low) and put the unit in the column name. If this column is not a dose, rename it."] };
    // The same with confidence limits in place of a standard error: several rows of one study, each at its own dose,
    // share a reference group and are not separate studies. One row per study stays an ordinary table.
    if (m.dose !== undefined && !levelIsAmbiguous && m.label !== undefined && (has(m, "est", "lo", "hi") || has(m, "est", "vi")) && severalDoses(table, m))
      return fin("dose-response", ["A dose column, an effect with its confidence limits or variance and several rows per study: dose-response data."]);
    if (has(m, "ev1", "n1", "ev0", "n0")) return fin("binary", ["Events and totals for two arms (" + [m.ev1, m.n1, m.ev0, m.n0].map(function (i) { return table.headers[i]; }).join(", ") + "): binary outcome, two groups."]);
    if (has(m, "m1", "sd1", "n1", "m0", "sd0", "n0")) return fin("continuous", ["Mean, SD and n for two arms: continuous outcome, two groups."]);
    var one = [m.n, m.total, m.n1, m.n0].filter(function (j) { return j !== undefined; });
    if (has(m, "m1", "sd1", "m0", "sd0") && one.length === 1) // never guessed: the two readings give different standard errors
      return { type: null, ask: "people", column: one[0], mapping: m, confidence: "none", headers: table.headers, reasons: ["Means and SDs of two groups with one column of numbers of people (" + table.headers[one[0]] + "). Is it the size of each group, or the total of both groups? The standard errors depend on it, so the page does not guess."] };
    if (has(m, "r", "n") && !has(m, "est")) return fin("correlation", ["A correlation column (" + table.headers[m.r] + ") with sample sizes: correlation meta-analysis."]);
    if (m.label !== undefined && m.dose === undefined && referenceRows(table, m)) {
      return { type: null, mapping: m, confidence: "none", headers: table.headers, reasons: ["This looks like a dose-response table: in several studies one row is a reference level with no uncertainty. Its rows are not separate studies, so they are not pooled. Name the column holding the dose \"dose\" (columns here: " + table.headers.join(", ") + ")."] };
    }
    if (has(m, "est", "lo", "hi") && !has(m, "se")) preferInsideLimits(table, m);
    if (has(m, "est", "lo", "hi") && !has(m, "se")) return fin("effect-ci", ["An effect with its confidence limits (" + table.headers[m.est] + ", " + table.headers[m.lo] + ", " + table.headers[m.hi] + "): standard errors are derived from the interval.", "The limits are read as 95% limits: SE = (upper - lower) / (2 x 1.96), on the log scale for ratios. If the file holds 90% or 99% limits the standard errors will be wrong (16% too small for 90% limits); convert them to standard errors first."].concat(othersNotUsed(table, m)));
    if (has(m, "est", "se") || (has(m, "est", "vi"))) {
      var tie = resolveTies(table, m, m.se !== undefined ? "se" : "vi");
      if (tie && tie.stop) return { type: null, mapping: m, confidence: "none", headers: table.headers, reasons: [tie.stop] };
      var why = ["An effect size with its standard error or variance: generic inverse-variance meta-analysis.",
        "Effect column: " + table.headers[m.est] + "; " + (m.se !== undefined ? "standard error column: " + table.headers[m.se] : "variance column: " + table.headers[m.vi]) + "."];
      if (tie) why.push(tie.note);
      return fin("effect-se", why.concat(othersNotUsed(table, m)), tie ? "medium" : undefined);
    }
    if(has(m,'est') && /^(smd|cohensd|hedgesg|hedges|g|d)$/.test(norm(table.headers[m.est])) && has(m,'n1','n0')) return {type:null,mapping:m,confidence:'none',headers:table.headers,reasons:["SMD with group sizes: is the effect Cohen's d or Hedges' g? Choose SMD and group sizes under Columns and rows and confirm the definition; no standard error is guessed."]};
    if(has(m,'est') && /^(md|meandifference|diff)$/.test(norm(table.headers[m.est]))) return {type:null,mapping:m,confidence:'none',headers:table.headers,reasons:['A mean difference cannot get a standard error from group sizes alone. For paired observations choose Paired mean difference and confirm that SD is the SD of within-person differences and n is the number of pairs. For independent groups, give both SDs and group sizes, or an SE or confidence limits.']};
    if (has(m, "events", "total") && !has(m, "treat")) return fin("proportion", ["Events out of a total in one group: pooling proportions."], "medium");
    return { type: null, mapping: m, confidence: "none", reasons: ["Could not tell what kind of data this is. Expected columns such as events1, n1, events0, n0 (binary), mean/sd/n per arm (continuous), yi and sei (effect and standard error), r and n (correlations), or TP/FP/FN/TN (diagnostic accuracy). Found: " + table.headers.join(", ")], headers: table.headers };
  }

  // Some study has rows at two or more different numeric doses, and every filled dose cell is a number.
  function severalDoses(table, m) {
    var seen = {}, several = false;
    var allNumbers = table.rows.every(function (r) {
      var cell = String(r[m.dose] == null ? "" : r[m.dose]).trim(), x = num(cell), k = r[m.label];
      if (cell === "") return true;
      if (isNaN(x)) return false;
      if (k) { if (seen[k] !== undefined && seen[k] !== x) several = true; else seen[k] = x; }
      return true;
    });
    return allNumbers && several;
  }

  // The only headings, beyond ROLE.dose, that name a dose column. A heading must match one as a whole after lower
  // case, with underscores, brackets and repeated spaces read as one space; every other heading is an ordinary
  // column. They are taken only when the cells read as amounts and some study has two of them.
  var UNIT = "(?:mg|g|mcg|ug|\u00b5g|\u03bcg)(?:/(?:kg|day|d|week|wk))*";
  var DOSE_HEADING = new RegExp("^(?:dose|doses|dosage|dose level|daily dose|(?:dose|doses|dosage|dose level|daily dose) " + UNIT + "|" + UNIT + ")$");
  var UNIT_HEADING = new RegExp("^" + UNIT + "$");
  function headingKey(h) { return String(h).toLowerCase().replace(/[_()\[\]{}\s]+/g, " ").trim().replace(/ ?\/ ?/g, "/"); }
  function otherDoseHeading(m, table) {
    var used = {};
    Object.keys(m).forEach(function (role) { if (role !== "_also") used[m[role]] = true; });
    Object.keys(m._also || {}).forEach(function (role) { m._also[role].forEach(function (i) { used[i] = true; }); });
    table.headers.some(function (h, j) {
      // "g" is also read as an effect (Hedges g): beside counts and no standard error or limits it is grams.
      var grams = m.est === j && m.events !== undefined && (m.total !== undefined || m.n !== undefined) && m.se === undefined && m.vi === undefined && m.lo === undefined;
      if ((used[j] && !grams) || !DOSE_HEADING.test(headingKey(h))) return false;
      var seen = {}, several = false;
      var amounts = table.rows.every(function (r) {
        var cell = String(r[j] == null ? "" : r[j]).trim(), k = r[m.label];
        if (cell === "") return true;
        if (!/\d|\b(low|medium|moderate|high|dose|placebo|none|control)\b/i.test(cell)) return false;
        if (k) { if (seen[k] !== undefined && seen[k] !== cell) several = true; else seen[k] = cell; }
        return true;
      });
      if (amounts && several) { m.dose = j; if (grams) delete m.est; }
      return amounts && several;
    });
  }

  // "10 mg", "5-10", "low dose": some study has two different dose cells, not all dose cells are numbers, and the
  // column is named for a dose or its cells read like amounts.
  function dosesNotNumbers(table, m) {
    var seen = {}, several = false, text = false, likeDose = /dos|mg|mcg/i.test(table.headers[m.dose]) || UNIT_HEADING.test(headingKey(table.headers[m.dose]));
    table.rows.forEach(function (r) {
      var cell = String(r[m.dose] == null ? "" : r[m.dose]).trim(), k = r[m.label];
      if (cell === "") return;
      if (isNaN(num(cell))) { text = true; if (/\d|\b(low|medium|moderate|high|dose)\b/i.test(cell)) likeDose = true; }
      if (k) { if (seen[k] !== undefined && seen[k] !== cell) several = true; else seen[k] = cell; }
    });
    return several && text && likeDose;
  }

  // Studies that have both a reference row (its limits equal to the estimate, or a standard error of 0) and other
  // rows: the layout of a dose-response table whatever its dose column is called. Two such studies are enough.
  function referenceRows(table, m) {
    var ref = {}, other = {};
    table.rows.forEach(function (r) {
      var y = num(r[m.est]), k = r[m.label];
      if (!k || isNaN(y)) return;
      var blank = function (i) { return i === undefined || String(r[i] == null ? "" : r[i]).trim() === ""; };
      var isRef = (m.lo !== undefined && m.hi !== undefined && num(r[m.lo]) === y && num(r[m.hi]) === y) || (m.se !== undefined && num(r[m.se]) === 0) || (m.vi !== undefined && num(r[m.vi]) === 0) ||
        ((m.se !== undefined || m.vi !== undefined || m.lo !== undefined) && (y === 0 || y === 1) && blank(m.se) && blank(m.vi) && blank(m.lo) && blank(m.hi));
      (isRef ? ref : other)[k] = true;
    });
    return Object.keys(ref).filter(function (k) { return other[k]; }).length >= 2;
  }

  // ---------- validation ----------
  function validate(table, det) {
    var f = [], m = det.mapping, type = det.type, rows = table.rows;
    function add(sev, code, msg, rowIdx) { f.push({ severity: sev, code: code, msg: msg, rows: rowIdx || [] }); }
    var ambiguous = []; rows.forEach(function (r, i) { if (ambiguousComma(table, r)) ambiguous.push(i + 1); });
    if (ambiguous.length) add("error", "DECIMAL_CONVENTION", DECIMAL_CHOICE, ambiguous);
    if (!type) { add("error", "UNDETECTED", det.reasons[0]); return f; }
    var lab = function (r, i) { return m.label !== undefined && r[m.label] ? r[m.label] : "row " + (i + 1); };
    var wide = badWidth(table), we = table.widthErrors || [];
    if (we.length) {
      var more = we.filter(function (w) { return w.found > w.expected; }).length;
      add("error", "ROW_WIDTH", "Row" + (we.length > 1 ? "s " : " ") + we.map(function (w) { return w.row + " (" + w.found + " fields)"; }).join(", ") +
        (we.length > 1 ? " do" : " does") + " not have the " + we[0].expected + " fields of the header, so the numbers cannot be assigned to the columns. " +
        (we.length > 1 ? "Those rows are" : "That row is") + " left out." +
        (more && table.delimiter === "," ? " A study name containing a comma must be in double quotes (\"Smith, 2020\"); decimal commas cannot be read in a comma-separated table: use decimal points, or semicolons between the columns." : more ? " A cell containing the column separator must be in double quotes." : " Is a cell missing?"),
        we.map(function (w) { return w.row; }));
    }
    table.headers.forEach(function (h, j) {
      var used = false; Object.keys(m).forEach(function (role) { if (m[role] === j) used = true; });
      if (!used && /^(exclude[ds]?|include[ds]?|subset|omit|omitted|drop|dropped|keep|use|selected?)$/.test(norm(h)))
        add("warn", "SELECTION_COLUMN_NOT_USED", "Column '" + h + "' is not used to select studies here: every row is analysed. Delete the rows you want to leave out.");
    });
    // labels
    if (m.label !== undefined && type !== "network" && type !== "dose-response") {
      var seen = Object.create(null), dups = [];
      rows.forEach(function (r, i) { var k = (r[m.label] || "").toLowerCase(); if (!k) return; if (seen[k] !== undefined) dups.push(i + 1); else seen[k] = i; });
      if (dups.length) add("warn", "DUP_LABEL", "Study label used more than once (row" + (dups.length > 1 ? "s " : " ") + dups.join(", ") + "). Two entries of the same study would be counted twice.", dups);
    }
    // A row that looks like the table's own total ("Total", "Overall", "Pooled"...) is analysed as one more study, which counts every study twice
    // and takes the weight of the combined estimate. Found by the 31 Dec 2026 sweep (an Excel summary line under the data). A warning, not a refusal:
    // it names the row and says what to do; the analysis is unchanged.
    if (m.label !== undefined && type !== "network" && type !== "dose-response") {
      var SUMMARY = /^(grand\s+total|sub-?total|total|overall|pooled|summary|combined|all\s+studies(\s+(combined|together|pooled))?|total\s+(general|geral|global)|gesamt(ergebnis|summe)?|summe|somme|suma|totale|totaal|totalt|all\s+trials(\s+(combined|together|pooled))?|random[- ]effects?|fixed[- ]effects?|common[- ]effect|meta-?analysis|weighted\s+(mean|average))(\s*[:(\-].*|\s+(effect|estimate|result|ma|model|rr|or|hr|smd|md))?\s*$/i;
      var sumRows = [];
      rows.forEach(function (r, i) { var l = String(r[m.label] == null ? "" : r[m.label]).trim(); if (l && l.length <= 40 && SUMMARY.test(l)) sumRows.push(i + 1); });
      if (sumRows.length) add("warn", "SUMMARY_ROW", "Row" + (sumRows.length > 1 ? "s " : " ") + sumRows.join(", ") + " (\"" + String(rows[sumRows[0] - 1][m.label]).trim() + "\") looks like a total or pooled result, not a study. It is analysed as a study, so every study would be counted twice. Delete the row if it is a summary line.", sumRows);
    }
    if (m.label !== undefined) {
      var seenAt = {}, sets = table.headers.map(function (h, j) { var v = {}; rows.forEach(function (r) { if (r[j]) v[r[j]] = 1; }); return { h: h, n: Object.keys(v).length }; }).filter(function (c) { return c.n > 1 && /^(outcome|endpoint|analysis|analysisid|analysisname|analysisnumber|outcomename|outcomemeasure|outcometype|timepoint|followuptime|subset|dataset)s?$/.test(norm(c.h)); });
      if (sets.length && rows.some(function (r) { var k = String(r[m.label]).toLowerCase(), was = seenAt[k]; seenAt[k] = true; return was; })) add("warn", "SEVERAL_OUTCOMES", "Column '" + sets[0].h + "' has " + sets[0].n + " different values, so this table may hold more than one analysis. Under \"Columns and rows\" you can use the rows of one at a time.");
    }
    // No study column was recognised: study labels become "row n", so the repeated-study checks cannot run. If a text column
    // that is not used has repeated values, the rows are probably several outcomes or arms of fewer studies and that column is
    // probably a misspelt study heading ("Authots"). Say so; never assume which column it is.
    if (m.label === undefined && type !== "network" && type !== "dose-response" && rows.length > 2) {
      var usedCols = {}; Object.keys(m).forEach(function (role) { usedCols[m[role]] = true; });
      var cand = table.headers.map(function (h, j) {
        if (usedCols[j]) return null;
        var vals = rows.map(function (r) { return String(r[j] == null ? "" : r[j]).trim(); }).filter(Boolean), distinct = Object.create(null);
        vals.forEach(function (v) { distinct[v.toLowerCase()] = 1; });
        var nd = Object.keys(distinct).length, textual = vals.length > 0 && vals.filter(function (v) { return isNaN(num(v)); }).length >= vals.length * 0.8;
        return textual && nd > 1 && nd < vals.length ? { h: h, n: vals.length, d: nd } : null;
      }).filter(Boolean)[0];
      if (cand) add("warn", "STUDY_COLUMN_NOT_FOUND", "No study column was recognised, so every row is treated as a separate study and the checks for the same study entered twice are off. Column '" + cand.h + "' has " + cand.n + " rows but only " + cand.d + " different values: if it names the studies, " + cand.n + " rows from " + cand.d + " studies would be analysed as " + cand.n + " independent studies. Rename that heading to Study, or add the line  # columns: kind=\"effect\" label=\"" + cand.h + "\"  above the table, then run again.");
    }
    if (det.pooled) add("warn", "MIXED_COMPARISONS", "These rows compare different treatments with each other. One pooled result averages over " + det.pooled + " different comparisons and does not say how any two treatments compare.");
    else if (m.treat !== undefined && !/^group$/.test(norm(table.headers[m.treat])) && /^(effect-se|effect-ci|binary|continuous)$/.test(type)) {
      var kinds = {}; rows.forEach(function (r) { var k = String(r[m.treat] || "").trim().toLowerCase(); if (k) kinds[k] = 1; }); kinds = Object.keys(kinds).length;
      if (kinds > 1) add("warn", "SEVERAL_TREATMENTS", "Column '" + table.headers[m.treat] + "' names " + kinds + " different treatments. The pooled result is one average over all of them. For a network, add a column with what each was compared with (for example treat1 and treat2).");
    }
    // identical numeric rows
    var sig = {}, same = [];
    rows.forEach(function (r, i) { var k = r.filter(function (_, j) { return j !== m.label; }).join("|"); if (sig[k] !== undefined) same.push(i + 1); else sig[k] = i; });
    if (same.length) add("warn", "DUP_ROW", "Row" + (same.length > 1 ? "s " : " ") + same.join(", ") + " repeat every number of an earlier row: possible double entry.", same);
    var cols = {
      binary: ["ev1", "n1", "ev0", "n0"], continuous: ["m1", "sd1", "n1", "m0", "sd0", "n0"], correlation: ["r", "n"],
      "effect-se": ["est"], "effect-ci": ["est", "lo", "hi"], proportion: ["events", "total"], dta: ["tp", "fp", "fn", "tn"],
      network: [], "dose-response": ["dose"]
    }[type] || [];
    var bad = {};
    cols.forEach(function (role) {
      rows.forEach(function (r, i) {
        var raw = r[m[role]], v = num(raw);
        if (isNaN(v) && !wide[i + 1]) { (bad[role] = bad[role] || []).push(i + 1); }
      });
    });
    Object.keys(bad).forEach(function (role) { add("error", "NON_NUMERIC", "Column '" + table.headers[m[role]] + "' has missing or non-numeric values in row" + (bad[role].length > 1 ? "s " : " ") + bad[role].join(", ") + ". Those studies cannot be used.", bad[role]); });
    var pct = [];
    rows.forEach(function (r, i) { cols.forEach(function (role) { if (/%\s*$/.test(String(r[m[role]] || ""))) pct.push(i + 1); }); });
    if (pct.length) add("error", "PERCENT", "Percent values cannot be used as counts. Confirm percent-to-count conversion under Columns and rows; excluded rows " + Array.from(new Set(pct)).join(", ") + ".", pct);
    function each(fn) { rows.forEach(function (r, i) { if (!wide[i + 1]) fn(r, i); }); }
    function g(r, role) { return num(r[m[role]]); }
    if (type === "binary" || type === "proportion" || type === "dta") {
      var evTot = type === "binary" ? [["ev1", "n1"], ["ev0", "n0"]] : type === "proportion" ? [["events", "total"]] : [];
      var impossible = [], neg = [], frac = [], zeros = 0, rowsChecked = 0, rowsNoInfo = 0;
      each(function (r, i) {
        if (type === "binary") { var e1 = g(r, "ev1"), t1 = g(r, "n1"), e0 = g(r, "ev0"), t0 = g(r, "n0"); if (!isNaN(e1 + t1 + e0 + t0)) { rowsChecked++; if ((e1 === 0 && e0 === 0) || (e1 === t1 && e0 === t0)) rowsNoInfo++; } }
        evTot.forEach(function (p) {
          var e = g(r, p[0]), n = g(r, p[1]);
          if (isNaN(e) || isNaN(n)) return;
          if (e > n) impossible.push(i + 1); if (e < 0 || n <= 0) neg.push(i + 1);
          if (e % 1 !== 0 || n % 1 !== 0) frac.push(i + 1);
          if (e === 0 || e === n) zeros++;
        });
        if (type === "dta") ["tp", "fp", "fn", "tn"].forEach(function (k) { var v = g(r, k); if (v < 0) neg.push(i + 1); if (!isNaN(v) && v % 1 !== 0) frac.push(i + 1); if (v === 0) zeros++; });
      });
      if (impossible.length) add("error", "EVENTS_GT_TOTAL", "More events than participants in row" + (impossible.length > 1 ? "s " : " ") + Array.from(new Set(impossible)).join(", ") + ".", impossible);
      if (neg.length) add("error", "NEGATIVE_COUNT", "A negative count or a total of zero in row" + (neg.length > 1 ? "s " : " ") + Array.from(new Set(neg)).join(", ") + ".", neg);
      if (frac.length) add("warn", "FRACTIONAL_COUNT", "Counts with decimals in row" + (frac.length > 1 ? "s " : " ") + Array.from(new Set(frac)).join(", ") + ": counts of people should be whole numbers; they were used as entered.", frac);
      if (zeros && type === "binary" && rowsChecked > 0 && rowsNoInfo === rowsChecked) add("info", "ZERO_CELLS", zeros + " arm" + (zeros > 1 ? "s have" : " has") + " zero events (or all events), and every study has none in both arms, so a 0.5 continuity correction cannot give a pooled relative effect. Use the rare-events page for the risk difference or an exact method.");
      else if (zeros) add("info", "ZERO_CELLS", zeros + " arm" + (zeros > 1 ? "s have" : " has") + " zero events (or all events). A 0.5 continuity correction is applied to those studies; with many such studies use the rare-events page instead.");
    }
    if (type === "continuous") {
      var zeroSd = [], badsd = [], badn = [];
      each(function (r, i) { var s1 = g(r, "sd1"), s0 = g(r, "sd0"); if (s1 < 0 || s0 < 0 || (s1 === 0 && s0 === 0)) badsd.push(i + 1); else if (s1 === 0 || s0 === 0) zeroSd.push(i + 1); if (g(r, "n1") < 2 || g(r, "n0") < 2) badn.push(i + 1); });
      if (zeroSd.length) add("warn", "SD_NOT_POSITIVE", "A standard deviation of 0 in one group in row" + (zeroSd.length > 1 ? "s " : " ") + zeroSd.join(", ") + ". The study is used as typed, as R's metafor does, and counts for a lot because it looks very precise. Is it a standard error, or missing data coded as 0?", zeroSd);
      if (badsd.length) add("error", "SD_NOT_POSITIVE", "A standard deviation below zero, or zero in both groups, in row" + (badsd.length > 1 ? "s " : " ") + badsd.join(", ") + ". Is it a standard error, or missing data coded as 0?", badsd);
      if (badn.length) add("error", "N_TOO_SMALL", "Fewer than 2 participants in an arm, row" + (badn.length > 1 ? "s " : " ") + badn.join(", ") + ".", badn);
      var sdBig = [];
      each(function (r, i) { var a = Math.abs(g(r, "m1")), b = Math.abs(g(r, "m0")); if (g(r, "sd1") > 0 && g(r, "sd0") > 0 && (Math.max(g(r, "sd1"), g(r, "sd0")) / Math.min(g(r, "sd1"), g(r, "sd0")) > 4)) sdBig.push(i + 1); });
      if (sdBig.length) add("warn", "SD_RATIO", "The two arms' SDs differ by more than 4-fold in row" + (sdBig.length > 1 ? "s " : " ") + sdBig.join(", ") + ": check for an SE entered as an SD, or different units.", sdBig);
    }
    // Several comparisons that may share one control group. These are questions for the reader: nothing is changed, assumed or excluded.
    if (type === "binary" || type === "continuous") {
      var ctrl = type === "binary" ? ["ev0", "n0"] : ["m0", "sd0", "n0"], arm = type === "binary" ? ["ev1", "n1"] : ["m1", "sd1", "n1"], bySig = Object.create(null), fracN = [], names = Object.create(null);
      each(function (r, i) {
        if (type === "continuous") { ["n1", "n0"].forEach(function (k) { var v = g(r, k); if (isFinite(v) && v % 1 !== 0 && fracN.indexOf(i + 1) < 0) fracN.push(i + 1); }); }
        var cs = ctrl.map(function (k) { return String(r[m[k]]).trim(); }).join("|"), as = arm.map(function (k) { return String(r[m[k]]).trim(); }).join("|");
        if (ctrl.every(function (k) { return String(r[m[k]]).trim() !== ""; })) (bySig[cs] = bySig[cs] || []).push({ row: i + 1, arm: as });
        if (m.label !== undefined) { var raw = String(r[m.label]).trim(), core = raw.replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "").replace(/\s+/g, " ").trim().toLowerCase(); if (core && core !== raw.toLowerCase()) (names[core] = names[core] || []).push({ row: i + 1, raw: raw }); }
      });
      if (fracN.length) add("warn", "FRACTIONAL_N", "A group size with decimals (for example 11.5) in row" + (fracN.length > 1 ? "s " : " ") + fracN.join(", ") + ". Is a shared control group split between comparisons, or an average of several counts? The page has used the numbers as typed and changed nothing; if a control group was divided, the comparisons are not independent.", fracN);
      var shared = Object.keys(bySig).map(function (k) { return bySig[k]; }).filter(function (l) { return l.length > 1 && l.some(function (x) { return x.arm !== l[0].arm; }); });
      if (shared.length) { var rowsS = []; shared.forEach(function (l) { l.forEach(function (x) { rowsS.push(x.row); }); }); add("warn", "SHARED_CONTROL_VALUES", "Rows " + rowsS.join(", ") + " have identical control-group numbers but different treatment-group numbers. Is one control group shared between several comparisons? If so these rows are not independent and one pooled result treats them as if they were. Nothing has been changed.", rowsS); }
      var bracketed = Object.keys(names).map(function (k) { return names[k]; }).filter(function (l) { return l.length > 1 && l.some(function (x) { return x.raw !== l[0].raw; }); });
      if (bracketed.length) { var rowsB = []; bracketed.forEach(function (l) { l.forEach(function (x) { rowsB.push(x.row); }); }); add("warn", "NAMES_DIFFER_IN_BRACKETS", "Rows " + rowsB.join(", ") + " have study names that differ only inside brackets (for example '" + bracketed[0][0].raw + "' and '" + bracketed[0][1].raw + "'). Are these several comparisons from one study, perhaps sharing a control group? The page has treated them as separate studies and changed nothing.", rowsB); }
    }
    if (type === "effect-se") {
      var badse = [];
      each(function (r, i) { if (m.se !== undefined) { if (!(g(r, "se") > 0)) badse.push(i + 1); } else if (m.vi !== undefined) { if (!(g(r, "vi") > 0)) badse.push(i + 1); } });
      if (badse.length) add("error", "SE_NOT_POSITIVE", "A standard error (or variance) of zero, negative or missing in row" + (badse.length > 1 ? "s " : " ") + badse.join(", ") + ".", badse);
      // A variance under an SE heading cannot be told from a small SE by value. A variance is the square of the SE, so with typical effects (0.1 to 1)
      // and SEs (0.1 to 0.5) reading it as an SE makes every study look very precise: the median |effect| / "SE" is far above what independent
      // studies give. A notice only (the analysis is unchanged, nothing is refused): on 15 published datasets and 5 stored paper tables it never fired
      // on a table as given, and fired on 4 of the 15 when their SE column was replaced by its square, so it is a partial check, not a test. Single-group
      // results do reach it as given (6 of 7 published sets tried in metafor: log odds of an event, rates, means, reliabilities), so it is information, not a warning.
      if (m.se !== undefined && !badse.length) {
        var zs = []; each(function (r) { var e = g(r, "est"), se = g(r, "se"); if (isFinite(e) && se > 0) zs.push(Math.abs(e) / se); });
        if (zs.length >= 5) { var zm = median(zs); if (zm > 6) add("info", "SE_MAY_BE_VARIANCE", "The typical effect is " + zm.toFixed(1) + " times its standard error (median over " + zs.length + " studies). That is common for single-group results (a prevalence, a rate, a mean, a reliability) but unusual when two groups are compared. If column '" + table.headers[m.se] + "' holds variances, not standard errors (SE = square root of the variance), the weights and the summary are wrong. Nothing was changed."); }
      }
    }
    if (type === "effect-se" || type === "effect-ci") {
      var sc = sideCols(table, m), kinds = Object.create(null);
      if (sc.measure >= 0) each(function (r) { var lg = loggedInCell(r[sc.measure]), v = lg ? "log " + lg.toLowerCase() : measureInCell(r[sc.measure]); if (v) kinds[v] = 1; });
      // A column headed exactly "Measure" (the IPD-Meta-Pro export writes one) that holds a value this reader does not know is named, not guessed at.
      if (sc.measure >= 0 && norm(table.headers[sc.measure]) === "measure") {
        var unk = []; each(function (r, i) { var c = String(r[sc.measure] === undefined || r[sc.measure] === null ? "" : r[sc.measure]).trim(); if (c && !loggedInCell(c) && !measureInCell(c) && unk.indexOf(c) < 0) unk.push(c); });
        if (unk.length) add("error", "MEASURE_NOT_RECOGNISED", "The Measure column holds a value this page does not know (" + unk.slice(0, 5).join(", ") + "). It reads OR, RR, HR, MD, SMD, RD and, for an estimate already on the log scale, log OR, log RR, log HR. Nothing was guessed.");
      }
      var kl = Object.keys(kinds);
      if (kl.length > 1) add("error", "MIXED_MEASURES", "The column \u2018" + table.headers[sc.measure] + "\u2019 holds more than one measure (" + kl.join(", ").toUpperCase() + "). Their estimates are not on one scale and cannot be pooled together. Keep the rows of one measure.");
    }
    if (type === "effect-ci") {
      var badci = [];
      each(function (r, i) { var e = g(r, "est"), l = g(r, "lo"), h = g(r, "hi"); if (!(l <= e && e <= h) || l === h) badci.push(i + 1); });
      if (badci.length) add("error", "CI_NOT_AROUND_ESTIMATE", "The estimate is not between its limits (or the interval has no width) in row" + (badci.length > 1 ? "s " : " ") + badci.join(", ") + ". Columns swapped?", badci);
    }
    if (type === "correlation") {
      var badr = [], smalln = [];
      each(function (r, i) { var v = g(r, "r"), n = g(r, "n"); if (!(Math.abs(v) < 1)) badr.push(i + 1); if (!(n > 3)) smalln.push(i + 1); });
      if (badr.length) add("error", "R_OUT_OF_RANGE", "A correlation of 1 or more in size, or missing, in row" + (badr.length > 1 ? "s " : " ") + badr.join(", ") + ".", badr);
      if (smalln.length) add("error", "N_TOO_SMALL", "Fisher's z needs n above 3; row" + (smalln.length > 1 ? "s " : " ") + smalln.join(", ") + " do not have it.", smalln);
    }
    // outliers on the analysis scale (only if effects can be built)
    try {
      var fx = toEffects(table, det, {}), ys = fx.studies.map(function (s) { return s.yi; });
      if (ys.length >= 5) {
        var med = median(ys), mad = median(ys.map(function (y) { return Math.abs(y - med); })) * 1.4826;
        if (mad > 0) { var out = []; fx.studies.forEach(function (s) { if (Math.abs(s.yi - med) / mad > 3.5) out.push(s.row); }); if (out.length) add("warn", "OUTLIER", "Effect size far from the others (more than 3.5 robust SDs from the median) in row" + (out.length > 1 ? "s " : " ") + out.join(", ") + ". Check for a typo or a sign error before trusting a pooled result.", out); }
      }
    } catch (e) { /* effects not buildable: the errors above say why */ }
    if (rows.length < 2 && type !== "network" && type !== "dose-response" && type !== "dta") add("error", "TOO_FEW", "Meta-analysis needs at least 2 studies; found " + rows.length + ".");
    return f;
  }
  function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }

  // ---------- effects ----------
  // opts.measure: binary OR|RR|RD (default OR); continuous SMD|MD (default SMD)
  function toEffects(table, det, opts) {
    opts = opts || {}; var m = det.mapping, type = det.type, studies = [], dropped = [], measure, scale = "identity", wide = badWidth(table);
    function g(r, role) { return num(r[m[role]]); }
    var side = sideCols(table, m), RATIO_VALUE = /^(or|rr|hr|irr|ratio)$/;
    // The interval level a row declares (ci_level 90); 95 when the column is absent or empty. A level outside 50-100 is not read.
    function zLevel(r) { var lv = side.level >= 0 ? Number(String(r[side.level] || "").replace(/%$/, "")) : NaN; if (!isFinite(lv) || lv === 95) return Z975; var C = core(); return lv > 50 && lv < 100 && C && C._qnorm ? C._qnorm(0.5 + lv / 200) : Z975; }
    table.rows.forEach(function (r, i) {
      if (wide[i + 1]) { dropped.push({ label: m.label !== undefined && r[m.label] ? r[m.label] : "Study " + (i + 1), row: i + 1, reason: "Wrong number of fields." }); return; }
      var label = m.label !== undefined && r[m.label] ? r[m.label] : "Study " + (i + 1), yi, vi, ok = true, extra = {}, reason;
      if (ambiguousComma(table, r)) { dropped.push({ label: label, row: i + 1, reason: DECIMAL_CHOICE }); return; }
      var percent = Object.keys(m).some(function (role) { return !/^(label|effectid|treat|t1|t2|_also)$/.test(role) && /%\s*$/.test(String(r[m[role]] || "")); });
      if (percent) { dropped.push({ label: label, row: i + 1, reason: "Percent input: confirm percent-to-count conversion under Columns and rows before analysis." }); return; }
      if (type === "binary") {
        measure = opts.measure || "OR"; scale = measure === "RD" ? "identity" : "log";
        var a = g(r, "ev1"), n1 = g(r, "n1"), c = g(r, "ev0"), n0 = g(r, "n0");
        if (![a, n1, c, n0].every(isFinite) || a > n1 || c > n0 || a < 0 || c < 0 || n1 <= 0 || n0 <= 0) ok = false;
        else { var e = escalcBinary(a, n1 - a, c, n0 - c, measure); yi = e.yi; vi = e.vi; extra = { zero: (a === 0 || c === 0 || a === n1 || c === n0), doubleZero: measure !== "RD" && ((a === 0 && c === 0) || (measure === "OR" && a === n1 && c === n0)) }; }
      } else if (type === "continuous") {
        measure = opts.measure || "SMD"; scale = "identity";
        var m1 = g(r, "m1"), s1 = g(r, "sd1"), N1 = g(r, "n1"), m0 = g(r, "m0"), s0 = g(r, "sd0"), N0 = g(r, "n0");
        if (![m1, s1, N1, m0, s0, N0].every(isFinite) || s1 < 0 || s0 < 0 || s1 + s0 === 0 || N1 < 2 || N0 < 2) ok = false;
        else if (measure === "MD") { yi = m1 - m0; vi = s1 * s1 / N1 + s0 * s0 / N0; }
        else { var sp = Math.sqrt(((N1 - 1) * s1 * s1 + (N0 - 1) * s0 * s0) / (N1 + N0 - 2)), J = hedgesJ(N1 + N0 - 2), gg = J * (m1 - m0) / sp; yi = gg; vi = 1 / N1 + 1 / N0 + gg * gg / (2 * (N1 + N0)); }
      } else if (type === "correlation") {
        measure = "ZCOR"; scale = "fisher";
        var rr = g(r, "r"), nn = g(r, "n");
        if (!isFinite(rr) || !isFinite(nn) || Math.abs(rr) >= 1 || nn <= 3) ok = false; else { yi = 0.5 * Math.log((1 + rr) / (1 - rr)); vi = 1 / (nn - 3); }
      } else if (type === "proportion") {
        measure = "PLO"; scale = "logit";
        var x = g(r, "events"), nt = g(r, "total");
        if (!isFinite(x) || !isFinite(nt) || x < 0 || x > nt || nt <= 0) ok = false; else { extra = { px: x, pn: nt }; var y0 = x, y1 = nt - x; if (y0 === 0 || y1 === 0) { y0 += .5; y1 += .5; } yi = Math.log(y0 / y1); vi = 1 / y0 + 1 / y1; }
      } else if (type === "effect-se" || type === "effect-ci") {
        var est = g(r, "est"), hdr = norm(det.effectIs || table.headers[m.est]);
        var ratio = RATIO_NAME.test(hdr);
        var isLog = /^(log|ln)/.test(hdr), loggedName = "";
        if (!ratio && !isLog && !det.effectIs && side.measure >= 0 && loggedInCell(r[side.measure]) && !/^(yi|te|smd|md|rd|b|beta|coef|coefficient|difference|meandifference|riskdifference)$/.test(hdr)) { isLog = true; loggedName = loggedInCell(r[side.measure]); }
        // The measure column decides only where the heading and the user leave the scale open: a heading such as logHR, yi (metafor: already a log) or a
        // scale the user chose wins, or a log ratio would be logged twice.
        if (!ratio && !isLog && !det.effectIs && !/^(yi|te|smd|md|rd|b|beta|coef|coefficient|difference|meandifference|riskdifference)$/.test(hdr) && side.measure >= 0 && RATIO_VALUE.test(measureInCell(r[side.measure]))) ratio = true;
        measure = opts.measure || (ratio ? (/^(or|oddsratio)$/.test(hdr) ? "OR" : /^(rr|riskratio)$/.test(hdr) ? "RR" : /^(hr|hazardratio)$/.test(hdr) ? "HR" : "ratio") : isLog ? (det.effectIs && { logor: "OR", logrr: "RR", loghr: "HR" }[hdr]) || loggedName || "ratio" : "effect"); scale = (ratio || isLog) ? "log" : "identity";
        if(det.derivedMeasure) measure=det.derivedMeasure;
        if (type === "effect-se") {
          var se = m.se !== undefined ? g(r, "se") : Math.sqrt(g(r, "vi"));
          if (!(se > 0) || !isFinite(se)) reason = "Standard error must be finite and positive (or supply a positive variance).";
          if (ratio && !(est > 0)) ok = false;
          else if (!isFinite(est) || !(se > 0)) ok = false; else { yi = ratio ? Math.log(est) : est; vi = se * se; }
        } else {
          var lo = g(r, "lo"), hi = g(r, "hi");
          if (!isFinite(est) || !isFinite(lo) || !isFinite(hi) || hi <= lo || !(lo <= est && est <= hi)) ok = false;
          else if (ratio) { if (lo <= 0) ok = false; else { yi = Math.log(est); var sx = (Math.log(hi) - Math.log(lo)) / (2 * zLevel(r)); vi = sx * sx; } }
          else { yi = est; var sy = (hi - lo) / (2 * zLevel(r)); vi = sy * sy; }
        }
      } else ok = false;
      if (ok && isFinite(yi) && vi > 0 && isFinite(vi)) studies.push(extra.pn === undefined ? { label: label, yi: yi, vi: vi, row: i + 1, zero: !!extra.zero, doubleZero: !!extra.doubleZero, group: null } : { label: label, yi: yi, vi: vi, row: i + 1, zero: !!extra.zero, doubleZero: !!extra.doubleZero, group: null, px: extra.px, pn: extra.pn }); // px, pn: events and total of a proportion, for the as-published panel
      else dropped.push({ label: label, row: i + 1, reason: reason || "Invalid or non-numeric inputs, or non-positive sampling variance." });
    });
    return { type: type, measure: measure, scale: scale, studies: studies, dropped: dropped };
  }
  // metafor's small-sample correction: exact gamma-function form, J = Gamma(m/2) / (sqrt(m/2) * Gamma((m-1)/2)), m = n1 + n2 - 2
  // (the common 1 - 3/(4m - 1) differs from it by about 1e-4 at m = 18 and 1% at m = 2)
  function lgamma(x) { var c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5], y = x, t = x + 5.5, s = 1.000000000190015, j; t -= (x + 0.5) * Math.log(t); for (j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  function hedgesJ(m) { return Math.exp(lgamma(m / 2) - Math.log(Math.sqrt(m / 2)) - lgamma((m - 1) / 2)); }
  function escalcBinary(a, b, c, d, measure) { // same convention as metafor add=1/2, to="only0", drop00=FALSE
    var aa = a, bb = b, cc = c, dd = d;
    if (a === 0 || b === 0 || c === 0 || d === 0) { aa += .5; bb += .5; cc += .5; dd += .5; }
    if (measure === "RD") { var p1 = aa / (aa + bb), p0 = cc / (cc + dd); return { yi: p1 - p0, vi: aa * bb / Math.pow(aa + bb, 3) + cc * dd / Math.pow(cc + dd, 3) }; }
    if (measure === "RR") return { yi: Math.log((aa / (aa + bb)) / (cc / (cc + dd))), vi: 1 / aa - 1 / (aa + bb) + 1 / cc - 1 / (cc + dd) };
    return { yi: Math.log((aa * dd) / (bb * cc)), vi: 1 / aa + 1 / bb + 1 / cc + 1 / dd };
  }

  // ---------- analysis ----------
  function core() { return global.AlmMaCore || (typeof require !== "undefined" ? require("./ma-core.js") : null); }
  function back(v, scale) { return scale === "log" ? Math.exp(v) : scale === "fisher" ? Math.tanh(v) : scale === "logit" ? 1 / (1 + Math.exp(-v)) : v; }
  // Studies without events in either arm (for an odds ratio also: with events only) say nothing about a relative effect.
  function uninformative(fx) {
    return fx.type === "binary" && fx.studies.length && fx.studies.every(function (s) { return s.doubleZero; })
      ? "All studies have no events in either arm" + (fx.measure === "OR" ? ", or only events in both" : "") + ": no pooled relative effect can be estimated." : null;
  }
  function analyse(fx, opts) {
    opts = opts || {}; var C = core(), k = fx.studies.length;
    if (k < 2) throw new RangeError("Need at least 2 usable studies; got " + k + ".");
    var noInfo = uninformative(fx); if (noInfo) throw new RangeError(noInfo);
    var yi = fx.studies.map(function (s) { return s.yi; }), vi = fx.studies.map(function (s) { return s.vi; });
    var knha = k >= 2 && opts.knha !== false, method = opts.method || "REML";
    var fit = C.pool(yi, vi, { method: method, knha: knha });
    var pi = k >= 3 ? C.predictionInterval({ mu: fit.mu, se: fit.se, tau2: fit.tau2, k: k }) : null;
    var sc = fx.scale;
    return { k: k, method: method, knha: knha, mu: fit.mu, se: fit.se, lo: fit.ciLo, hi: fit.ciHi, tau2: fit.tau2, I2: fit.I2, Q: fit.Q,
      pi: pi ? { lo: pi.lo, hi: pi.hi } : null,
      shown: { est: back(fit.mu, sc), lo: back(fit.ciLo, sc), hi: back(fit.ciHi, sc), pi: pi ? { lo: back(pi.lo, sc), hi: back(pi.hi, sc) } : null },
      scale: sc, measure: fx.measure };
  }

  // ---------- recommendation ----------
  var PAGES = {
    "forest-plot": "Forest plot", "heterogeneity": "Heterogeneity explorer", "funnel-plot": "Funnel plot", "influence": "Influence diagnostics",
    "meta-regression": "Meta-regression", "exact-rare-events": "Exact rare events", "mh-peto": "Mantel-Haenszel / Peto", "rare-events-glmm": "Rare-events GLMM",
    "fragility": "Fragility index", "correlation-ma": "Correlation meta-analysis", "dta-sroc": "DTA SROC explorer", "hsroc": "HSROC / bivariate DTA",
    "nma": "Network meta-analysis", "nma-inconsistency": "NMA inconsistency", "dose-response-ma": "Dose-response meta-analysis", "proportion-ma": "Proportion meta-analysis"
  };
  function recommend(det, fx, an, findings) {
    var out = { primary: null, reason: "", also: [], cautions: [] }, t = det.type;
    function p(k, why) { return { page: k, label: PAGES[k] || k, why: why }; }
    if (t === "dta") { out.primary = p("hsroc", "Diagnostic accuracy needs the bivariate model of sensitivity and specificity, which this page does not fit; HSROC fits it."); out.also = [p("dta-sroc", "Summary ROC curve and the SROC explorer.")]; return out; }
    if (t === "network") { out.primary = p("nma", det.layout ? "Rows that compare different pairs of treatments are network meta-analysis data." : "One row per study arm with a treatment column is network meta-analysis data."); if (det.layout) out.cautions.push("Press \"Plan my analysis\" to analyse this network here. The separate page has its own rule for which treatment an effect favours; check it before you type these numbers there."); out.also = [p("nma-inconsistency", "Check that direct and indirect evidence agree.")]; return out; }
    if (t === "dose-response") { out.primary = p("dose-response-ma", "A dose or exposure column next to the effects needs a dose-response model."); return out; }
    if (t === "correlation") { out.primary = p("correlation-ma", "Correlations are pooled on Fisher's z scale; this page does the same with more options."); }
    else if (t === "proportion") { out.primary = p("proportion-ma", "Single-group proportions are pooled on the logit scale."); }
    else if (t === "binary" && fx && fx.studies.length) {
      var doubleZeros = fx.studies.filter(function (s) { return s.doubleZero; }).length;
      if (doubleZeros && !uninformative(fx)) out.cautions.push(doubleZeros + (doubleZeros === 1 ? " study" : " studies") + " with no events in either arm" + (fx.measure === "OR" ? ", or only events in both," : "") + (doubleZeros === 1 ? " is" : " are") + " included with a 0.5 correction. Such studies provide no observed relative-effect information; unequal arm sizes can make the correction drive the pooled result. Check an analysis excluding them.");
      var zeroShare = fx.studies.filter(function (s) { return s.zero; }).length / fx.studies.length;
      if (zeroShare >= 0.25) { out.primary = p("exact-rare-events", zeroShare >= 0.5 ? "More than half the studies have a zero cell, so continuity corrections would drive the result; the exact method needs none." : "A quarter or more of the studies have a zero cell; the exact method needs no continuity correction."); out.also.push(p("mh-peto", "Classic alternatives for sparse 2x2 tables."), p("rare-events-glmm", "Mixed-model alternative.")); }
      else out.primary = p("forest-plot", "Binary outcome in two groups: pool the odds ratios and look at the forest plot first.");
      out.also.push(p("fragility", "How many events would have to change to lose significance."));
    } else out.primary = p("forest-plot", t === "continuous" ? "Continuous outcome in two groups: pool the standardised mean differences and look at the forest plot first." : "Effect sizes with standard errors: pool them by inverse variance and look at the forest plot first.");
    if (fx && fx.studies.length >= 2) {
      out.also.push(p("heterogeneity", "How much the studies disagree (tau-squared, I-squared, prediction interval)."), p("influence", "Whether one study drives the result."));
      if (fx.studies.length >= 10) out.also.push(p("funnel-plot", independenceText(fx.studies) ? countText(fx.studies) + ": small-study checks here treat the rows as independent." : "10 or more studies: small-study effects can be looked at."));
      if (fx.studies.length >= 10 && /^(SMD|OR|ZCOR|PLO)$/.test(fx.measure)) out.cautions.push("For " + ({ SMD: "standardised mean differences", OR: "odds ratios", ZCOR: "correlations", PLO: "proportions" })[fx.measure] + " the effect and its standard error are linked, so Egger's test can raise false alarms when nothing is missing; read an asymmetry test as a prompt to look, not as proof (Peters' test is the usual choice for counts).");
      else out.cautions.push((independenceText(fx.studies) ? countText(fx.studies) + "; fewer than 10 effect rows" : "Fewer than 10 studies") + ": tests for small-study effects (funnel plot, Egger) have too little power to be informative, so they are not suggested.");
      if (fx.studies.length < 5) out.cautions.push((independenceText(fx.studies) ? countText(fx.studies) + "; fewer than 5 effect rows" : "Fewer than 5 studies") + ": the between-study variance is very uncertain. The ordinary Hartung-Knapp adjustment can give narrower intervals than the normal approximation, even a zero-width interval for identical effects; do not read much into I-squared.");
    }
    return out;
  }

  // ---------- plain-language output ----------
  function f(x, d) { if (!isFinite(x)) return "NA"; var a = Math.abs(x); if (d === undefined && a > 0 && a < 0.001) return x.toPrecision(2); /* 0.00026, not 0.000 */ d = d === undefined ? (a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3) : d; return x.toFixed(d); }
  function measureName(fx) { var m = fx.measure; return { HR: "hazard ratio",  OR: "odds ratio", RR: "risk ratio", RD: "risk difference", SMD: "standardised mean difference (Hedges' g)", MD: "mean difference", ZCOR: "correlation (via Fisher's z)", PLO: "proportion (via the logit)" }[m] || (m && /ratio/.test(m) ? "ratio" : m && /log/.test(m) ? "ratio" : "effect"); }
  // The usual figures, or more decimals for a narrow interval: an HR of 1.008 (1.003 to 1.013) read "1.01 (1.00 to 1.01)",
  // next to "the interval excludes 1". A width below 0.05 is shown with two figures.
  function figures(lo, hi, nullV) {
    var width = Math.abs(hi - lo), dp = width > 1e-14 && width > 1e-9 * Math.max(Math.abs(lo), Math.abs(hi)) && width < 0.05 ? Math.min(15, Math.ceil(-Math.log10(width)) + 1) : null;
    var g = function (x) { if (dp === null || !isFinite(x)) return f(x); var t = x.toFixed(dp); return x !== 0 && Number(t) === 0 ? f(x) : t; /* a nonzero value never prints as 0.0000 or -0.0000 */ };
    // A limit that is strictly on one side of the null value must not be PRINTED as the null value (1.00 to 1.28 beside
    // "excludes 1"): add decimals, up to 15, until neither limit rounds onto it.
    if (typeof nullV === "number" && isFinite(lo) && isFinite(hi) && (lo > nullV || hi < nullV) && (Number(g(lo)) === nullV || Number(g(hi)) === nullV)) {
      for (var d = (dp === null ? 3 : dp + 1); d <= 15; d++) { if (Number(lo.toFixed(d)) !== nullV && Number(hi.toFixed(d)) !== nullV) { dp = d; break; } }
    }
    return g;
  }
  // A prediction interval is shown with its OWN figures (the CI's width decides how many digits the CI needs, not the PI's),
  // and a limit that is not zero is never shown as 0.00: "-1.22 to 0.00" hid that the interval crossed zero.
  function piText(pi, nullV, noSuffix) {
    if (!pi || !isFinite(pi.lo) || !isFinite(pi.hi)) return "NA";
    var g = figures(pi.lo, pi.hi, nullV === null ? undefined : nullV), one = function (x) { var t = g(x); return x !== 0 && Number(t) === 0 ? x.toPrecision(2) : t; };
    var t = one(pi.lo) + " to " + one(pi.hi);
    if (!noSuffix && nullV !== null && nullV !== undefined && pi.lo <= nullV && pi.hi >= nullV) t += " (includes " + nullV + ", no effect)";
    return t;
  }
  function interpret(fx, an) {
    var ratio = fx.scale === "log", nullV = ratio ? 1 : fx.scale === "fisher" ? 0 : fx.scale === "logit" ? null : 0, name = measureName(fx), S = an.shown, g = figures(S.lo, S.hi, nullV === null ? undefined : nullV), out = [];
    var intro = "Across " + countText(fx.studies) + " the pooled " + name + " is " + g(S.est) + " (95% CI " + g(S.lo) + " to " + g(S.hi) + ").";
    out.push(intro);
    if (independenceText(fx.studies)) out.push(independenceText(fx.studies));
    if (nullV !== null) {
      var excl = S.lo > nullV || S.hi < nullV;
      if (excl) out.push("The interval excludes " + nullV + ", so the average effect is statistically distinguishable from no effect at the 5% level.");
      else out.push("The interval includes " + nullV + " (no effect), so these studies do not rule out no average effect; that is not the same as showing there is none.");
      if (ratio && (fx.measure === "OR" || fx.measure === "RR" || /HR|hr|ratio/.test(fx.measure))) { var pc = Math.abs(1 - S.est) * 100; out.push("A point estimate of " + g(S.est) + " corresponds to about " + f(pc, pc >= 10 ? 0 : 1) + "% " + (S.est < 1 ? "lower" : "higher") + " " + (fx.measure === "OR" ? "odds" : fx.measure === "RR" ? "risk" : "hazard") + " in the first group than in the second, on average."); }
    }
    var i2 = an.I2, band = i2 < 30 ? "low" : i2 < 60 ? "moderate" : i2 < 75 ? "substantial" : "considerable";
    out.push("Between-study heterogeneity is " + band + " (I-squared " + f(i2, 0) + "%, tau-squared " + (an.tau2 > 0 && an.tau2 < 0.0005 ? an.tau2.toPrecision(2) : f(an.tau2, 3)) + (an.k < 5 ? "; with so few studies these are very uncertain" : "") + ").");
    if (an.shown.pi && nullV !== null) { var piEx = S.pi.lo > nullV || S.pi.hi < nullV; out.push("The 95% prediction interval, where the true effect in a new study would be expected to lie, is " + piText(S.pi, nullV, true) + (piEx ? ", which stays on one side of " + nullV + "." : ", which includes " + nullV + ": a new study could show no effect or an effect in the opposite direction.")); }
    else if (an.shown.pi) out.push("The 95% prediction interval is " + piText(S.pi) + ".");
    out.push("Statistical significance is not clinical importance: whether an effect of this size matters to patients depends on the outcome and on what difference is worth having, which this page cannot judge.");
    out.push("This describes an association in the pooled data; it does not by itself show cause, and it is only as reliable as the studies and the data entered.");
    return out;
  }
  // Wald limits of a risk difference can pass -1 or 1 (as in metafor and meta). They are shown as computed; this
  // names the ones that are outside the possible range. Returns "" when none is.
  function rangeNote(fx, an) {
    if (!fx || fx.measure !== "RD") return "";
    var z = 1.959963984540054, out = [];
    fx.studies.forEach(function (s) { var se = Math.sqrt(s.vi), lo = s.yi - z * se, hi = s.yi + z * se;
      if (lo < -1) out.push(s.label + " lower limit " + f(lo)); if (hi > 1) out.push(s.label + " upper limit " + f(hi)); });
    if (an) { if (an.lo < -1) out.push("pooled lower limit " + f(an.lo)); if (an.hi > 1) out.push("pooled upper limit " + f(an.hi));
      if (an.pi && an.pi.lo < -1) out.push("prediction interval lower limit " + f(an.pi.lo)); if (an.pi && an.pi.hi > 1) out.push("prediction interval upper limit " + f(an.pi.hi)); }
    if (!out.length) return "";
    return "Outside the possible range: " + out.slice(0, 6).join("; ") + (out.length > 6 ? "; and " + (out.length - 6) + " more" : "") +
      ". A risk difference lies between -1 and 1. These limits come from the normal approximation (as metafor and meta print them) and are shown as computed, not truncated; read a limit beyond 1 as 1 and a limit below -1 as -1.";
  }
  var ROLE_NAME = { label: "study", year: "year", est: "effect", se: "standard error", vi: "variance", lo: "lower limit", hi: "upper limit", ev1: "events (group 1)", n1: "total (group 1)", ev0: "events (group 0)", n0: "total (group 0)", m1: "mean (group 1)", sd1: "SD (group 1)", m0: "mean (group 0)", sd0: "SD (group 0)", r: "correlation", n: "n", events: "events", total: "total" };
  // Which source columns the page read, by the table's own headings: what an export must carry so a reader can see the choice the page made.
  function columnsUsed(table, det) {
    var m = (det && det.mapping) || {}, H = (table && table.headers) || [];
    var parts = Object.keys(m).filter(function (k) { return k !== "label" && k !== "year" && m[k] !== undefined && H[m[k]] !== undefined; }).map(function (k) { return (ROLE_NAME[k] || k) + ": \"" + H[m[k]] + "\" (column " + (m[k] + 1) + ")"; });
    return parts.join("; ");
  }
  // What a reader of the export needs to judge it: which group each effect is measured against, that the page does not decide what is
  // beneficial, and every data warning that was on screen. Words only; nothing here changes a number.
  function reportNotes(table, det) {
    var m = (det && det.mapping) || {}, H = (table && table.headers) || [], h = function (k) { return m[k] !== undefined && H[m[k]] !== undefined ? "'" + H[m[k]] + "'" : null; }, direction = "";
    var a = h("ev1") || h("m1"), b = h("ev0") || h("m0");
    if (det && (det.type === "binary" || det.type === "continuous") && a && b) direction = "Each effect compares the group in column " + a + " (first) with the group in column " + b + " (second): a ratio above 1, or a difference above 0, means a higher " + (det.type === "binary" ? "event count or risk" : "mean") + " in the first group. Whether higher is better or worse depends on the outcome; the page does not decide that, so state the direction of benefit yourself.";
    else if (det && (det.type === "effect-se" || det.type === "effect-ci") && h("est")) direction = "The effects were used as typed in column " + h("est") + ". Which group is the reference, and whether a higher value is better or worse, comes from your source and was not checked by the page; state the direction of benefit yourself.";
    var warnings = []; try { warnings = validate(table, det).filter(function (f) { return f.severity === "warn" || f.severity === "error"; }).map(function (f) { return f.msg.length > 220 ? f.msg.slice(0, 217) + "..." : f.msg; }); } catch (e) { warnings = []; }
    return { direction: direction, warnings: warnings, text: (direction ? direction + " " : "") + (warnings.length ? "Data warnings shown by the page when this was analysed (" + warnings.length + "): " + warnings.slice(0, 6).join(" | ") + (warnings.length > 6 ? " | and " + (warnings.length - 6) + " more" : "") + "." : "The page showed no data warnings.") };
  }
  function methodsText(fx, an, ctx) {
    ctx = ctx || {}; var meas = { OR: "odds ratios", RR: "risk ratios", RD: "risk differences", SMD: "standardised mean differences (Hedges' g)", MD: "mean differences", ZCOR: "Fisher's z-transformed correlations", PLO: "logit-transformed proportions" }[fx.measure] || "the supplied effect sizes and standard errors";
    var t = "We pooled " + countText(fx.studies) + " using a random-effects model (" + an.method + " estimator for the between-study variance) on " + (fx.scale === "log" ? "the log scale, " : "") + meas + ". " +
      (an.knha ? "Confidence intervals use the Hartung-Knapp adjustment with a t distribution on k-1 degrees of freedom. " : "") +
      (an.pi ? "The 95% prediction interval uses t(k-1) with the variance tau-squared plus the squared standard error of the pooled effect (Cochrane Handbook v6.5). " : "") +
      "Heterogeneity is reported as tau-squared and I-squared. ";
    if (fx.type === "binary" && fx.studies.some(function (s) { return s.zero; })) t += "Studies with a zero cell received a continuity correction of 0.5 in all cells (metafor default, add = 1/2, only for those studies). ";
    if (fx.dropped.length) t += fx.dropped.length + " row" + (fx.dropped.length > 1 ? "s were" : " was") + " excluded because the data could not be used (" + fx.dropped.map(function (d) { return d.label; }).join(", ") + "). ";
    if (independenceText(fx.studies)) t += independenceText(fx.studies) + " ";
    if (ctx.columns) t += "Values were read from the columns " + ctx.columns + ". ";
    if (ctx.notes) t += ctx.notes.text + " ";
    t += "Calculations were done with the Ahmadmeta 'Analyse my data' page" + (ctx.verified ? ", and the pooled estimate, interval, tau-squared and I-squared were checked in the browser against R's metafor. R was given the same columns as the page, so that check covers the arithmetic only, not whether these were the right columns." : "; they have not been checked against R in this session.") + " This paragraph was written automatically from the settings used; check it against what you did before you reuse it.";
    return t;
  }
  function rv(a) { return "c(" + a.map(function (x) { return String(x); }).join(", ") + ")"; }
  function rq(s) { return JSON.stringify(String(s)); }
  function rScript(table, det, fx, an) {
    var m = det.mapping, rows = table.rows, L = [], col = function (role) { return rv(rows.map(function (r) { return num(r[m[role]]); })); };
    // metafor's convergence thresholds have variance units. A fixed threshold can stop
    // before convergence when the input variances are tiny, and can never be reached when they are huge.
    var mean = fx.studies.reduce(function (s, r) { return s + r.yi / fx.studies.length; }, 0);
    var varianceScale = fx.studies.reduce(function (s, r) { return Math.max(s, r.vi, Math.pow(r.yi - mean, 2)); }, 0);
    var convergence = 1e-10 * varianceScale;
    var use = fx.studies.map(function (s) { return s.row - 1; }), sub = function (role) { return rv(use.map(function (i) { return num(rows[i][m[role]]); })); };
    L.push("# Analyse my data: R script for the analysis shown on the page", "# R reference: metafor::rma (REML, Hartung-Knapp) . Run with Rscript --vanilla <this file>", "suppressPackageStartupMessages(library(metafor))");
    if (independenceText(fx.studies)) L.push("# " + countText(fx.studies) + ". " + independenceText(fx.studies));
    if (columnsUsed(table, det)) L.push("# Columns read from the table: " + columnsUsed(table, det) + ". Check these are the columns you meant; running this script does not check that.");
    var rn = reportNotes(table, det); L.push("# " + rn.text.replace(/\s*\n\s*/g, " "));
    L.push("lab <- c(" + fx.studies.map(function (s) { return rq(s.label); }).join(", ") + ")");
    var call;
    if (det.type === "binary") { L.push("ai <- " + sub("ev1") + "; n1i <- " + sub("n1") + "; ci <- " + sub("ev0") + "; n2i <- " + sub("n0")); call = 'rma(measure = "' + fx.measure + '", ai = ai, n1i = n1i, ci = ci, n2i = n2i, slab = lab, method = "' + an.method + '", control = list(threshold = 1e-8, maxiter = 1000), test = "' + (an.knha ? "knha" : "z") + '", add = 1/2, to = "only0", drop00 = FALSE)'; }
    else if (det.type === "continuous") { L.push("m1i <- " + sub("m1") + "; sd1i <- " + sub("sd1") + "; n1i <- " + sub("n1") + "; m2i <- " + sub("m0") + "; sd2i <- " + sub("sd0") + "; n2i <- " + sub("n0")); call = 'rma(measure = "' + fx.measure + '", m1i = m1i, sd1i = sd1i, n1i = n1i, m2i = m2i, sd2i = sd2i, n2i = n2i, slab = lab, method = "' + an.method + '", control = list(threshold = 1e-8, maxiter = 1000), test = "' + (an.knha ? "knha" : "z") + '")'; }
    else if (det.type === "correlation") { L.push("ri <- " + sub("r") + "; ni <- " + sub("n")); call = 'rma(measure = "ZCOR", ri = ri, ni = ni, slab = lab, method = "' + an.method + '", control = list(threshold = 1e-8, maxiter = 1000), test = "' + (an.knha ? "knha" : "z") + '")'; }
    else if (det.type === "proportion") { L.push("xi <- " + sub("events") + "; ni <- " + sub("total")); call = 'rma(measure = "PLO", xi = xi, ni = ni, slab = lab, method = "' + an.method + '", control = list(threshold = 1e-8, maxiter = 1000), test = "' + (an.knha ? "knha" : "z") + '", add = 1/2, to = "only0")'; }
    else { L.push("yi <- " + rv(fx.studies.map(function (s) { return s.yi; })) + "   # analysis scale" + (fx.scale === "log" ? " (log)" : ""), "vi <- " + rv(fx.studies.map(function (s) { return s.vi; }))); call = 'rma(yi = yi, vi = vi, slab = lab, method = "' + an.method + '", control = list(threshold = 1e-8, maxiter = 1000), test = "' + (an.knha ? "knha" : "z") + '")'; }
    call = call.replace("threshold = 1e-8, maxiter = 1000", "threshold = " + convergence + ", tol = " + convergence + ", maxiter = 10000");
    L.push("res <- " + call, "print(res)", "predict(res" + (fx.scale === "log" ? ", transf = exp" : fx.scale === "fisher" ? ", transf = transf.ztor" : fx.scale === "logit" ? ", transf = transf.ilogit" : "") + ")", "forest(res" + (fx.scale === "log" ? ", atransf = exp" : "") + ")");
    var moderators = global.AlmModerators || (typeof require !== "undefined" ? require("./analyse-moderators.js") : null);
    return L.join("\n") + "\n" + (moderators ? moderators.rScript(table, det, fx) : "");
  }
  // Script for the in-browser check: prints each quantity next to the page's, then MATCH n/n or MISMATCH.
  function rCheckScript(table, det, fx, an) {
    var base = rScript(table, det, fx, an).split("\n").filter(function (l) { return !/^(print\(res\)|predict\(|forest\()/.test(l); }).join("\n");
    var chk = ["effect_tol <- 1e-5 * max(res$se, sqrt(1 / sum(1 / (res$vi + res$tau2)))) + 32 * .Machine$double.eps * abs(as.numeric(res$b))",
      "variance_tol <- 1e-5 * max(res$tau2, 1 / sum(1 / (res$vi + res$tau2)))",
      "chk <- function(name, r, page, tol = effect_tol) { d <- abs(r - page); ok <- isTRUE(is.finite(d) && d <= tol); cat(sprintf('%-22s R = %-14s page = %-14s |diff| = %-9s %s\\n', name, formatC(r, digits=8, format='g'), formatC(page, digits=8, format='g'), formatC(d, digits=2, format='g'), if (ok) 'ok' else 'DIFFERS')); ok }",
      "oks <- c(chk('pooled (analysis scale)', as.numeric(res$b), " + an.mu + "), chk('SE', res$se, " + an.se + "), chk('CI lower', res$ci.lb, " + an.lo + "), chk('CI upper', res$ci.ub, " + an.hi + "), chk('tau2', res$tau2, " + an.tau2 + ", variance_tol), chk('I2 (%)', res$I2, " + an.I2 + ", 1e-3))",
      // Match the page's t(k-1) prediction interval, including for Wald confidence intervals.
      an.pi ? "pi_half <- qt(.975, res$k - 1) * sqrt(res$tau2 + res$se^2)\noks <- c(oks, chk('PI lower', as.numeric(res$b) - pi_half, " + an.pi.lo + "), chk('PI upper', as.numeric(res$b) + pi_half, " + an.pi.hi + "))" : "# No prediction interval for fewer than three studies.",
      "if (all(oks)) cat(sprintf('MATCH %d/%d\\n', sum(oks), length(oks))) else cat(sprintf('MISMATCH %d/%d agree\\n', sum(oks), length(oks)))"];
    return base + "\n" + chk.join("\n") + "\n";
  }
  // data for the downstream bus (ma-studies-v1): est/se on the analysis scale (log for ratios)
  // The measure tag lets the next page label the studies (forest-plot adopts it) instead of guessing; only the measures
  // the bus pages know are tagged. Correlation / proportion data never go on the bus.
  var BUS_MEASURES = { OR: 1, RR: 1, HR: 1, RD: 1, MD: 1, SMD: 1 };
  function busStudies(fx) {
    var tag = BUS_MEASURES.hasOwnProperty(fx.measure) ? fx.measure : null;
    return fx.studies.map(function (s) { var o = { label: s.label, est: s.yi, se: Math.sqrt(s.vi) }; if (tag) o.measure = tag; return o; });
  }

  // Presentation only: keep k, input rows and every estimator untouched. Match DUP_LABEL's case-insensitive labels.
  function studyCounts(studies) {
    var seen = Object.create(null);
    studies.forEach(function (s) { seen[String(s.label).toLowerCase()] = true; });
    return { effects: studies.length, studies: Object.keys(seen).length };
  }
  function countText(studies) {
    var c = studyCounts(studies);
    return (c.effects > c.studies ? c.effects + " effects from " : "") + c.studies + (c.studies === 1 ? " study" : " studies");
  }
  function independenceText(studies) {
    var c = studyCounts(studies);
    return c.effects > c.studies ? "This pooled figure treats the " + c.effects + " rows as independent; it does not account for effects from the same study being related." : "";
  }

  function shortName(fx) { return { ZCOR: "correlation", PLO: "proportion", SMD: "SMD (Hedges' g)" }[fx.measure] || fx.measure || "effect"; }
  var api = { reportNotes: reportNotes, columnsUsed: columnsUsed, studyCounts: studyCounts, countText: countText, independenceText: independenceText, shortName: shortName, parseTable: parseTable, readingOf: readingOf, withReading: withReading, kindOf: kindOf, KINDS: KINDS, WORD: WORD, detect: detect, validate: validate, toEffects: toEffects, analyse: analyse, uninformative: uninformative, recommend: recommend, interpret: interpret, rangeNote: rangeNote,
    figures: figures, piText: piText, _fmt: f, methodsText: methodsText, rScript: rScript, rCheckScript: rCheckScript, busStudies: busStudies, _escalcBinary: escalcBinary, PAGES: PAGES };
  api.rowChoice=rowChoice;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmAnalyse = api;
})(typeof window !== "undefined" ? window : globalThis);
