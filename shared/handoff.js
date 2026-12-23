/* AlmHandoff: turn a table checked on "Analyse my data" into the paste format of the page it recommends, and hand it over
 * through localStorage (one slot, 10 minutes, consumed by the target page). Pure converters + a thin storage layer.
 * convert(page, table, det) -> { ok:true, text, rows, note } | { ok:false, why }. Nothing is sent anywhere. */
(function (global) {
  "use strict";
  var KEY = "alm.handoff.v1", TTL = 10 * 60 * 1000;
  function num(x) { if (x === undefined || x === null) return NaN; var s = String(x).trim().replace(/%$/, ""); if (s === "" || /^(na|n\/a|nan|\.|-)$/i.test(s)) return NaN; return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN; }
  function clean(s) { return String(s).replace(/[,\t\r\n;]+/g, " ").trim(); }
  function g(r, m, role) { return m[role] === undefined ? undefined : r[m[role]]; }
  function label(r, m, i) { var v = g(r, m, "label"); return v !== undefined && String(v).trim() ? clean(v) : "Study " + (i + 1); }
  function fail(why) { return { ok: false, why: why }; }
  function ok(lines, note) { return { ok: true, text: lines.join("\n"), rows: lines.length, note: note || "" }; }

  function binaryRows(table, m) {
    var out = [], bad = 0;
    table.rows.forEach(function (r, i) {
      var a = num(g(r, m, "ev1")), n1 = num(g(r, m, "n1")), c = num(g(r, m, "ev0")), n0 = num(g(r, m, "n0"));
      if (![a, n1, c, n0].every(isFinite) || a < 0 || c < 0 || a > n1 || c > n0 || a % 1 || c % 1 || n1 % 1 || n0 % 1) { bad++; return; }
      out.push({ label: label(r, m, i), a: a, n1: n1, c: c, n0: n0 });
    });
    return { rows: out, bad: bad };
  }
  function logOR(a, n1, c, n0, sparse) { var A = a, B = n1 - a, C = c, D = n0 - c; if (sparse) { A += .5; B += .5; C += .5; D += .5; } return { y: Math.log((A * D) / (B * C)), se: Math.sqrt(1 / A + 1 / B + 1 / C + 1 / D) }; }

  // study + treatment + events + total  ->  all pairwise log odds ratios per study (like netmeta::pairwise), t2 versus t1
  function networkContrasts(table, det) {
    var m = det.mapping;
    if (m.treat === undefined || m.events === undefined || m.total === undefined) return fail("Only arm-level counts (columns study, treatment, events, total) can be turned into contrasts here; other network layouts must be entered on the network page.");
    var by = {}, order = [], bad = 0;
    table.rows.forEach(function (r, i) {
      var s = label(r, m, i), t = clean(g(r, m, "treat")), e = num(g(r, m, "events")), n = num(g(r, m, "total"));
      if (!t || !isFinite(e) || !isFinite(n) || e < 0 || e > n || n <= 0 || e % 1 || n % 1) { bad++; return; }
      if (!by[s]) { by[s] = []; order.push(s); }
      by[s].push({ t: t, e: e, n: n });
    });
    var lines = [], seen = {}, multi = 0;
    order.forEach(function (s) {
      var arms = by[s], ts = {}; var dup = arms.some(function (a) { if (ts[a.t]) return true; ts[a.t] = 1; return false; });
      if (dup) { bad += arms.length; return; }
      if (arms.length < 2) return; if (arms.length > 2) multi++;
      var sparse = arms.some(function (a) { return a.e === 0 || a.e === a.n; }); // netmeta::pairwise: 0.5 added to every cell of a study that has any zero cell
      for (var i = 0; i < arms.length; i++) for (var j = i + 1; j < arms.length; j++) {
        var x = arms[i], y = arms[j], e = logOR(y.e, y.n, x.e, x.n, sparse); // y versus x
        lines.push(clean(s) + ", " + x.t + ", " + y.t + ", " + e.y.toPrecision(10) + ", " + e.se.toPrecision(10));
      }
    });
    if (!lines.length) return fail("No study has two or more usable arms.");
    return ok(lines, "Each study's arms were turned into log odds ratios for every pair of arms (0.5 added to every cell of a study that has a zero cell, as netmeta::pairwise does), second treatment versus first. Choose the reference treatment and scale on the page." + (multi ? " " + multi + " multi-arm studies: the page's multi-arm handling accounts for their shared arms." : "") + (bad ? " " + bad + " row(s) were unusable (negative, fractional, repeated treatment, or events above total) and left out." : ""));
  }

  var CONVERT = {
    hsroc: dta, "dta-sroc": dta,
    nma: function (t, d) { return networkContrasts(t, d); },
    "nma-inconsistency": function (t, d) {
      var r = networkContrasts(t, d); if (!r.ok) return r;
      // This page reads "treatment1, treatment2, effect, SE, study": the study ID goes last. It must travel too, because the page
      // needs it to treat a multi-arm study's contrasts as one study (without it they are counted as independent two-arm studies).
      return ok(r.text.split("\n").map(function (l) { var p = l.split(", "); return p.slice(1).concat(p[0]).join(", "); }), r.note + " The study name is the last column on this page.");
    },
    "dose-response-ma": function (t, d) {
      var m = d.mapping, se = m.se, lr = null;
      table_cols: for (var j = 0; j < t.headers.length; j++) if (/^(logrr|logor|loghr|lograte|logratio|lnrr|lnor|lnhr|est|effect|yi)$/.test(String(t.headers[j]).toLowerCase().replace(/[^a-z]/g, ""))) { lr = j; break table_cols; }
      if (m.dose === undefined || lr === null || se === undefined) return fail("Dose-response data needs columns for dose, the log effect against the reference dose, and its SE.");
      var lines = [], bad = 0, minDose = {};
      t.rows.forEach(function (r, i) { var ds = num(r[m.dose]), k = label(r, m, i); if (isFinite(ds) && (minDose[k] === undefined || ds < minDose[k])) minDose[k] = ds; });
      t.rows.forEach(function (r, i) { var dose = num(r[m.dose]), y = num(r[lr]), s = num(r[se]), k = label(r, m, i), refRow = isFinite(dose) && dose === minDose[k] && y === 0;
        if (!isFinite(dose) || !isFinite(y) || !(refRow || s > 0)) { bad++; return; }
        lines.push([k, dose, "", "", y, refRow ? "" : s, "cc"].join(", ")); });
      if (!lines.length) return fail("No usable dose rows.");
      return ok(lines, "Cases and total are blank, so the page is set to independent covariance (it cannot reconstruct the Greenland-Longnecker covariance without them). Each study's lowest dose is its reference row (effect 0, blank SE)." + (bad ? " " + bad + " row(s) unusable and left out." : ""));
    },
    "exact-rare-events": function (t, d) { var b = bin(t, d); if (!b.ok) return b; return ok(["study,x,n,y,m"].concat(b.v.rows.map(function (r) { return [clean(r.label), r.a, r.n1, r.c, r.n0].join(","); })), b.note); },
    "mh-peto": function (t, d) { var b = bin(t, d); if (!b.ok) return b; return ok(b.v.rows.map(function (r) { return [clean(r.label), r.a, r.n1, r.c, r.n0].join(", "); }), b.note); },
    "rare-events-glmm": function (t, d) { var b = bin(t, d); if (!b.ok) return b; return ok(b.v.rows.map(function (r) { return [clean(r.label), r.a, r.n1, r.c, r.n0].join(", "); }), b.note); },
    fragility: function (t, d) { var b = bin(t, d); if (!b.ok) return b; return ok(b.v.rows.map(function (r) { return [r.a, r.n1, r.c, r.n0, clean(r.label)].join(", "); }), b.note); },
    "correlation-ma": function (t, d) {
      if (d.type !== "correlation") return fail("This page takes correlations (r and n).");
      var m = d.mapping, lines = [];
      t.rows.forEach(function (r, i) { var rr = num(g(r, m, "r")), n = num(g(r, m, "n")); if (isFinite(rr) && isFinite(n) && Math.abs(rr) < 1 && n > 3) lines.push([label(r, m, i), rr, n].join(", ")); });
      return lines.length ? ok(lines, lines.length < t.rows.length ? (t.rows.length - lines.length) + " row(s) unusable and left out." : "") : fail("No usable correlations.");
    },
    "proportion-ma": function (t, d) {
      if (d.type !== "proportion") return fail("This page takes events out of a total for a single group.");
      var m = d.mapping, lines = [];
      t.rows.forEach(function (r, i) { var e = num(g(r, m, "events")), n = num(g(r, m, "total")); if (isFinite(e) && isFinite(n) && e >= 0 && e <= n && n > 0) lines.push([e, n, label(r, m, i)].join(", ")); });
      return lines.length ? ok(lines, lines.length < t.rows.length ? (t.rows.length - lines.length) + " row(s) unusable and left out." : "") : fail("No usable rows.");
    }
  };
  function bin(t, d) { if (d.type !== "binary") return fail("This page takes events and totals in two groups."); var v = binaryRows(t, d.mapping); if (!v.rows.length) return fail("No usable rows."); return { ok: true, v: v, note: v.bad ? v.bad + " row(s) unusable (fractional, negative or events above total) and left out." : "" }; }
  function dta(t, d) {
    var m = d.mapping; if (d.type !== "dta") return fail("This page takes diagnostic 2x2 tables (TP, FP, FN, TN).");
    var lines = [], bad = 0;
    t.rows.forEach(function (r, i) { var v = ["tp", "fp", "fn", "tn"].map(function (k) { return num(g(r, m, k)); }); if (!v.every(function (x) { return isFinite(x) && x >= 0 && x % 1 === 0; })) { bad++; return; } lines.push([label(r, m, i)].concat(v).join(", ")); });
    return lines.length ? ok(lines, bad ? bad + " row(s) unusable and left out." : "") : fail("No usable 2x2 rows.");
  }
  function convert(page, table, det) { var f = CONVERT[page]; if (!f || !table || !det) return fail("This page cannot receive data from here."); try { return f(table, det); } catch (e) { return fail("Could not convert: " + e.message); } }
  function supported(page) { return !!CONVERT[page]; }

  function store(page, res, from) {
    try { global.localStorage.setItem(KEY, JSON.stringify({ v: 1, page: page, text: res.text, rows: res.rows, note: res.note || "", from: from || "Analyse my data", at: Date.now() })); return true; } catch (e) { return false; }
  }
  function take(page, now) { // consume once, only for this page and while fresh
    try {
      var raw = global.localStorage.getItem(KEY); if (!raw) return null; var o = JSON.parse(raw);
      if (!o || o.v !== 1 || o.page !== page || typeof o.text !== "string") return null;
      global.localStorage.removeItem(KEY);
      if ((now === undefined ? Date.now() : now) - o.at > TTL) return null;
      return o;
    } catch (e) { return null; }
  }
  var api = { convert: convert, supported: supported, store: store, take: take, KEY: KEY, _networkContrasts: networkContrasts };
  global.AlmHandoff = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
