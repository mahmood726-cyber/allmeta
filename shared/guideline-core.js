/* Whole-guideline assembly for Ahmadmeta: several Evidence to Decision questions, several recommendations (linked to one or more
   questions), a published offline view, a voting form that needs no account, a network (NMA) table, an embed snippet and a plain
   JSON feed. Our own design. Holds only text and numbers; nothing is sent anywhere. */
(function (global) {
  "use strict";
  var E = (typeof require === "function" && typeof module !== "undefined") ? require("./etd-core.js") : global.AlmEtd;
  function str(x) { return typeof x === "string" ? x : (typeof x === "number" && isFinite(x)) || typeof x === "boolean" ? String(x) : ""; }
  function cap(x, n) { return str(x).slice(0, n); }
  var esc = E.esc;
  function md(x) { return str(x).replace(/\\/g, "\\\\").replace(/!\[/g, "!\\[").replace(/\]\(/g, "]\\(").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " "); }

  var REC_TYPES = E.REC_TYPES.map(function (r) { return { v: r.v, label: r.label, dir: r.dir, strong: r.strong, graded: true }; })
    .concat([{ v: "gps", label: "Good practice statement", dir: 0, strong: false, graded: false }, { v: "ungraded", label: "Ungraded statement", dir: 0, strong: false, graded: false }]);
  function recType(v) { for (var i = 0; i < REC_TYPES.length; i++) if (REC_TYPES[i].v === v) return REC_TYPES[i]; return null; }
  var MAXQ = 100, MAXR = 300;

  function newGid() { return "g" + Math.random().toString(36).slice(2, 10).padEnd(8, "0"); }
  function blank() { return { _schema: "guideline-v1", gid: newGid(), nextRec: 1, title: "", organisation: "", version: "", date: "", scope: "", questions: [], recs: [], votes: {}, threshold: 0.7, nma: { rows: [], reference: "", effectType: "", baseline: "", outcome: "" } }; }

  // One Evidence to Decision file (etd-v1) becomes a text-only summary. Returns null for anything else.
  function questionFromEtd(o) {
    if (!o || typeof o !== "object" || Array.isArray(o) || o._schema !== "etd-v1") return null;
    var s = E.blank();
    ["title", "population", "intervention", "comparator", "setting", "perspective"].forEach(function (k) { s[k] = cap(o[k], 400); });
    if (Array.isArray(o.outcomes)) s.outcomes = o.outcomes.slice(0, 50).filter(function (x) { return x && typeof x === "object" && !Array.isArray(x); }).map(function (x) {
      return { outcome: cap(x.outcome, 200), kind: x.kind === "harm" || x.kind === "benefit" ? x.kind : "", effectType: ["RR", "OR", "HR"].indexOf(x.effectType) >= 0 ? x.effectType : "", effect: cap(x.effect, 30), ciLo: cap(x.ciLo, 30), ciHi: cap(x.ciHi, 30), baseline: cap(x.baseline, 30), importance: /^[1-9]$/.test(str(x.importance)) ? str(x.importance) : "" }; });
    E.CRITERIA.forEach(function (c) { var t = o.criteria && o.criteria[c.id]; if (t && typeof t === "object" && E.optOf(c.id, t.judgement)) s.criteria[c.id].judgement = t.judgement; });
    var rt = o.rec && typeof o.rec === "object" ? o.rec : {}; if (E.recOf(rt.type)) s.rec.type = rt.type;
    ["rationale", "conditions"].forEach(function (k) { s.rec[k] = cap(rt[k], 2000); });
    if (Array.isArray(o.refs)) s.refs = o.refs.slice(0, 100).filter(function (r) { return r && typeof r.text === "string" && r.text.trim(); }).map(function (r) { return { text: cap(r.text, 500) }; });
    if (o.living && typeof o.living === "object" && !Array.isArray(o.living)) { var lv = {}; Object.keys(o.living).slice(0, 30).forEach(function (k) { var v = o.living[k]; if (typeof v === "string") lv[k] = v.slice(0, 300); else if (typeof v === "number" && isFinite(v)) lv[k] = v; else if (typeof v === "boolean") lv[k] = v; }); s.living = lv; }
    var cert = E.optOf("certainty", s.criteria.certainty.judgement);
    var living = s.living ? E.livingCheck(s).map(function (c) { return { level: c.level === "warn" ? "warn" : "note", text: cap(c.text, 600) }; }) : [];
    return { title: s.title, population: s.population, intervention: s.intervention, comparator: s.comparator, setting: s.setting,
      certainty: cert && s.criteria.certainty.judgement !== "dk" ? cert.label : "", panelType: s.rec.type, panelWording: cap(E.wording(s), 800),
      outcomes: s.outcomes.map(function (x) { return cap(E.outcomeLine(x), 600) + (x.importance ? " [rated " + x.importance + " of 9]" : ""); }),
      plain: E.plainSummary(s).map(function (t) { return cap(t, 600); }), living: living, refs: s.refs };
  }
  function addQuestion(g, o) {
    var q = questionFromEtd(o); if (!q) return { ok: false, why: "That is not an Evidence to Decision file from this site (schema etd-v1)." };
    if (g.questions.length >= MAXQ) return { ok: false, why: "Limit of " + MAXQ + " questions reached." };
    var n = 1; g.questions.forEach(function (x) { var m = /^Q(\d+)$/.exec(x.id); if (m && +m[1] >= n) n = +m[1] + 1; });
    q.id = "Q" + n; g.questions.push(q); return { ok: true, id: q.id, replaced: false };
  }
  function addRec(g, init) {
    if (g.recs.length >= MAXR) return null; var n = Math.max(1, +g.nextRec || 1); g.recs.forEach(function (x) { var m = /^R(\d+)$/.exec(x.id); if (m && +m[1] >= n) n = +m[1] + 1; });
    if (n > 9999) return null;   // a saved file is read back with numbers of up to four digits
    g.nextRec = n + 1;
    var r = { id: "R" + n, type: "", text: "", questionIds: [], notes: "" }; if (init) Object.keys(init).forEach(function (k) { if (k in r) r[k] = init[k]; }); g.recs.push(r); return r;
  }
  // Removing a recommendation also removes the votes cast on it, and its number is never used again in this guideline.
  function removeRec(g, id) {
    g.recs = g.recs.filter(function (r) { return r.id !== id; });
    Object.keys(g.votes).forEach(function (m) { if (Object.prototype.hasOwnProperty.call(g.votes, m) && g.votes[m] && Object.prototype.hasOwnProperty.call(g.votes[m], id)) delete g.votes[m][id]; });
  }
  // A recommendation's wording drafted from its first linked question's panel choice (the panel edits it).
  function draftText(g, rec) { var q = byId(g, (rec.questionIds || [])[0]); return q ? q.panelWording : ""; }
  function byId(g, id) { for (var i = 0; i < g.questions.length; i++) if (g.questions[i].id === id) return g.questions[i]; return null; }

  function check(g) {
    var out = [], used = {};
    if (!str(g.title).trim()) out.push({ level: "note", text: "The guideline has no title yet." });
    if (!g.questions.length) out.push({ level: "note", text: "No questions yet. Load Evidence to Decision files saved from the Evidence to Decision page." });
    g.recs.forEach(function (r) {
      var t = recType(r.type), ids = (r.questionIds || []).filter(function (id) { return byId(g, id); }), lab = r.id;
      ids.forEach(function (id) { used[id] = true; });
      if (!str(r.text).trim()) out.push({ level: "warn", text: lab + " has no text." });
      if (!t) out.push({ level: "warn", text: lab + " has no type chosen." });
      if (t && t.graded && !ids.length) out.push({ level: "warn", text: lab + " is a graded recommendation but is not linked to a question, so nothing shows the evidence behind it." });
      if (t && !t.graded && t.v === "gps" && ids.length) out.push({ level: "note", text: lab + " is a good practice statement but a question was asked about it. If the evidence was weighed, a graded recommendation may fit better." });
      if (t && t.graded) ids.forEach(function (id) { var q = byId(g, id); if (q && !q.panelType) out.push({ level: "note", text: lab + " is linked to " + id + ", where the panel has not chosen a recommendation on the Evidence to Decision page." });
        else if (q && q.panelType !== r.type) out.push({ level: "note", text: lab + " is " + t.label.toLowerCase() + ", but the panel's choice on " + id + " was " + (E.recOf(q.panelType) || { label: "other" }).label.toLowerCase() + ". Say why in the notes." }); });
      if (t && t.strong && ids.some(function (id) { var q = byId(g, id); return q && /^(Low|Very low|No)/i.test(q.certainty); }) && !str(r.notes).trim()) out.push({ level: "warn", text: lab + " is strong while a linked question has low or very low certainty; state the reason in the notes." });
    });
    oldVotes(g).forEach(function (x) { out.push({ level: "warn", text: x.id + " was changed after " + x.n + " member(s) voted on it. Those votes are not counted; send the new wording out again." }); });
    g.questions.forEach(function (q) { if (!used[q.id]) out.push({ level: "note", text: q.id + " (" + (q.title || "untitled") + ") has no recommendation linked to it." });
      q.living.forEach(function (c) { if (c.level === "warn") out.push({ level: "warn", text: q.id + ": " + c.text }); }); });
    return out;
  }
  // Votes given before the wording or type changed.
  function oldVotes(g) { return g.recs.map(function (r) { return { id: r.id, n: voteTally(g, r.id).old }; }).filter(function (x) { return x.n; }); }
  // Questions whose evidence watch says something new may have appeared.
  function livingOverview(g) {
    return g.questions.map(function (q) { return { id: q.id, title: q.title, items: q.living }; }).filter(function (x) { return x.items.length; });
  }

  // ---- Panel voting without an account: a single HTML file the member opens, fills in and saves as a small JSON file ----
  var VOTE_OPTS = [["agree", "Agree"], ["disagree", "Disagree"], ["abstain", "Abstain"]];
  function voteFormHtml(g) {
    var recs = g.recs.filter(function (r) { return str(r.text).trim(); }), items = recs.map(function (r) {
      return "<fieldset data-rec=\"" + esc(r.id) + "\"><legend><strong>" + esc(r.id) + "</strong> " + esc((recType(r.type) || { label: "" }).label) + "</legend><p>" + esc(r.text) + "</p>" +
        "<label>Your vote <select data-v><option value=\"\">Not voted</option>" + VOTE_OPTS.map(function (o) { return "<option value=\"" + o[0] + "\">" + o[1] + "</option>"; }).join("") + "</select></label> " +
        "<label>Comment <input data-c type=\"text\" maxlength=\"500\"></label></fieldset>"; }).join("");
    var ids = JSON.stringify(recs.reduce(function (m, r) { m[r.id] = mark(r, g.gid); return m; }, {}));
    return "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'\"><title>Vote: " + esc(g.title || "guideline") + "</title>" +
      "<style>body{font-family:system-ui,sans-serif;max-width:46rem;margin:1rem auto;padding:0 1rem;line-height:1.5}fieldset{margin:1rem 0;border:1px solid #bbb;border-radius:8px}label{display:block;margin:.4rem 0}input,select{font:inherit;padding:.3rem;max-width:100%}button{font:inherit;padding:.4rem 1rem}</style></head><body>" +
      "<h1>Panel vote: " + esc(g.title || "guideline") + "</h1><p>Version " + esc(g.version || "not stated") + ". Nothing is sent anywhere. When you finish, press Save my votes and send the small file it makes to the person running the panel.</p>" +
      "<label>Your name <input id=\"nm\" type=\"text\" maxlength=\"80\" autocomplete=\"off\"></label>" + items +
      "<p><button id=\"sv\" type=\"button\">Save my votes</button> <span id=\"ms\" role=\"status\"></span></p>" +
      "<script>(function(){var IDS=" + ids + ";document.getElementById('sv').addEventListener('click',function(){var n=document.getElementById('nm').value.trim();var ms=document.getElementById('ms');if(!n){ms.textContent='Type your name first.';return;}var v={},only=[];document.querySelectorAll('fieldset[data-rec]').forEach(function(f){var id=f.getAttribute('data-rec'),x=f.querySelector('[data-v]').value,c=f.querySelector('[data-c]').value.trim().slice(0,500);if(x)v[id]={vote:x,comment:c,of:IDS[id]};else if(c)only.push(id);});if(only.length){ms.textContent='You wrote a comment but chose no vote for '+only.join(', ')+'. Choose Abstain if you only want to comment. Nothing saved yet.';return;}var o={_schema:'guideline-votes-v1',member:n,guideline:" + JSON.stringify(g.title || "").replace(/</g, "\\u003c") + ",version:" + JSON.stringify(g.version || "").replace(/</g, "\\u003c") + ",votes:v,savedAt:new Date().toISOString()};var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(o,null,2)],{type:'application/json'}));a.download='votes-'+n.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,40)+'.json';document.body.appendChild(a);a.click();a.remove();ms.textContent='Saved '+Object.keys(v).length+' vote(s).';});})();<\/script></body></html>";
  }
  // A short mark of what was voted on (type and wording), so that a vote never counts for a changed or a different recommendation.
  function mark(r, gid) { var t = str(gid) + "|" + str(r.type) + "|" + str(r.text).trim(), a = 5381, b = 52711; for (var i = 0; i < t.length; i++) { a = (a * 33 ^ t.charCodeAt(i)) >>> 0; b = (b * 31 + t.charCodeAt(i)) >>> 0; } return a.toString(36) + "-" + b.toString(36); }
  // Merge one member's vote file into the guideline's votes. Only known recommendation ids and known answers are taken.
  function mergeVotes(g, file) {
    var out = { taken: 0, changed: 0, replaced: false, why: "" }, name = file && typeof file === "object" ? str(file.member).trim() : "";
    if (!file || file._schema !== "guideline-votes-v1") { out.why = "That is not a vote file from this site (guideline-votes-v1)."; return out; }
    if (E.badName(name)) { out.why = "The member name in that file cannot be used."; return out; }
    if (!file.votes || typeof file.votes !== "object" || Array.isArray(file.votes)) { out.why = "That vote file holds no votes."; return out; }
    var mine = {}; Object.keys(g.votes).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(g.votes, k)) mine[k] = g.votes[k]; });
    var rec = {}; g.recs.forEach(function (r) { rec[r.id] = mark(r, g.gid); });
    var cur = {}; Object.keys(file.votes).forEach(function (id) {
      var v = file.votes[id]; if (!Object.prototype.hasOwnProperty.call(rec, id) || !v || typeof v !== "object") return;
      if (["agree", "disagree", "abstain"].indexOf(v.vote) < 0) return; if (v.of !== rec[id]) { out.changed++; return; } cur[id] = { vote: v.vote, comment: cap(v.comment, 500), of: v.of }; out.taken++; });
    if (!out.taken) { out.why = out.changed ? "No votes taken: the recommendations in that file have another wording or type than the ones here. Send a new vote form." : "No votes taken: that file has no vote on a recommendation listed here."; return out; }
    out.replaced = Object.prototype.hasOwnProperty.call(mine, name);
    mine[name] = cur; if (Object.keys(mine).length > 200) { out.why = "More than 200 members; not added."; out.taken = 0; return out; } g.votes = mine; return out;
  }
  // Agreement per recommendation among members who voted agree or disagree (abstentions are shown, not counted).
  function voteTally(g, id) {
    var a = 0, d = 0, ab = 0, old = 0, notes = [], r = g.recs.filter(function (x) { return x.id === id; })[0], of = r ? mark(r, g.gid) : "";
    Object.keys(g.votes).forEach(function (m) { var v = g.votes[m] && g.votes[m][id]; if (!v) return; if (v.of !== of) { old++; return; } if (v.vote === "agree") a++; else if (v.vote === "disagree") d++; else if (v.vote === "abstain") ab++; if (str(v.comment).trim()) notes.push({ member: m, vote: v.vote, text: str(v.comment).trim() }); });
    var n = a + d, share = n ? a / n : 0; return { agree: a, disagree: d, abstain: ab, old: old, comments: notes, n: n, share: share, agreed: n > 0 && share >= g.threshold };
  }

  // ---- Network table (our own layout): treatments against one reference, effects with intervals and certainty, absolute effects ----
  function parseNma(text) {
    var rows = [], bad = 0, lines = str(text).split(/\r?\n/);
    var pos = function (x) { return /^(\d+\.?\d*|\.\d+)$/.test(x) ? parseFloat(x) : NaN; };
    lines.forEach(function (ln) { ln = ln.trim(); if (!ln || ln.charAt(0) === "#") return;
      // tabs or semicolons, where used, are the separators, so that a name such as "Drug A, 10 mg" stays whole
      var f = ln.split(/\t/.test(ln) ? /\t/ : /;/.test(ln) ? /;/ : /,/).map(function (x) { return x.trim(); });
      if (/^treatment$/i.test(f[0])) return;
      var e = pos(f[1]), l = pos(f[2]), h = pos(f[3]), c = str(f[4]).toLowerCase();
      if (f.length < 4 || f.length > 6 || !f[0] || !(l > 0 && l <= e && e <= h) || (c && ["high", "moderate", "low", "very low"].indexOf(c) < 0) || rows.length >= 60) { bad++; return; }
      rows.push({ treatment: cap(f[0], 100), effect: cap(f[1], 30), lo: cap(f[2], 30), hi: cap(f[3], 30), certainty: c, rank: cap(f[5], 30) }); });
    return { rows: rows, skipped: bad };
  }
  // Comma-separated lines can clash with decimal commas; the effect fields are read with a point only, as elsewhere on the site.
  function nmaTable(n) {
    var rows = (n.rows || []).map(function (r) {
      var a = E.absolute(n.effectType, r.effect, r.lo, r.hi, n.baseline);
      return { treatment: r.treatment, effect: r.effect, lo: r.lo, hi: r.hi, certainty: r.certainty, rank: r.rank, abs: a ? E.outcomeLine({ outcome: "", effectType: n.effectType, effect: r.effect, ciLo: r.lo, ciHi: r.hi, baseline: n.baseline, kind: "" }).replace(/^[^:]*: /, "").replace(/; say whether the event is good or bad/, "") : "" };
    });
    return rows;
  }

  function nmaHead(g) { var n = g.nma; return "Network table" + (str(n.outcome).trim() ? ": " + str(n.outcome).trim() : "") + (n.effectType ? " (" + n.effectType + ")" : ""); }
  function nmaCells(g) { return nmaTable(g.nma).map(function (r) { return [r.treatment + " vs " + (g.nma.reference || "reference"), r.effect + " (" + r.lo + " to " + r.hi + ")", r.certainty || "not stated", r.rank, r.abs || "not computed"]; }); }
  var NMA_COLS = ["Treatment vs reference", "Effect (95% CI)", "Certainty", "Rank", "Absolute effect"];

  // ---- Exports ----
  function recLine(g, r) { var t = recType(r.type); return (t ? t.label : "No type") + ": " + str(r.text); }
  function toMarkdown(g) {
    var L = ["# " + (md(g.title) || "Guideline"), "", "DRAFT. The panel decides; nothing here is a recommendation until the panel adopts it.", ""];
    [["Organisation", g.organisation], ["Version", g.version], ["Date", g.date], ["Scope", g.scope]].forEach(function (p) { if (str(p[1]).trim()) L.push("- **" + p[0] + ":** " + md(p[1])); });
    L.push("", "## Recommendations", ""); g.recs.forEach(function (r) { var t = voteTally(g, r.id); L.push("### " + r.id + ". " + md(recLine(g, r)), "");
      if ((r.questionIds || []).length) L.push("Evidence: " + r.questionIds.filter(function (i) { return byId(g, i); }).join(", "), ""); if (str(r.notes).trim()) L.push(md(r.notes), "");
      if (t.n || t.abstain) L.push("Panel vote: " + t.agree + " agree, " + t.disagree + " disagree, " + t.abstain + " abstain" + (t.n ? " (" + (t.agreed ? "agreed" : "not agreed") + ")" : "") + ".", ""); });
    var nm = nmaCells(g); if (nm.length) { L.push("## " + md(nmaHead(g)), "", "| " + NMA_COLS.join(" | ") + " |", "|---|---|---|---|---|"); nm.forEach(function (c) { L.push("| " + c.map(md).join(" | ") + " |"); }); L.push(""); }
    L.push("## Questions and evidence", ""); g.questions.forEach(function (q) { L.push("### " + q.id + ". " + md(q.title || "Untitled"), "");
      [["Population", q.population], ["Intervention", q.intervention], ["Comparator", q.comparator], ["Certainty (panel)", q.certainty]].forEach(function (p) { if (str(p[1]).trim()) L.push("- **" + p[0] + ":** " + md(p[1])); });
      q.outcomes.forEach(function (o) { L.push("- " + md(o)); }); if (q.plain.length) { L.push("", "In plain words:"); q.plain.forEach(function (t) { L.push("- " + md(t)); }); }
      L.push(""); });
    var refs = []; g.questions.forEach(function (q) { q.refs.forEach(function (r, i) { refs.push(q.id + " [R" + (i + 1) + "]: " + r.text); }); }); if (refs.length) { L.push("## References", ""); refs.forEach(function (t) { L.push("- " + md(t)); }); }
    var ck = check(g); if (ck.length) { L.push("", "## Open points", ""); ck.forEach(function (c) { L.push("- " + md(c.text)); }); }
    return L.join("\n");
  }
  var CSS = ":root{--bg:#fff;--ink:#15181d;--muted:#5c6470;--accent:#2c5e8a;--soft:#e8f0f7;--bd:#d9d5cc}@media(prefers-color-scheme:dark){:root{--bg:#141618;--ink:#e7e4dc;--muted:#98a0ae;--accent:#6aa6d4;--soft:#223044;--bd:#2f343a}}body{margin:0;font-family:system-ui,sans-serif;background:var(--bg);color:var(--ink);line-height:1.55}header,main,nav{max-width:52rem;margin:0 auto;padding:.8rem 1rem}h1{font-size:1.5rem}h2{font-size:1.15rem;margin-top:1.6rem}h3{font-size:1rem}.rec{border:1px solid var(--bd);border-left:5px solid var(--accent);border-radius:8px;padding:.6rem .9rem;margin:.8rem 0}.tag{display:inline-block;background:var(--soft);border-radius:10px;padding:0 .6rem;font-size:.8rem}.muted{color:var(--muted);font-size:.9rem}input{font:inherit;width:100%;padding:.4rem;border:1px solid var(--bd);border-radius:6px;background:transparent;color:inherit}nav a{margin-right:.8rem}table{border-collapse:collapse;width:100%;font-size:.9rem}td,th{border:1px solid var(--bd);padding:.3rem;text-align:left}@media print{input,nav{display:none}}";
  // A single self-contained page: works offline, narrow screens, search box, links between recommendations and their questions.
  function publishedHtml(g) {
    var h = ["<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'\"><title>" + esc(g.title || "Guideline") + "</title><style>" + CSS + "</style></head><body>"];
    h.push("<header><h1>" + esc(g.title || "Guideline") + "</h1><p class=\"muted\">" + [g.organisation, g.version && "Version " + g.version, g.date].filter(function (x) { return str(x).trim(); }).map(esc).join(" · ") + "</p>" + (str(g.scope).trim() ? "<p>" + esc(g.scope) + "</p>" : "") + "<p class=\"muted\">Draft prepared for the panel; a recommendation stands only once the panel adopts it.</p></header>");
    h.push("<nav><a href=\"#recs\">Recommendations</a><a href=\"#qs\">Questions and evidence</a><a href=\"#refs\">References</a></nav><main><input id=\"q\" type=\"search\" placeholder=\"Search this guideline\" aria-label=\"Search this guideline\">");
    h.push("<h2 id=\"recs\">Recommendations</h2>");
    g.recs.forEach(function (r) { var t = voteTally(g, r.id), ids = (r.questionIds || []).filter(function (i) { return byId(g, i); });
      h.push("<div class=\"rec item\" id=\"" + esc(r.id) + "\"><span class=\"tag\">" + esc((recType(r.type) || { label: "No type" }).label) + "</span> <strong>" + esc(r.id) + "</strong><p>" + esc(r.text) + "</p>" +
        (ids.length ? "<p class=\"muted\">Evidence: " + ids.map(function (i) { return "<a href=\"#" + esc(i) + "\">" + esc(i) + "</a>"; }).join(", ") + "</p>" : "") + (str(r.notes).trim() ? "<p class=\"muted\">" + esc(r.notes) + "</p>" : "") +
        (t.n ? "<p class=\"muted\">Panel vote: " + t.agree + " agree, " + t.disagree + " disagree, " + t.abstain + " abstain.</p>" : "") + "</div>"); });
    var nm = nmaCells(g); if (nm.length) h.push("<section class=\"item\"><h2>" + esc(nmaHead(g)) + "</h2><div style=\"overflow-x:auto\"><table><tr>" + NMA_COLS.map(function (c) { return "<th>" + c + "</th>"; }).join("") + "</tr>" + nm.map(function (c) { return "<tr>" + c.map(function (x) { return "<td>" + esc(x) + "</td>"; }).join("") + "</tr>"; }).join("") + "</table></div></section>");
    h.push("<h2 id=\"qs\">Questions and evidence</h2>");
    g.questions.forEach(function (q) { h.push("<section class=\"item\" id=\"" + esc(q.id) + "\"><h3>" + esc(q.id) + ". " + esc(q.title || "Untitled") + "</h3><p class=\"muted\">" + [q.population, q.intervention && "Intervention: " + q.intervention, q.comparator && "Comparator: " + q.comparator, q.certainty && "Certainty: " + q.certainty].filter(function (x) { return str(x).trim(); }).map(esc).join(" · ") + "</p>" +
      (q.plain.length ? "<p><strong>In plain words</strong></p><ul>" + q.plain.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : "") + (q.outcomes.length ? "<details><summary>Outcome details</summary><ul>" + q.outcomes.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul></details>" : "") + "</section>"); });
    var refs = []; g.questions.forEach(function (q) { q.refs.forEach(function (r, i) { refs.push(q.id + " [R" + (i + 1) + "]: " + r.text); }); });
    h.push("<h2 id=\"refs\">References</h2>" + (refs.length ? "<ul>" + refs.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + "</ul>" : "<p class=\"muted\">None listed.</p>"));
    h.push("</main><script>(function(){var q=document.getElementById('q');q.addEventListener('input',function(){var t=q.value.toLowerCase();document.querySelectorAll('.item').forEach(function(n){n.style.display=!t||n.textContent.toLowerCase().indexOf(t)>=0?'':'none';});});})();<\/script></body></html>");
    return h.join("\n");
  }
  // A plain JSON feed of the recommendations and the facts a website or app needs to show them. Contains no votes or comments.
  function toFeed(g) {
    return { _schema: "guideline-feed-v1", title: str(g.title), version: str(g.version), date: str(g.date), organisation: str(g.organisation),
      recommendations: g.recs.map(function (r) { return { id: r.id, type: (recType(r.type) || { label: "" }).label, text: str(r.text), questions: (r.questionIds || []).filter(function (i) { return byId(g, i); }), notes: str(r.notes) }; }),
      questions: g.questions.map(function (q) { return { id: q.id, title: q.title, population: q.population, intervention: q.intervention, comparator: q.comparator, certainty: q.certainty }; }) };
  }
  // The snippet to place a hosted copy of the published page inside another site. The address must be https and is the owner's own.
  function embedSnippet(url, title) {
    var u = str(url).trim(); if (!/^https:\/\/[^\s"'<>]+$/.test(u)) return "";
    return "<iframe src=\"" + esc(u) + "\" title=\"" + esc(title || "Guideline") + "\" loading=\"lazy\" style=\"width:100%;height:40rem;border:1px solid #ccc\" referrerpolicy=\"no-referrer\"></iframe>";
  }
  // Load a saved guideline file, keeping only text and numbers of the expected shape.
  function load(o) {
    var g = blank(); if (!o || typeof o !== "object" || Array.isArray(o) || o._schema !== "guideline-v1") return null;
    ["title", "organisation", "version", "date", "scope"].forEach(function (k) { g[k] = cap(o[k], k === "scope" ? 2000 : 300); });
    if (typeof o.threshold === "number" && o.threshold > 0 && o.threshold <= 1) g.threshold = o.threshold;
    if (typeof o.gid === "string" && /^[a-z0-9]{4,20}$/.test(o.gid)) g.gid = o.gid;
    if (Array.isArray(o.questions)) o.questions.slice(0, MAXQ).forEach(function (q) { if (!q || typeof q !== "object" || !/^Q\d{1,4}$/.test(str(q.id))) return;
      var s = { id: q.id, title: cap(q.title, 400), population: cap(q.population, 400), intervention: cap(q.intervention, 400), comparator: cap(q.comparator, 400), setting: cap(q.setting, 400), certainty: cap(q.certainty, 40), panelType: E.recOf(q.panelType) ? q.panelType : "", panelWording: cap(q.panelWording, 800),
        outcomes: (Array.isArray(q.outcomes) ? q.outcomes : []).slice(0, 50).map(function (t) { return cap(t, 700); }).filter(Boolean), plain: (Array.isArray(q.plain) ? q.plain : []).slice(0, 50).map(function (t) { return cap(t, 600); }).filter(Boolean),
        living: (Array.isArray(q.living) ? q.living : []).slice(0, 20).filter(function (c) { return c && typeof c === "object"; }).map(function (c) { return { level: c.level === "warn" ? "warn" : "note", text: cap(c.text, 600) }; }),
        refs: (Array.isArray(q.refs) ? q.refs : []).slice(0, 100).filter(function (r) { return r && typeof r.text === "string"; }).map(function (r) { return { text: cap(r.text, 500) }; }) };
      if (!g.questions.some(function (x) { return x.id === s.id; })) g.questions.push(s); });
    if (Array.isArray(o.recs)) o.recs.slice(0, MAXR).forEach(function (r) { if (!r || typeof r !== "object" || !/^R\d{1,4}$/.test(str(r.id)) || g.recs.some(function (x) { return x.id === r.id; })) return;
      g.recs.push({ id: r.id, type: recType(r.type) ? r.type : "", text: cap(r.text, 3000), notes: cap(r.notes, 2000), questionIds: (Array.isArray(r.questionIds) ? r.questionIds : []).filter(function (i) { return typeof i === "string" && /^Q\d{1,4}$/.test(i); }).slice(0, 100) }); });
    g.recs.forEach(function (r) { var m = /^R(\d+)$/.exec(r.id); if (m && +m[1] >= g.nextRec) g.nextRec = +m[1] + 1; }); if (typeof o.nextRec === "number" && isFinite(o.nextRec) && o.nextRec > g.nextRec && o.nextRec <= 10000) g.nextRec = Math.floor(o.nextRec);
    if (o.votes && typeof o.votes === "object" && !Array.isArray(o.votes)) Object.keys(o.votes).slice(0, 200).forEach(function (m) { if (E.badName(m) || !o.votes[m] || typeof o.votes[m] !== "object") return; var cur = {};
      Object.keys(o.votes[m]).forEach(function (id) { var v = o.votes[m][id]; if (/^R\d{1,4}$/.test(id) && v && ["agree", "disagree", "abstain"].indexOf(v.vote) >= 0) cur[id] = { vote: v.vote, comment: cap(v.comment, 500), of: cap(v.of, 40) }; }); g.votes[m] = cur; });
    if (o.nma && typeof o.nma === "object") { var n = o.nma; g.nma.effectType = ["RR", "OR", "HR"].indexOf(n.effectType) >= 0 ? n.effectType : ""; g.nma.baseline = cap(n.baseline, 30); g.nma.reference = cap(n.reference, 100); g.nma.outcome = cap(n.outcome, 200);
      if (Array.isArray(n.rows)) g.nma.rows = n.rows.slice(0, 60).filter(function (r) { return r && typeof r === "object" && str(r.treatment).trim(); }).map(function (r) { return { treatment: cap(r.treatment, 100), effect: cap(r.effect, 30), lo: cap(r.lo, 30), hi: cap(r.hi, 30), certainty: ["high", "moderate", "low", "very low"].indexOf(r.certainty) >= 0 ? r.certainty : "", rank: cap(r.rank, 30) }; }); }
    return g;
  }
  var api = { REC_TYPES: REC_TYPES, recType: recType, blank: blank, questionFromEtd: questionFromEtd, addQuestion: addQuestion, addRec: addRec, removeRec: removeRec, draftText: draftText, byId: byId, check: check, livingOverview: livingOverview,
    voteFormHtml: voteFormHtml, mergeVotes: mergeVotes, voteTally: voteTally, mark: mark, parseNma: parseNma, nmaTable: nmaTable, toMarkdown: toMarkdown, publishedHtml: publishedHtml, toFeed: toFeed, embedSnippet: embedSnippet, load: load, esc: esc };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else global.AlmGuideline = api;
})(typeof window !== "undefined" ? window : globalThis);
