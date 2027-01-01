(function () {
  "use strict";
  var G = window.AlmGuideline, KEY = "alm-guideline-v1", g = G.blank();
  function $(id) { return document.getElementById(id); }
  function el(tag, props, kids) { var n = document.createElement(tag); Object.keys(props || {}).forEach(function (k) { if (k === "text") n.textContent = props[k]; else n[k] = props[k]; }); (kids || []).forEach(function (c) { n.appendChild(c); }); return n; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch (e) { $("x-msg").textContent = "This browser could not keep the guideline (storage full or off). Use Save guideline (JSON) before closing the page."; } }
  function say(id, t) { $(id).textContent = t; }
  function download(name, mime, text) { var a = el("a", { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name }); document.body.appendChild(a); a.click(); a.remove(); }
  function slug() { return (g.title || "guideline").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "guideline"; }
  function readJson(file, max, cb, msgId) { if (file.size > max) { say(msgId, file.name + " is over " + Math.round(max / 1e6) + " MB; not read."); return; } var r = new FileReader(); r.onload = function () { try { cb(JSON.parse(r.result)); } catch (e) { say(msgId, file.name + " is not valid JSON."); } }; r.readAsText(file); }

  function renderQuestions() {
    var tb = $("t-q").tBodies[0]; tb.textContent = "";
    g.questions.forEach(function (q, i) {
      var rm = el("button", { type: "button", className: "sec", text: "Remove" });
      rm.addEventListener("click", function () { g.questions.splice(i, 1); g.recs.forEach(function (r) { r.questionIds = r.questionIds.filter(function (x) { return x !== q.id; }); }); renderAll(); save(); });
      tb.appendChild(el("tr", {}, [el("td", { text: q.id }), el("td", { text: q.title || [q.population, q.intervention, q.comparator].filter(Boolean).join(" / ") || "Untitled" }), el("td", { text: q.certainty || "Not judged" }), el("td", { text: (G.recType(q.panelType) || { label: "Not chosen" }).label }), el("td", {}, [rm])]));
    });
  }
  function renderRecs() {
    var box = $("recs"); box.textContent = "";
    g.recs.forEach(function (r, i) {
      var type = el("select", { id: "rt-" + i }); type.setAttribute("aria-label", r.id + " type"); type.appendChild(el("option", { value: "", text: "Choose a type" })); G.REC_TYPES.forEach(function (t) { type.appendChild(el("option", { value: t.v, text: t.label })); }); type.value = r.type;
      type.addEventListener("change", function () { r.type = type.value; changed(); });
      var text = el("textarea", { value: r.text, maxLength: 3000 }); text.setAttribute("aria-label", r.id + " text"); text.addEventListener("input", function () { r.text = text.value; changed(true); });
      var notes = el("textarea", { value: r.notes, maxLength: 2000 }); notes.setAttribute("aria-label", r.id + " notes"); notes.addEventListener("input", function () { r.notes = notes.value; changed(true); });
      var links = el("div", { className: "row" }); g.questions.forEach(function (q) { var cb = el("input", { type: "checkbox" }); cb.style.width = "auto"; cb.checked = r.questionIds.indexOf(q.id) >= 0; cb.setAttribute("aria-label", r.id + " is based on " + q.id);
        cb.addEventListener("change", function () { r.questionIds = r.questionIds.filter(function (x) { return x !== q.id; }); if (cb.checked) r.questionIds.push(q.id); changed(); }); links.appendChild(el("label", {}, [cb, document.createTextNode(" " + q.id)])); });
      var draft = el("button", { type: "button", className: "sec", text: "Draft text from the first linked question" }); draft.addEventListener("click", function () { var t = G.draftText(g, r); if (!t) { say("x-msg", "The first linked question has no panel recommendation to draft from."); return; } if (r.text.trim() && r.text.trim() !== t) { say("x-msg", "This recommendation already has text; not overwritten."); return; } r.text = t; renderRecs(); changed(); });
      var rm = el("button", { type: "button", className: "sec", text: "Remove" }); rm.addEventListener("click", function () { G.removeRec(g, r.id); renderAll(); save(); });
      box.appendChild(el("div", { className: "ok" }, [el("strong", { text: r.id }), el("label", { text: "Type" }), type, el("label", { text: "Recommendation text" }), text, el("label", { text: "Based on" }), links, el("label", { text: "Notes (reasons, deviations from the panel's choice, conditions)" }), notes, el("div", { className: "row" }, [draft, rm])]));
    });
  }
  function renderLive() {
    var box = $("live"); box.textContent = ""; var ov = G.livingOverview(g);
    if (!g.questions.length) { box.textContent = "Nothing loaded."; return; }
    if (!ov.length) { box.textContent = "No question carries an evidence watch. Load an EvidenceOS report on the Evidence to Decision page, then save that file again."; return; }
    ov.forEach(function (x) { box.appendChild(el("p", {}, [el("strong", { text: x.id + " " + (x.title || "") + ": " })])); x.items.forEach(function (c) { box.appendChild(el("div", { className: c.level === "warn" ? "warn" : "ok", text: c.text })); }); });
  }
  function renderVotes() {
    var tb = $("t-v").tBodies[0]; tb.textContent = "";
    g.recs.forEach(function (r) { var t = G.voteTally(g, r.id); tb.appendChild(el("tr", {}, [el("td", { text: r.id }), el("td", { text: String(t.agree) }), el("td", { text: String(t.disagree) }), el("td", { text: String(t.abstain) }), el("td", { text: t.n ? (t.agreed ? "Agreed (" : "Not agreed (") + t.agree + " of " + t.n + ", " + Math.round(t.share * 100) + "%)" : t.old ? "Changed since the vote" : "No votes" }), el("td", {}, t.comments.map(function (c) { return el("div", { text: c.member + " (" + c.vote + "): " + c.text }); }))])); });
    var names = Object.keys(g.votes); $("v-members").textContent = names.length ? "Votes loaded from: " + names.join(", ") + "." : "No votes loaded yet.";
  }
  function renderNma() {
    var n = g.nma, tb = $("t-n").tBodies[0]; tb.textContent = "";
    G.nmaTable(n).forEach(function (r) { tb.appendChild(el("tr", {}, [el("td", { text: r.treatment + " vs " + (n.reference || "reference") }), el("td", { text: r.effect + " (" + r.lo + " to " + r.hi + ")" }), el("td", { text: r.certainty || "Not stated" }), el("td", { text: r.rank }), el("td", { text: r.abs || "Not computed (needs a ratio type, a baseline risk and a valid interval)" })])); });
  }
  function renderChecks() { var ck = $("checks"); ck.textContent = ""; var l = G.check(g); if (!l.length) ck.appendChild(el("div", { className: "ok", text: "No open points." })); l.forEach(function (c) { ck.appendChild(el("div", { className: c.level === "warn" ? "warn" : "ok", text: c.text })); }); }
  function renderAll() { renderQuestions(); renderRecs(); renderLive(); renderVotes(); renderNma(); renderChecks(); }
  function changed(typing) { save(); renderLive(); renderVotes(); renderChecks(); if (!typing) renderNma(); }
  function paint() {
    ["title", "organisation", "version", "date", "scope"].forEach(function (k) { $("g-" + k).value = g[k]; });
    $("v-thr").value = String(Math.round(g.threshold * 100)); var n = g.nma; $("n-outcome").value = n.outcome; $("n-reference").value = n.reference; $("n-type").value = n.effectType; $("n-baseline").value = n.baseline;
    $("n-text").value = n.rows.map(function (r) { return [r.treatment, r.effect, r.lo, r.hi, r.certainty, r.rank].join("; "); }).join("\n"); renderAll();
  }
  function init() {
    try { var s = localStorage.getItem(KEY); if (s) { var l = G.load(JSON.parse(s)); if (l) g = l; } } catch (e) {}
    ["title", "organisation", "version", "date", "scope"].forEach(function (k) { $("g-" + k).addEventListener("input", function () { g[k] = $("g-" + k).value; save(); renderChecks(); }); });
    $("q-file").addEventListener("change", function () { var files = Array.prototype.slice.call($("q-file").files || [], 0, 20), done = 0, ok = 0, bad = [];
      function finish() { say("q-msg", ok + " question(s) added" + (bad.length ? "; not read: " + bad.join(", ") : "") + "."); renderAll(); save(); $("q-file").value = ""; }
      if (!files.length) return;
      files.forEach(function (f) { if (f.size > 2e6) { bad.push(f.name + " (over 2 MB)"); if (++done === files.length) finish(); return; } var r = new FileReader(); r.onload = function () { try { var res = G.addQuestion(g, JSON.parse(r.result)); if (res.ok) ok++; else bad.push(f.name); } catch (e) { bad.push(f.name + " (not JSON)"); }
        if (++done === files.length) finish(); }; r.readAsText(f); }); });
    $("r-add").addEventListener("click", function () { if (!G.addRec(g)) { say("x-msg", "Limit reached: 300 recommendations, numbered up to R9999."); return; } renderRecs(); changed(); });
    $("v-form").addEventListener("click", function () { if (!g.recs.some(function (r) { return r.text.trim(); })) { say("v-msg", "Write at least one recommendation first."); return; } download("vote-form-" + slug() + ".html", "text/html", G.voteFormHtml(g)); say("v-msg", "Vote form saved. It works offline in any browser."); });
    $("v-file").addEventListener("change", function () { var f = $("v-file").files[0]; if (!f) return; readJson(f, 1e6, function (o) { var r = G.mergeVotes(g, o); say("v-msg", r.why || ("Took " + r.taken + " vote(s) from " + String(o.member).slice(0, 80) + (r.replaced ? ", replacing the earlier votes under that name" : "") + "." + (r.changed ? " " + r.changed + " vote(s) left out: the wording or type has changed since." : ""))); renderVotes(); renderChecks(); save(); }, "v-msg"); $("v-file").value = ""; });
    $("v-thr").addEventListener("input", function () { var v = parseFloat($("v-thr").value); if (v > 0 && v <= 100) { g.threshold = v / 100; renderVotes(); save(); } });
    [["outcome", "n-outcome"], ["reference", "n-reference"], ["baseline", "n-baseline"]].forEach(function (p) { $(p[1]).addEventListener("input", function () { g.nma[p[0]] = $(p[1]).value; renderNma(); save(); }); });
    $("n-type").addEventListener("change", function () { g.nma.effectType = $("n-type").value; renderNma(); save(); });
    $("n-read").addEventListener("click", function () { var r = G.parseNma($("n-text").value); g.nma.rows = r.rows; say("n-msg", r.rows.length + " treatment(s) read" + (r.skipped ? "; " + r.skipped + " line(s) skipped (need name, effect, low, high with decimal points and the effect inside its limits, certainty in the four words or empty; limit 60)" : "") + "."); renderNma(); save(); });
    $("x-pub").addEventListener("click", function () { download(slug() + "-published.html", "text/html", G.publishedHtml(g)); var w = G.check(g).filter(function (c) { return c.level === "warn"; }).length; say("x-msg", w ? "Saved. The published view leaves out open points; " + w + " warning(s) are still open in the list above." : "Saved."); });
    $("x-md").addEventListener("click", function () { download(slug() + ".md", "text/markdown", G.toMarkdown(g)); });
    $("x-doc").addEventListener("click", function () { download(slug() + ".doc", "application/msword", "<html><head><meta charset=\"utf-8\"></head><body>" + G.publishedHtml(g).replace(/^[\s\S]*<body>/, "").replace(/<script>[\s\S]*$/, "").replace(/<input[^>]*>/g, "") + "</body></html>"); });
    $("x-feed").addEventListener("click", function () { download(slug() + "-feed.json", "application/json", JSON.stringify(G.toFeed(g), null, 2)); });
    $("x-json").addEventListener("click", function () { var o = JSON.parse(JSON.stringify(g)); o._schema = "guideline-v1"; download(slug() + ".json", "application/json", JSON.stringify(o, null, 2)); });
    $("x-load").addEventListener("change", function () { var f = $("x-load").files[0]; if (!f) return; readJson(f, 20e6, function (o) { var l = G.load(o); if (!l) { say("x-msg", "That is not a guideline file from this page (guideline-v1)."); return; } g = l; paint(); save(); say("x-msg", "Loaded."); }, "x-msg"); $("x-load").value = ""; });
    $("x-clear").addEventListener("click", function () { if (!window.confirm("Clear the whole guideline from this browser?")) return; g = G.blank(); paint(); save(); });
    $("x-embed").addEventListener("click", function () { var s = G.embedSnippet($("x-url").value, g.title); $("x-snip").value = s; say("x-msg", s ? "Snippet made. Host the published file at that address first." : "The address must start with https:// and contain no spaces or quotes."); });
    paint();
  }
  init();
})();
