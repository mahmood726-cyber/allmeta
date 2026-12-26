/* nma/netposet-panel.js
 * Partial order of treatments over several outcomes (Ruecker and Schwarzer, Res Synth Methods 2017), the page's
 * version of netmeta::netposet(), hasse() and plot.netposet() for a ranking matrix: treatments in rows, one column of
 * P-scores or SUCRA values (0 to 1, larger = better) per outcome.
 *
 *   A is "at least as good as" B when its value is at least B's on every outcome. The Hasse diagram keeps only the
 *   direct steps of that order (A above B with no treatment between them).
 *
 * Same numbers as R: M (the full relation), the counts O (how many a treatment is at least as good as / is beaten by),
 * and, when no two treatments have the same values on every outcome, R's reduced matrix M0. The scores of
 * prcomp(P, scale = TRUE), which R plots for more than two outcomes, are computed by a one-sided Jacobi SVD.
 *
 * Where this differs from R on purpose:
 *   - Two treatments with the same values on every outcome are each "at least as good as" the other. R's reduction
 *     M - sign(M %*% M) then writes -1 on the diagonal and removes every step between the tied treatments and the others, so
 *     they (and often what lies below them) are cut off from the diagram. Here tied treatments form one node and the
 *     steps are kept. r0() returns what R returns.
 *   - A treatment with a missing value cannot be compared with any other (as in R); this is said in a note.
 *
 * Has its own data box; nothing else on the page reads or changes it. Works under Node (module.exports) for tests.
 */
(function (global) {
  "use strict";
  var api = {};
  function refuse(m) { var e = new Error(m); e.refusal = true; throw e; }
  function finite(x) { return typeof x === "number" && isFinite(x); }
  function zeros(n, m) { var a = [], i, j; for (i = 0; i < n; i++) { a.push([]); for (j = 0; j < m; j++) a[i].push(0); } return a; }

  // ---- the order ----
  // P: n x o array, NaN (or null) for a missing value.
  api.poset = function (P, opts) {
    opts = opts || {};
    if (!Array.isArray(P) || !P.length || !Array.isArray(P[0])) refuse("The ranking matrix is empty.");
    var n = P.length, o = P[0].length, i, j, k;
    P = P.map(function (r, a) { if (r.length !== o) refuse("Row " + (a + 1) + " has " + r.length + " values, the first row has " + o + "."); return r.map(function (v) { return v === null || v === undefined ? NaN : Number(v); }); });
    if (o < 2) refuse("At least two outcomes are needed: with one outcome the treatments are simply ranked.");
    if (n < 2) refuse("At least two treatments are needed.");
    for (i = 0; i < n; i++) for (k = 0; k < o; k++) { var v = P[i][k]; if (v !== v) continue; if (!finite(v) || v < 0 || v > 1) refuse("All values must be between 0 and 1 (P-scores or SUCRA values); row " + (i + 1) + ", column " + (k + 1) + " is " + v + "."); }
    var treatments = opts.treatments ? opts.treatments.map(String) : P.map(function (_, a) { return a < 26 ? "abcdefghijklmnopqrstuvwxyz"[a] : "t" + (a + 1); });
    var outcomes = opts.outcomes ? opts.outcomes.map(String) : P[0].map(function (_, a) { return a < 26 ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[a] : "O" + (a + 1); });
    if (treatments.length !== n) refuse("Number of treatment names differs from the number of rows.");
    if (outcomes.length !== o) refuse("Number of outcome names differs from the number of columns.");
    if (new Set(treatments).size !== n) refuse("Two treatments have the same name.");
    if (new Set(outcomes).size !== o) refuse("Two outcomes have the same name.");
    var M = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (i !== j) { var c = 0; for (k = 0; k < o; k++) if (P[i][k] === P[i][k] && P[j][k] === P[j][k] && P[i][k] >= P[j][k]) c++; if (c === o) M[i][j] = 1; }
    var inferior = M.map(function (r) { return r.reduce(function (a, b) { return a + b; }, 0); }), superior = [];
    for (j = 0; j < n; j++) { var s = 0; for (i = 0; i < n; i++) s += M[i][j]; superior.push(s); }
    // classes of treatments with the same values on every outcome
    var cls = [], classes = [];
    for (i = 0; i < n; i++) cls.push(-1);
    for (i = 0; i < n; i++) if (cls[i] < 0) { cls[i] = classes.length; var g = [i]; for (j = i + 1; j < n; j++) if (M[i][j] && M[j][i]) { cls[j] = cls[i]; g.push(j); } classes.push(g); }
    var m = classes.length, above = zeros(m, m), a, b, d;                       // above[a][b]: class a strictly above class b
    for (a = 0; a < m; a++) for (b = 0; b < m; b++) if (a !== b && M[classes[a][0]][classes[b][0]]) above[a][b] = 1;
    var coverC = zeros(m, m);
    for (a = 0; a < m; a++) for (b = 0; b < m; b++) if (above[a][b]) { var between = false; for (d = 0; d < m && !between; d++) if (above[a][d] && above[d][b]) between = true; if (!between) coverC[a][b] = 1; }
    var cover = zeros(n, n);
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) if (coverC[cls[i]][cls[j]]) cover[i][j] = 1;
    // level of a class: longest chain of classes above it (0 = nothing above)
    var level = [], seen = [];
    function lev(x) { if (seen[x]) return level[x]; var L = 0; for (var y = 0; y < m; y++) if (above[y][x]) L = Math.max(L, lev(y) + 1); seen[x] = true; level[x] = L; return L; }
    for (a = 0; a < m; a++) lev(a);
    var missing = []; for (i = 0; i < n; i++) if (P[i].some(function (x) { return x !== x; })) missing.push(i);
    var comparable = 0; for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) if (M[i][j] || M[j][i]) comparable++;
    var ties = classes.filter(function (g2) { return g2.length > 1; });
    var top = []; for (i = 0; i < n; i++) if (level[cls[i]] === 0 && missing.indexOf(i) < 0) top.push(i);
    var notes = [];
    if (ties.length) notes.push("Treatments with the same values on every outcome are drawn as one node: " + ties.map(function (g2) { return g2.map(function (x) { return treatments[x]; }).join(" = "); }).join("; ") + ". netmeta's reduced matrix M0 then has -1 on the diagonal and loses every step between these treatments and the others; the steps are kept here.");
    if (missing.length) notes.push((missing.length === 1 ? "A treatment" : "Treatments") + " with a missing value cannot be compared with any other (as in netmeta): " + missing.map(function (x) { return treatments[x]; }).join(", ") + ".");
    if (comparable === 0) {
      if (!missing.length) notes.push("No two treatments can be ordered: each is better on one outcome and worse on another.");
      else if (n - missing.length < 2) notes.push("No two treatments can be ordered: fewer than two treatments have a value on every outcome, and a treatment with a missing value is not compared with any other.");
      else notes.push("No two treatments can be ordered: treatments with a missing value are not compared with any other, and each pair of the others is better on one outcome and worse on another.");
    }
    if (comparable === n * (n - 1) / 2 && !ties.length) notes.push("Every outcome ranks the treatments in the same order: the partial order is a single chain.");
    return { n: n, o: o, P: P, treatments: treatments, outcomes: outcomes, M: M, inferior: inferior, superior: superior, cover: cover, cls: cls, classes: classes, coverClass: coverC, aboveClass: above,
      level: cls.map(function (x) { return level[x]; }), levelClass: level, ties: ties, missing: missing, comparable: comparable, pairs: n * (n - 1) / 2, top: top, notes: notes };
  };

  // What netmeta returns as M0: M - sign(M %*% M).
  api.r0 = function (M) {
    var n = M.length, R = zeros(n, n), i, j, k;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) { var s = 0; for (k = 0; k < n; k++) s += M[i][k] * M[k][j]; R[i][j] = M[i][j] - (s > 0 ? 1 : 0); }
    return R;
  };

  // ---- principal components as prcomp(P, scale = TRUE): one-sided Jacobi SVD of the centred and scaled matrix ----
  api.prcomp = function (P) {
    var n = P.length, o = P[0].length, i, j, k;
    for (i = 0; i < n; i++) for (k = 0; k < o; k++) if (!finite(P[i][k])) refuse("Principal components need a value for every treatment and outcome.");
    var center = [], scale = [], A = zeros(n, o);
    // Centre differences from an observed value, retaining the small residuals rather than
    // subtracting a rounded full mean. Scaling nearly tied values otherwise magnifies roundoff.
    for (k = 0; k < o; k++) {
      var origin = P[0][k], s = 0;
      for (i = 0; i < n; i++) { A[i][k] = P[i][k] - origin; s += A[i][k]; }
      var mu = s / n, ss = 0;
      for (i = 0; i < n; i++) { A[i][k] -= mu; ss += A[i][k] * A[i][k]; }
      center.push(origin + mu); scale.push(Math.sqrt(ss / (n - 1)));
    }
    // Check the original values too: summing a constant decimal column can round its mean away from that value.
    for (k = 0; k < o; k++) if (P.every(function (r) { return r[k] === P[0][k]; }) || !(scale[k] > 0)) refuse("Outcome " + (k + 1) + " has the same value for every treatment, so it cannot be scaled to unit variance (prcomp stops here as well).");
    for (i = 0; i < n; i++) for (k = 0; k < o; k++) A[i][k] /= scale[k];
    var V = zeros(o, o);
    for (k = 0; k < o; k++) V[k][k] = 1;
    for (var sweep = 0; sweep < 60; sweep++) {
      var off = 0;
      for (var p = 0; p < o - 1; p++) for (var q = p + 1; q < o; q++) {
        var al = 0, be = 0, ga = 0;
        for (i = 0; i < n; i++) { al += A[i][p] * A[i][p]; be += A[i][q] * A[i][q]; ga += A[i][p] * A[i][q]; }
        if (ga === 0 || Math.abs(ga) <= 1e-17 * Math.sqrt(al * be)) continue;
        off = Math.max(off, Math.abs(ga) / Math.sqrt(al * be));
        var zeta = (be - al) / (2 * ga), t = (zeta >= 0 ? 1 : -1) / (Math.abs(zeta) + Math.sqrt(1 + zeta * zeta)), c = 1 / Math.sqrt(1 + t * t), sn = c * t;
        for (i = 0; i < n; i++) { var x = A[i][p], y = A[i][q]; A[i][p] = c * x - sn * y; A[i][q] = sn * x + c * y; }
        for (i = 0; i < o; i++) { var vx = V[i][p], vy = V[i][q]; V[i][p] = c * vx - sn * vy; V[i][q] = sn * vx + c * vy; }
      }
      if (off < 1e-16) break;
    }
    var norms = []; for (k = 0; k < o; k++) { var nn = 0; for (i = 0; i < n; i++) nn += A[i][k] * A[i][k]; norms.push(Math.sqrt(nn)); }
    var order = norms.map(function (_, a) { return a; }).sort(function (a, b) { return norms[b] - norms[a]; }).slice(0, Math.min(n, o));
    // sign: the loadings of a component sum to a nonnegative value; scores do not rank treatment benefit; R's sign is arbitrary
    var sign = order.map(function (a) { var s2 = 0; for (i = 0; i < o; i++) s2 += V[i][a]; return s2 < 0 ? -1 : 1; });
    return { center: center, scale: scale, sdev: order.map(function (a) { return norms[a] / Math.sqrt(n - 1); }),
      rotation: V.map(function (r) { return order.map(function (a, b) { return sign[b] * r[a]; }); }), x: A.map(function (r) { return order.map(function (a, b) { return sign[b] * r[a]; }); }) };
  };

  // ---- layout of the Hasse diagram: classes by level, ordered within a level by the mean position of the classes above ----
  api.layout = function (r) {
    var m = r.classes.length, nlev = Math.max.apply(null, r.levelClass) + 1, rows = [], a, L, pos = [];
    for (L = 0; L < nlev; L++) rows.push([]);
    for (a = 0; a < m; a++) rows[r.levelClass[a]].push(a);
    for (L = 0; L < nlev; L++) {
      if (L > 0) { var key = {}; rows[L].forEach(function (x, idx) { var s = 0, c = 0; for (var y = 0; y < m; y++) if (r.coverClass[y][x]) { s += pos[y]; c++; } key[x] = c ? s / c : 0.5 + idx * 1e-6; }); rows[L].sort(function (x, y) { return key[x] - key[y] || x - y; }); }
      rows[L].forEach(function (x, idx) { pos[x] = (idx + 0.5) / rows[L].length; });
    }
    return { levels: nlev, rows: rows, pos: pos };
  };

  // ---- R code and CSV ----
  function rnum(v) { return v !== v ? "NA" : String(v); }
  function rstr(s) { return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }
  api.rCode = function (r) {
    var L = ["library(netmeta)", "P <- matrix(c("];
    r.P.forEach(function (row, i) { L.push("  " + row.map(rnum).join(", ") + (i < r.n - 1 ? "," : "")); });
    L.push("  ), nrow = " + r.n + ", byrow = TRUE,", "  dimnames = list(c(" + r.treatments.map(rstr).join(", ") + "),", "                  c(" + r.outcomes.map(rstr).join(", ") + ")))",
      "po <- netposet(P)", "po$M.common    # 1 = row treatment at least as good as column treatment on every outcome", "po$O.common", "po            # reduced matrix M0", "plot(po)      # first two outcomes; plot(po, sel.x = 1, sel.y = 3) for others");
    // R's prcomp stops where the page gives no components: a missing value, or an outcome that does not vary.
    var pc = r.o > 2; try { if (pc) api.prcomp(r.P); } catch (e) { if (!e.refusal) throw e; pc = false; }
    if (pc) L.push('plot(po, "biplot")   # principal components: prcomp(P, scale = TRUE)$x, PC2 across, PC1 up');
    L.push("hasse(po)     # needs the Bioconductor package Rgraphviz");
    if (r.ties.length) L.push("# Note: " + r.ties.map(function (g) { return g.map(function (x) { return r.treatments[x]; }).join(" and "); }).join("; ") + " have the same values on every outcome. po$M0.common then has -1 on its", "# diagonal and no steps between them and the other treatments; the page keeps those steps.");
    return L.join("\n");
  };
  // A cell that starts with = + - @ tab or CR can be run as a formula by a spreadsheet: prefix an apostrophe and quote it (plain numbers such as -1 are left alone).
  function q(s) { s = String(s); var f = /^[=+\-@\t\r]/.test(s) && !NUM.test(s); if (f) s = "'" + s; return f || /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function nameList(r, list) { return list.map(function (x) { return r.treatments[x]; }).join(", "); }
  api.summaryText = function (r) {
    return r.n + " treatments, " + r.o + " outcomes. " + r.comparable + " of " + r.pairs + " pairs of treatments can be ordered. Not beaten on every outcome by any other" + (r.missing.length ? " (treatments with a missing value are not compared)" : "") + ": " + nameList(r, r.top) + "." + (r.missing.length ? " Not comparable (missing value): " + nameList(r, r.missing) + "." : "");
  };
  api.csv = function (r) {
    var L = ["table,treatment,item,value"], i, j;
    for (i = 0; i < r.n; i++) {
      r.outcomes.forEach(function (oc, k) { L.push(["ranking", q(r.treatments[i]), q(oc), rnum(r.P[i][k])].join(",")); });
      L.push(["order", q(r.treatments[i]), "level (0 = nothing above)", r.level[i]].join(","));
      L.push(["order", q(r.treatments[i]), "at least as good as (number of treatments)", r.inferior[i]].join(","));
      L.push(["order", q(r.treatments[i]), "at least as good as it (number of treatments)", r.superior[i]].join(","));
    }
    for (i = 0; i < r.n; i++) for (j = 0; j < r.n; j++) if (r.M[i][j]) L.push(["at least as good on every outcome", q(r.treatments[i]), q(r.treatments[j]), r.cover[i][j] ? "direct step" : (r.cls[i] === r.cls[j] ? "same values" : "through another treatment")].join(","));
    return L.join("\n") + "\n";
  };

  // ---- reading the data box ----
  var NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  var MISSING = /^(NA|na|NaN|\.|)$/;
  api.parse = function (text) {
    var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); });
    if (lines.length < 3) refuse("enter a heading line with the outcome names and at least two treatments, one per line.");
    var sep = lines[0].indexOf("\t") >= 0 ? "\t" : lines[0].indexOf(";") >= 0 ? ";" : lines[0].indexOf(",") >= 0 ? "," : null;
    var split = function (l) { return (sep ? l.split(sep) : l.trim().split(/\s+/)).map(function (t) { return t.trim(); }); };
    if (sep !== "," ) lines.forEach(function (l, i) { if (i > 0 && split(l).slice(1).some(function (v) { return /\d,\d/.test(v); })) refuse('line ' + (i + 1) + ' ("' + l + '") has a comma between digits. Write decimal points.'); });
    var head = split(lines[0]);
    if (head.length < 3) refuse("the heading line must name the treatment column and at least two outcomes (for example: treatment OS PFS).");
    if (head.slice(1).every(function (t) { return NUM.test(t) || MISSING.test(t); })) refuse("the first line must name the outcomes; it holds numbers or missing values.");
    var outcomes = head.slice(1), treatments = [], P = [];
    if (outcomes.some(function (t) { return !t; })) refuse("an outcome in the heading line has no name.");
    lines.slice(1).forEach(function (l, i) {
      var t = split(l), where = "line " + (i + 2);
      if (sep === "," && t.length !== head.length && /\d,\d/.test(l)) refuse(where + ' ("' + l + '") does not fit the heading. If commas are decimal marks, write decimal points and separate the columns with spaces or tabs.');
      if (t.length !== head.length) refuse(where + " has " + t.length + " entries, the heading line has " + head.length + ".");
      if (!t[0]) refuse(where + ": the treatment has no name.");
      treatments.push(t[0]);
      P.push(t.slice(1).map(function (tok, k) {
        if (MISSING.test(tok)) return NaN;
        if (!NUM.test(tok)) refuse(where + ', outcome "' + outcomes[k] + '": "' + tok + '" is not a plain number (write NA for a missing value).');
        return Number(tok);
      }));
    });
    var flat = [].concat.apply([], P).filter(function (v) { return v === v; });
    if (flat.length && flat.some(function (v) { return v > 1; }) && flat.every(function (v) { return v >= 0 && v <= 100; })) refuse("values above 1 found. P-scores and SUCRA values lie between 0 and 1: if these are percentages, divide them by 100.");
    return { P: P, treatments: treatments, outcomes: outcomes };
  };

  api.EXAMPLE = "treatment OS PFS LC DC\nRT 0.15 0.04 0.09 0.16\nIC-RT 0.33 0.46 0.27 0.76\nIC-CRT 0.63 0.79 0.47 0.95\nCRT 0.70 0.52 0.37 0.48\nCRT-AC 0.96 0.94 0.82 0.72\nRT-AC 0.28 0.36 0.58 0.32\nIC-RT-AC 0.45 0.39 0.90 0.10";

  // ---- the panel ----
  function mount() {
    var doc = global.document, host = doc.getElementById("alm-netposet");
    if (!host || host.getAttribute("data-mounted")) return;
    host.setAttribute("data-mounted", "1");
    host.innerHTML =
      '<h2 id="np-title">Several outcomes: partial order of the treatments</h2>' +
      '<p class="note" id="np-note">When outcomes rank the treatments differently, there is no single ranking. This panel shows which treatments are at least as good as which on <em>every</em> outcome (Hasse diagram; Rücker and Schwarzer 2017), as <code>netposet()</code> of the R package netmeta. It takes the P-scores or SUCRA values of each outcome (0 to 1, larger = better); run the analysis above once per outcome to get them. It has its own data and changes nothing else on the page.</p>' +
      '<label for="np-data">Ranking values: one treatment per line, one column per outcome</label>' +
      '<textarea id="np-data" rows="9" spellcheck="false" aria-describedby="np-data-hint" style="width:100%;max-width:100%;box-sizing:border-box;font-family:monospace"></textarea>' +
      '<p class="note" id="np-data-hint">First line: a name for the treatment column, then the outcome names. Columns separated by spaces, tabs, commas or semicolons; decimal points; NA for a missing value. Names without spaces unless tabs, commas or semicolons separate the columns. The example is the matrix of the netposet help page (Ribassin-Majed et al. 2017).</p>' +
      '<div class="actions" style="flex-wrap:wrap;gap:0.6rem;align-items:flex-end">' +
      '<button type="button" id="np-load" class="secondary">Load ranking example</button>' +
      '<button type="button" id="np-run" class="secondary">Order the treatments</button>' +
      '<button type="button" id="np-csv" class="secondary" disabled>Download partial order (CSV)</button></div>' +
      '<p id="np-status" role="status" aria-live="polite" class="note">Not calculated.</p>' +
      '<div id="np-out" hidden>' +
      '<p class="note" id="np-summary"></p><p class="note" id="np-notes" hidden></p>' +
      '<figure style="margin:0.6rem 0"><svg id="np-hasse" role="img" aria-labelledby="np-hasse-cap" viewBox="0 0 520 300" style="width:100%;height:auto;max-width:640px"></svg><figcaption id="np-hasse-cap" class="note"></figcaption></figure>' +
      '<div class="actions" style="flex-wrap:wrap;gap:0.6rem;align-items:flex-end"><label for="np-x">Across <select id="np-x"></select></label><label for="np-y">Up <select id="np-y"></select></label></div>' +
      '<figure style="margin:0.6rem 0"><svg id="np-scatter" role="img" aria-labelledby="np-scatter-cap" viewBox="0 0 520 420" style="width:100%;height:auto;max-width:640px"></svg><figcaption id="np-scatter-cap" class="note"></figcaption></figure>' +
      '<div class="table-wrap" style="overflow-x:auto;contain:inline-size"><table id="np-table"><caption>Each treatment in the partial order</caption><thead><tr><th scope="col">Treatment</th><th scope="col">Level (0 = none above)</th><th scope="col">At least as good as</th><th scope="col">Beaten or equalled by</th><th scope="col">Directly above</th><th scope="col">Same values as</th></tr></thead><tbody id="np-body"></tbody></table></div>' +
      '<div class="table-wrap" style="overflow-x:auto;contain:inline-size"><table id="np-matrix"><caption>1 = the treatment in the row is at least as good as the one in the column on every outcome (netmeta: M); bold = direct step</caption><thead id="np-mhead"></thead><tbody id="np-mbody"></tbody></table></div>' +
      '<details><summary>Equivalent R code (netmeta)</summary><pre id="np-rcode" style="white-space:pre-wrap;overflow-x:auto;font-size:.8rem"></pre></details>' +
      '</div>';
    var $ = function (id) { return doc.getElementById(id); }, data = $("np-data"), status = $("np-status"), out = $("np-out"), csvB = $("np-csv"), selX = $("np-x"), selY = $("np-y");
    var NS = "http://www.w3.org/2000/svg", last = null, key = null;
    function sv(tag, attrs, text) { var e = doc.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; return e; }
    function td(tag, text, attrs) { var e = doc.createElement(tag); e.textContent = text; for (var k in (attrs || {})) e.setAttribute(k, attrs[k]); return e; }
    function clear(msg) { last = null; key = null; out.hidden = true; csvB.disabled = true; status.textContent = msg; }
    function names(r, list) { return list.map(function (x) { return r.treatments[x]; }).join(", "); }

    function drawHasse(r) {
      var svg = $("np-hasse"), lay = api.layout(r), W = 520, rowH = 64, H = Math.max(110, lay.levels * rowH + 30), m = r.classes.length, a, b;
      svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.replaceChildren(sv("title", {}, "Hasse diagram of the partial order"));
      var label = r.classes.map(function (g) { return g.map(function (x) { return r.treatments[x]; }).join(" = "); });
      var maxPerRow = Math.max.apply(null, lay.rows.map(function (x) { return x.length; })), fs = Math.max(8, Math.min(12, Math.floor((W / maxPerRow - 14) / (Math.max.apply(null, label.map(function (s) { return s.length; })) * 0.6))));
      var cx = function (x) { return 10 + lay.pos[x] * (W - 20); }, cy = function (x) { return 26 + r.levelClass[x] * rowH; };
      for (a = 0; a < m; a++) for (b = 0; b < m; b++) if (r.coverClass[a][b]) svg.append(sv("line", { x1: cx(a).toFixed(1), y1: (cy(a) + 11).toFixed(1), x2: cx(b).toFixed(1), y2: (cy(b) - 11).toFixed(1), stroke: "currentColor", "stroke-width": "1.2", "data-from": label[a], "data-to": label[b] }));
      for (a = 0; a < m; a++) {
        var w = Math.max(26, label[a].length * fs * 0.62 + 12), g = sv("g", { "data-node": label[a], "data-level": String(r.levelClass[a]) });
        var missing = r.missing.indexOf(r.classes[a][0]) >= 0;
        g.append(sv("rect", { x: (cx(a) - w / 2).toFixed(1), y: (cy(a) - 11).toFixed(1), width: w.toFixed(1), height: "22", rx: "7", fill: "var(--panel, #fff)", stroke: "currentColor", "stroke-width": r.top.indexOf(r.classes[a][0]) >= 0 ? "2" : "1", "stroke-dasharray": missing ? "4 3" : "none" }));
        if (missing) g.append(sv("title", {}, "Missing value: not comparable with any other treatment"));
        g.append(sv("text", { x: cx(a).toFixed(1), y: (cy(a) + fs * 0.35).toFixed(1), "text-anchor": "middle", "font-size": String(fs), fill: "currentColor" }, label[a]));
        svg.append(g);
      }
      $("np-hasse-cap").textContent = "Hasse diagram: a line joins a treatment to one directly below it, which it equals or beats on every outcome. Complete treatments in the top row have a thick frame and are not beaten on every outcome by any other. Treatments with a missing value have a thin dashed frame and are not comparable.";
    }
    function drawScatter(r) {
      var svg = $("np-scatter"), W = 520, H = 420, Mg = { l: 54, r: 16, t: 14, b: 46 }, pcs = selX.value === "pc", xs, ys, xl, yl, xlab, ylab, i, j;
      svg.replaceChildren(sv("title", {}, "Scatter plot of the treatments"));
      if (pcs) { xs = r.pc.x.map(function (v) { return v[1]; }); ys = r.pc.x.map(function (v) { return v[0]; }); xlab = "Principal Component 2"; ylab = "Principal Component 1";
        // Do not autoscale roundoff in a numerically zero component to the full plot width.
        // Use matrix size and the leading singular value for the display tolerance; keep raw scores intact.
        var tol = Number.EPSILON * Math.max(r.n, r.o) * r.pc.sdev[0] * Math.sqrt(r.n - 1);
        var pad = function (v) { var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v); if (hi - lo <= tol) return [-1, 1]; var d = (hi - lo) * 0.06; return [lo - d, hi + d]; }; xl = pad(xs); yl = pad(ys); }
      else { var kx = Number(selX.value), ky = Number(selY.value); xs = r.P.map(function (v) { return v[kx]; }); ys = r.P.map(function (v) { return v[ky]; }); xl = [0, 1]; yl = [0, 1]; xlab = r.outcomes[kx]; ylab = r.outcomes[ky]; }
      var sx = function (x) { return Mg.l + (x - xl[0]) / (xl[1] - xl[0]) * (W - Mg.l - Mg.r); }, sy = function (y) { return H - Mg.b - (y - yl[0]) / (yl[1] - yl[0]) * (H - Mg.t - Mg.b); };
      svg.append(sv("rect", { x: Mg.l, y: Mg.t, width: W - Mg.l - Mg.r, height: H - Mg.t - Mg.b, fill: "none", stroke: "currentColor" }));
      if (!pcs) [0, 0.2, 0.4, 0.6, 0.8, 1].forEach(function (t) {
        svg.append(sv("line", { x1: sx(t), x2: sx(t), y1: H - Mg.b, y2: H - Mg.b + 5, stroke: "currentColor" })); svg.append(sv("text", { x: sx(t), y: H - Mg.b + 17, "text-anchor": "middle", "font-size": "10", fill: "currentColor" }, String(t)));
        svg.append(sv("line", { x1: Mg.l - 5, x2: Mg.l, y1: sy(t), y2: sy(t), stroke: "currentColor" })); svg.append(sv("text", { x: Mg.l - 8, y: sy(t) + 3.5, "text-anchor": "end", "font-size": "10", fill: "currentColor" }, String(t))); });
      svg.append(sv("text", { x: (Mg.l + W - Mg.r) / 2, y: H - 8, "text-anchor": "middle", "font-size": "12", fill: "currentColor" }, xlab));
      svg.append(sv("text", { x: 14, y: (Mg.t + H - Mg.b) / 2, "text-anchor": "middle", "font-size": "12", fill: "currentColor", transform: "rotate(-90 14 " + (Mg.t + H - Mg.b) / 2 + ")" }, ylab));
      var ok = function (i2) { return finite(xs[i2]) && finite(ys[i2]); };
      for (i = 0; i < r.n; i++) for (j = 0; j < r.n; j++) if (r.cover[i][j] && ok(i) && ok(j)) svg.append(sv("line", { x1: sx(xs[i]).toFixed(1), y1: sy(ys[i]).toFixed(1), x2: sx(xs[j]).toFixed(1), y2: sy(ys[j]).toFixed(1), stroke: "currentColor", "stroke-opacity": "0.55", "data-from": r.treatments[i], "data-to": r.treatments[j] }));
      var shown = 0;
      for (i = 0; i < r.n; i++) if (ok(i)) { shown++;
        svg.append(sv("circle", { cx: sx(xs[i]).toFixed(2), cy: sy(ys[i]).toFixed(2), r: "4", fill: "var(--accent, #2a6f97)", stroke: "currentColor", "stroke-width": "0.6", "data-treatment": r.treatments[i], "data-x": String(xs[i]), "data-y": String(ys[i]) }));
        var right = sx(xs[i]) > W - 90; svg.append(sv("text", { x: (sx(xs[i]) + (right ? -7 : 7)).toFixed(1), y: (sy(ys[i]) - 6).toFixed(1), "text-anchor": right ? "end" : "start", "font-size": "10", fill: "currentColor" }, r.treatments[i])); }
      $("np-scatter-cap").textContent = (pcs ? "Principal components of the scaled ranking values (as R's biplot: component 2 across, component 1 up; the sign of a component is arbitrary, here chosen so its loadings sum to a nonnegative value; scores do not rank treatment benefit)" : "Ranking values of two outcomes") + ". Lines are the direct steps of the partial order over all " + r.o + " outcomes." + (shown < r.n ? " " + (r.n - shown) + " treatment(s) without a value here are not shown." : "");
    }
    function fillSelects(r) {
      selX.replaceChildren(); selY.replaceChildren();
      r.outcomes.forEach(function (oc, k) { selX.append(new global.Option(oc, String(k))); selY.append(new global.Option(oc, String(k))); });
      if (r.pc) selX.append(new global.Option("Principal components (all outcomes)", "pc"));
      selX.value = "0"; selY.value = "1"; selY.disabled = false;
    }
    function calculate() {
      var d, r;
      key = data.value;
      try { d = api.parse(data.value); r = api.poset(d.P, { treatments: d.treatments, outcomes: d.outcomes }); }
      catch (e) { clear("Not calculated: " + (e.refusal ? e.message : "unexpected error (" + e.message + ").")); return null; }
      r.pc = null; r.pcWhy = null;
      if (r.o > 2) { try { r.pc = api.prcomp(r.P); } catch (e2) { if (!e2.refusal) throw e2; r.pcWhy = e2.message; } }
      last = r;
      $("np-summary").textContent = api.summaryText(r);
      var nt = r.notes.slice(); if (r.pcWhy) nt.push("No principal components: " + r.pcWhy);
      $("np-notes").textContent = nt.join(" "); $("np-notes").hidden = !nt.length;
      fillSelects(r); drawHasse(r); drawScatter(r);
      var body = $("np-body"); body.replaceChildren();
      r.treatments.forEach(function (t, i) {
        var tr = doc.createElement("tr"); tr.setAttribute("data-treatment", t);
        var below = []; for (var j = 0; j < r.n; j++) if (r.cover[i][j]) below.push(j);
        tr.append(td("th", t, { scope: "row", style: "text-transform:none" }), td("td", String(r.level[i]), { "data-key": "level", "data-value": String(r.level[i]) }), td("td", String(r.inferior[i]), { "data-key": "inferior", "data-value": String(r.inferior[i]) }),
          td("td", String(r.superior[i]), { "data-key": "superior", "data-value": String(r.superior[i]) }), td("td", below.length ? names(r, below) : "none", { "data-key": "covers" }),
          td("td", r.classes[r.cls[i]].length > 1 ? names(r, r.classes[r.cls[i]].filter(function (x) { return x !== i; })) : "none", { "data-key": "ties" }));
        body.append(tr);
      });
      var mh = $("np-mhead"), mb = $("np-mbody"), hr = doc.createElement("tr"); mh.replaceChildren(); mb.replaceChildren(); hr.append(td("td", ""));
      r.treatments.forEach(function (t) { hr.append(td("th", t, { scope: "col", style: "text-transform:none" })); }); mh.append(hr);
      r.treatments.forEach(function (t, i) { var tr = doc.createElement("tr"); tr.append(td("th", t, { scope: "row", style: "text-transform:none" }));
        r.treatments.forEach(function (_, j) { var c = td("td", i === j ? "·" : String(r.M[i][j]), { "data-i": String(i), "data-j": String(j), "data-m": String(r.M[i][j]), "data-cover": String(r.cover[i][j]) }); if (r.cover[i][j]) c.style.fontWeight = "700"; tr.append(c); }); mb.append(tr); });
      $("np-rcode").textContent = api.rCode(r);
      out.hidden = false; csvB.disabled = false; status.textContent = "Calculated for " + r.n + " treatments and " + r.o + " outcomes.";
      return r;
    }
    data.value = api.EXAMPLE;
    $("np-load").addEventListener("click", function () { data.value = api.EXAMPLE; clear("Example loaded. Not calculated."); });
    $("np-run").addEventListener("click", calculate);
    data.addEventListener("input", function () { if (key !== null && key !== data.value) clear("Not calculated for the current input."); });
    selX.addEventListener("change", function () { if (!last) return; selY.disabled = selX.value === "pc"; drawScatter(last); });
    selY.addEventListener("change", function () { if (last) drawScatter(last); });
    csvB.addEventListener("click", function () {
      if (!last || key !== data.value) { clear("Not calculated for the current input."); return; }
      var url = global.URL.createObjectURL(new global.Blob([api.csv(last)], { type: "text/csv" })), a = doc.createElement("a"); a.href = url; a.download = "partial-order.csv"; doc.body.appendChild(a); a.click(); a.remove(); global.setTimeout(function () { global.URL.revokeObjectURL(url); }, 0);
    });
    api.panel = { calculate: calculate, last: function () { return last; } };
  }

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmNetposet = api;
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
    else mount();
  }
})(typeof window !== "undefined" ? window : globalThis);
