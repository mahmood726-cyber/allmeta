(function () {
  "use strict";
  var magicPicos = [], magicAsked = -1, activeMember = "", E = window.AlmEtd, KEY = "alm-etd-v1", state = E.blank(), sofSnap = null;
  function $(id) { return document.getElementById(id); }
  function el(tag, props, kids) { var n = document.createElement(tag); Object.keys(props || {}).forEach(function (k) { if (k === "text") n.textContent = props[k]; else n[k] = props[k]; }); (kids || []).forEach(function (c) { n.appendChild(c); }); return n; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  // Text from a saved or imported file: a string or a finite number, nothing else (an object with a broken toString must not throw).
  function S(v, max) { var t = typeof v === "string" ? v : typeof v === "number" && isFinite(v) ? String(v) : ""; return max ? t.slice(0, max) : t; }
  function load(obj) {
    var b = E.blank(); if (!obj || typeof obj !== "object") return b;
    ["title", "population", "intervention", "comparator", "setting", "perspective"].forEach(function (k) { if (typeof obj[k] === "string") b[k] = obj[k]; });
    if (isFinite(obj.threshold) && obj.threshold > 0 && obj.threshold <= 1) b.threshold = obj.threshold;
    E.CRITERIA.forEach(function (c) { var s = obj.criteria && obj.criteria[c.id]; if (s) { b.criteria[c.id] = { judgement: E.optOf(c.id, s.judgement) ? s.judgement : "", evidence: S(s.evidence), considerations: S(s.considerations) }; } });
    if (Array.isArray(obj.outcomes)) b.outcomes = obj.outcomes.slice(0, 50).filter(function (x) { return x && typeof x === "object" && !Array.isArray(x); }).map(function (x) { return { outcome: S(x.outcome), kind: x.kind === "harm" || x.kind === "benefit" ? x.kind : "", effectType: ["RR", "OR", "HR"].indexOf(x.effectType) >= 0 ? x.effectType : "", effect: S(x.effect), ciLo: S(x.ciLo), ciHi: S(x.ciHi), baseline: S(x.baseline), importance: /^[1-9]$/.test(S(x.importance)) ? S(x.importance) : "" }; });
    b.hta = E.keepHta(obj.hta);
    if (Array.isArray(obj.coi)) b.coi = obj.coi.slice(0, 100).filter(function (r) { return r && typeof r === "object" && !Array.isArray(r) && typeof r.member === "string" && !E.badName(r.member); }).map(function (r) { return { member: S(r.member, 80).trim(), status: ["none", "has"].indexOf(r.status) >= 0 ? r.status : "", detail: S(r.detail).slice(0, 2000), managed: S(r.managed).slice(0, 2000) }; });
    if (Array.isArray(obj.comments)) b.comments = obj.comments.slice(0, 300).filter(function (c) { return c && typeof c === "object" && !Array.isArray(c) && S(c.text).trim(); }).map(function (c) { return { who: S(c.who).slice(0, 80), about: S(c.about).slice(0, 80), text: S(c.text, 2000), date: /^\d{4}-\d{2}-\d{2}$/.test(S(c.date)) ? S(c.date) : "" }; });
    if (Array.isArray(obj.refs)) b.refs = obj.refs.slice(0, 200).filter(function (r) { return r && typeof r === "object" && !Array.isArray(r) && S(r.text).trim(); }).map(function (r) { return { text: S(r.text, 500) }; });
    if (obj.adapt && typeof obj.adapt === "object" && !Array.isArray(obj.adapt)) { var ad = obj.adapt; b.adapt.mode = ["adopt", "adapt", "denovo"].indexOf(ad.mode) >= 0 ? ad.mode : ""; ["source", "sourceRec", "reasons", "changes"].forEach(function (k) { b.adapt[k] = S(ad[k], 2000); }); E.ADAPT_ITEMS.forEach(function (i) { if (ad.changed && ad.changed[i[0]] === true) b.adapt.changed[i[0]] = true; }); }
    if (obj.living && typeof obj.living === "object") { var lv = E.fromEvidenceOs({ schema: "evidenceos.report.saved", summary: { new_publications_since_anchor: obj.living.newPublications, new_trial_updates_since_anchor: obj.living.newTrialUpdates, verdict: obj.living.verdict }, generated_at: obj.living.generated, topic: obj.living.topic }); if (lv) b.living = lv; }
    if (typeof obj.thresholds === "string") b.thresholds = obj.thresholds;
    if (obj.appraisal && typeof obj.appraisal === "object") E.APPRAISAL.forEach(function (d) { if (["yes", "partly", "no"].indexOf(obj.appraisal[d.id]) >= 0) b.appraisal[d.id] = obj.appraisal[d.id]; });
    if (obj.votes && typeof obj.votes === "object") Object.keys(obj.votes).forEach(function (m) { var r = E.merge(b.votes, m, obj.votes[m]); b.votes = r.votes; });
    if (obj.rec && typeof obj.rec === "object") { Object.keys(b.rec).forEach(function (k) { if (typeof obj.rec[k] === "string") b.rec[k] = obj.rec[k]; }); if (b.rec.type && !E.recOf(b.rec.type)) b.rec.type = ""; }
    return b;
  }
  function fillOptions(sel, options, blank) { sel.textContent = ""; sel.appendChild(el("option", { value: "", text: blank })); options.forEach(function (o) { sel.appendChild(el("option", { value: o.v, text: o.label })); }); }
  function buildCriteria() {
    var tb = $("t-cr").tBodies[0]; tb.textContent = "";
    E.CRITERIA.forEach(function (c) {
      var sel = el("select", { id: "j-" + c.id }); fillOptions(sel, c.options, "Not judged"); sel.setAttribute("aria-label", c.label + " judgement");
      var ev = el("textarea", { id: "e-" + c.id }); ev.setAttribute("aria-label", c.label + " evidence");
      var co = el("textarea", { id: "c-" + c.id }); co.setAttribute("aria-label", c.label + " additional considerations");
      sel.addEventListener("change", function () { state.criteria[c.id].judgement = sel.value; changed(); });
      ev.addEventListener("input", function () { state.criteria[c.id].evidence = ev.value; changed(true); });
      co.addEventListener("input", function () { state.criteria[c.id].considerations = co.value; changed(true); });
      tb.appendChild(el("tr", {}, [el("td", {}, [el("strong", { text: c.label }), el("div", { className: "hint", text: c.q })]), el("td", {}, [sel]), el("td", { id: "v-" + c.id }), el("td", {}, [ev]), el("td", {}, [co])]));
    });
  }
  function renderOutcomes() {
    var tb = $("t-out").tBodies[0]; tb.textContent = "";
    state.outcomes.forEach(function (x, i) {
      function inp(k, type, label) { var n = el("input", { type: type || "text", value: x[k] }); n.setAttribute("aria-label", label); n.addEventListener("input", function () { x[k] = n.value; changed(true); showOut(i); }); return n; }
      function sel(k, opts, label) { var n = el("select", {}); opts.forEach(function (o) { n.appendChild(el("option", { value: o[0], text: o[1] })); }); n.value = x[k] || ""; n.setAttribute("aria-label", label); n.addEventListener("change", function () { x[k] = n.value; changed(true); showOut(i); }); return n; }
      var rm = el("button", { type: "button", className: "sec", text: "Remove" }); rm.addEventListener("click", function () { state.outcomes.splice(i, 1); renderOutcomes(); changed(); });
      tb.appendChild(el("tr", {}, [el("td", {}, [inp("outcome", "text", "Outcome name")]), el("td", {}, [sel("kind", [["", "Choose"], ["benefit", "Good (more is better)"], ["harm", "Bad (fewer is better)"]], "Event is")]), el("td", {}, [sel("effectType", [["", "Choose"], ["RR", "RR"], ["OR", "OR"], ["HR", "HR"]], "Ratio type")]),
        el("td", {}, [inp("effect", "text", "Effect")]), el("td", {}, [inp("ciLo", "text", "CI low")]), el("td", {}, [inp("ciHi", "text", "CI high")]), el("td", {}, [inp("baseline", "text", "Baseline per 1000")]), el("td", {}, [sel("importance", [["", "Not rated"], ["9", "9 critical"], ["8", "8 critical"], ["7", "7 critical"], ["6", "6 important"], ["5", "5 important"], ["4", "4 important"], ["3", "3 limited"], ["2", "2 limited"], ["1", "1 limited"]], "Importance for decisions, 1 to 9")]), el("td", { id: "o-res-" + i }), el("td", {}, [rm])]));
      showOut(i);
    });
  }
  function showOut(i) { var c = $("o-res-" + i); if (c) c.textContent = E.outcomeLine(state.outcomes[i]); }
  function renderVotes() {
    E.CRITERIA.forEach(function (c) {
      var t = E.tally(state.votes, c.id, state.threshold), cell = $("v-" + c.id); if (!cell) return;
      cell.textContent = t.n ? Object.keys(t.counts).map(function (k) { return E.optOf(c.id, k).label + " " + t.counts[k]; }).join("; ") + " (" + (t.agreed ? "agreed" : "not agreed") + ")" : "";
    });
    var ms = Object.keys(state.votes); $("v-members").textContent = ms.length ? "Votes from " + ms.length + " member(s): " + ms.join(", ") + "." : "No votes yet.";
  }
  function renderRec() {
    var sg = E.suggest(state), box = $("suggest"); box.textContent = "";
    box.appendChild(el("strong", { text: "Prompt, not a decision. " }));
    box.appendChild(document.createTextNode(sg.rec ? "For these judgements the usual choice is: " + E.recOf(sg.rec).label.toLowerCase() + ". " + sg.rule : sg.rule));
    var w = E.wording(state), p = $("r-word"); p.hidden = !w; p.textContent = w;
    var ck = $("checks"); ck.textContent = ""; var list = E.check(state);
    if (!list.length) ck.appendChild(el("div", { className: "ok", text: "No open points." }));
    list.forEach(function (c) { ck.appendChild(el("div", { className: c.level === "warn" ? "warn" : "ok", text: c.text })); });
  }
  function renderExtras() {
    var pl = $("plain"); pl.textContent = ""; E.plainSummary(state).forEach(function (t) { pl.appendChild(el("li", { text: t })); });
    var rt = $("t-refs").tBodies[0]; rt.textContent = "";
    state.refs.forEach(function (r, i) { var rm = el("button", { type: "button", className: "sec", text: "Remove" }); rm.addEventListener("click", function () { var hit = E.removeRef(state, i); paint(); save(); $("in-msg").textContent = "Reference removed; later numbers and their citations moved down by one." + (hit ? " " + hit + " citation(s) of it now read [reference removed]." : ""); });
      rt.appendChild(el("tr", {}, [el("td", { text: "[R" + (i + 1) + "]" }), el("td", { text: r.text }), el("td", {}, [rm])])); });
  }
  function changed(typing) { save(); renderVotes(); renderRec(); renderExtras(); }
  function renderPanel() {
    var cb = $("t-coi").tBodies[0]; cb.textContent = "";
    state.coi.forEach(function (r, i) {
      var st = el("select", {}); E.COI_STATUS.forEach(function (o) { st.appendChild(el("option", { value: o[0], text: o[1] })); }); st.value = r.status; st.setAttribute("aria-label", "Declaration for " + r.member);
      st.addEventListener("change", function () { r.status = st.value; changed(); });
      var dt = el("input", { type: "text", value: r.detail, maxLength: 2000 }); dt.setAttribute("aria-label", "Interests of " + r.member); dt.addEventListener("input", function () { r.detail = dt.value; changed(true); });
      var mg = el("input", { type: "text", value: r.managed, maxLength: 2000 }); mg.setAttribute("aria-label", "How managed for " + r.member); mg.addEventListener("input", function () { r.managed = mg.value; changed(true); });
      var rm = el("button", { type: "button", className: "sec", text: "Remove" }); rm.addEventListener("click", function () { state.coi.splice(i, 1); renderPanel(); changed(); });
      cb.appendChild(el("tr", {}, [el("td", { text: r.member }), el("td", {}, [st]), el("td", {}, [dt]), el("td", {}, [mg]), el("td", {}, [rm])]));
    });
    var lb = $("t-log").tBodies[0]; lb.textContent = "";
    state.comments.forEach(function (c, i) {
      var rm = el("button", { type: "button", className: "sec", text: "Remove" }); rm.addEventListener("click", function () { state.comments.splice(i, 1); renderPanel(); changed(); });
      lb.appendChild(el("tr", {}, [el("td", { text: c.date }), el("td", { text: c.who }), el("td", { text: c.about }), el("td", { text: c.text }), el("td", {}, [rm])]));
    });
  }
  function paint() {
    ["title", "population", "intervention", "comparator", "setting", "perspective"].forEach(function (k) { $("f-" + k).value = state[k]; });
    E.CRITERIA.forEach(function (c) { $("j-" + c.id).value = state.criteria[c.id].judgement; $("e-" + c.id).value = state.criteria[c.id].evidence; $("c-" + c.id).value = state.criteria[c.id].considerations; });
    $("f-thresholds").value = state.thresholds; E.APPRAISAL.forEach(function (d) { $("ap-" + d.id).value = state.appraisal[d.id] || ""; });
    $("f-thr").value = Math.round(state.threshold * 100); $("r-type").value = state.rec.type;
    ["rationale", "paradigmatic", "conditions", "implementation", "monitoring", "research"].forEach(function (k) { $("r-" + k).value = state.rec[k]; });
    var ad = state.adapt; $("ad-mode").value = ad.mode; ["source", "sourceRec", "reasons", "changes"].forEach(function (k) { $("ad-" + k).value = ad[k]; }); E.ADAPT_ITEMS.forEach(function (i) { $("adc-" + i[0]).checked = ad.changed[i[0]] === true; });
    renderOutcomes(); renderPanel(); renderVotes(); renderRec(); renderExtras();
  }
  function download(name, mime, text) { var a = el("a", { href: URL.createObjectURL(new Blob([text], { type: mime })), download: name }); document.body.appendChild(a); a.click(); a.remove(); }
  // adds a line below what is there already; never replaces text the panel wrote
  function add(id, text) { var c = state.criteria[id]; if (text && c.evidence.split("\n").indexOf(text) < 0) c.evidence = (c.evidence.trim() ? c.evidence.replace(/\s+$/, "") + "\n" : "") + text; }
  function slug() { return (state.title || "etd").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "etd"; }
  function readFile(inp, cb, max) { var f = inp.files && inp.files[0]; if (!f) return; if (f.size > (max || 2e6)) { $("in-msg").textContent = "That file is over " + (max || 2e6) / 1e6 + " MB; not read."; inp.value = ""; return; } var r = new FileReader(); r.onload = function () { try { cb(JSON.parse(r.result)); } catch (e) { $("in-msg").textContent = "That file is not valid JSON."; } inp.value = ""; }; r.readAsText(f); }
  function initExtras() {
    var m = $("ad-mode"); E.ADAPT_MODES.forEach(function (o) { m.appendChild(el("option", { value: o[0], text: o[1] })); });
    m.addEventListener("change", function () { state.adapt.mode = m.value; changed(); });
    ["source", "sourceRec", "reasons", "changes"].forEach(function (k) { $("ad-" + k).addEventListener("input", function () { state.adapt[k] = $("ad-" + k).value.slice(0, 2000); changed(true); }); });
    var box = $("ad-items"); E.ADAPT_ITEMS.forEach(function (i) { var cb = el("input", { type: "checkbox", id: "adc-" + i[0] }); cb.addEventListener("change", function () { if (cb.checked) state.adapt.changed[i[0]] = true; else delete state.adapt.changed[i[0]]; changed(); }); box.appendChild(el("label", { className: "chk" }, [cb, document.createTextNode(" " + i[1])])); });
    $("btn-refs").addEventListener("click", function () { var lines = $("in-refs").value.split(/\r?\n/).map(function (t) { return t.trim(); }).filter(Boolean); var room = 200 - state.refs.length; lines.slice(0, room).forEach(function (t) { state.refs.push({ text: t.slice(0, 500) }); }); $("in-refs").value = ""; $("in-msg").textContent = lines.length + " reference line(s) read" + (lines.length > room ? "; " + (lines.length - room) + " left out (limit 200)" : "") + ". Cite one as [R1] in any judgement or the recommendation."; renderExtras(); changed(); });
  }
  function init() {
    initExtras();
    fillOptions($("r-type"), E.REC_TYPES.map(function (r) { return { v: r.v, label: r.label }; }), "Not chosen yet");
    buildCriteria();
    var ab = $("t-ap").tBodies[0];
    E.APPRAISAL.forEach(function (d) { var sel = el("select", { id: "ap-" + d.id }); E.APPRAISAL_OPTS.forEach(function (o) { sel.appendChild(el("option", { value: o[0], text: o[1] })); }); sel.setAttribute("aria-label", d.label);
      sel.addEventListener("change", function () { if (sel.value) state.appraisal[d.id] = sel.value; else delete state.appraisal[d.id]; changed(); });
      ab.appendChild(el("tr", {}, [el("td", {}, [el("strong", { text: d.label }), el("div", { className: "hint", text: d.q })]), el("td", {}, [sel])])); });
    $("btn-coi").addEventListener("click", function () { var n = $("coi-name").value.trim(); if (E.badName(n)) { $("in-msg").textContent = "That member name cannot be used; choose another."; return; } if (state.coi.some(function (r) { return r.member === n; })) { $("in-msg").textContent = n + " already has a row."; return; } if (state.coi.length >= 100) return; state.coi.push({ member: n, status: "", detail: "", managed: "" }); $("coi-name").value = ""; renderPanel(); changed(); });
    var aboutSel = $("log-about"); aboutSel.appendChild(el("option", { value: "recommendation", text: "Recommendation" })); E.CRITERIA.forEach(function (c) { aboutSel.appendChild(el("option", { value: c.label, text: c.label })); });
    $("btn-log").addEventListener("click", function () { var t = $("log-text").value.trim(); if (!t || state.comments.length >= 300) return; state.comments.push({ who: $("log-who").value.trim().slice(0, 80), about: aboutSel.value, text: t.slice(0, 2000), date: new Date().toISOString().slice(0, 10) }); $("log-text").value = ""; renderPanel(); changed(); });
    $("in-eos").addEventListener("change", function () { readFile($("in-eos"), function (o) { var l = E.fromEvidenceOs(o); if (!l) { $("in-msg").textContent = "That is not an EvidenceOS report (schema evidenceos.report.*)."; return; } state.living = l; $("in-msg").textContent = "Evidence watch loaded."; changed(); }); });
    $("btn-eos-clear").addEventListener("click", function () { state.living = null; changed(); });
    $("f-thresholds").addEventListener("input", function () { state.thresholds = $("f-thresholds").value; changed(true); });
    ["title", "population", "intervention", "comparator", "setting", "perspective"].forEach(function (k) { $("f-" + k).addEventListener("input", function () { state[k] = $("f-" + k).value; changed(true); }); });
    $("r-type").addEventListener("change", function () { state.rec.type = $("r-type").value; changed(); });
    ["rationale", "paradigmatic", "conditions", "implementation", "monitoring", "research"].forEach(function (k) { $("r-" + k).addEventListener("input", function () { state.rec[k] = $("r-" + k).value; changed(true); }); });
    $("f-thr").addEventListener("input", function () { var v = parseFloat($("f-thr").value); if (v > 0 && v <= 100) { state.threshold = v / 100; changed(); } });
    $("btn-addout").addEventListener("click", function () { state.outcomes.push({ outcome: "", kind: "", effectType: "", effect: "", ciLo: "", ciHi: "", baseline: "", importance: "" }); renderOutcomes(); changed(); });
    $("in-sof").addEventListener("change", function () { readFile($("in-sof"), function (o) { sofSnap = o; var r = E.fromSof(o, 0), s = $("sof-outcome"); s.textContent = ""; r.outcomes.forEach(function (n, i) { s.appendChild(el("option", { value: String(i), text: n || "Outcome " + (i + 1) })); }); $("in-msg").textContent = r.outcomes.length ? "Loaded " + r.outcomes.length + " outcome(s). Pick one and press Use this outcome." : "No outcomes found in that file."; }); });
    $("btn-sof").addEventListener("click", function () {
      if (!sofSnap) { $("in-msg").textContent = "Load a SoF file first."; return; }
      var i = parseInt($("sof-outcome").value, 10) || 0, r = E.fromSof(sofSnap, i), x = sofSnap.outcomes[i] || {};
      add("desirable", r.evidence);
      // one outcome's rating is not the overall certainty (GRADE takes the lowest among the critical outcomes), so it goes in as evidence
      if (r.certainty) add("certainty", (S(x.outcome) || "Outcome " + (i + 1)) + ": " + E.optOf("certainty", r.certainty).label.toLowerCase());
      if (["RR", "OR", "HR"].indexOf(x.effectType) >= 0) state.outcomes.push({ outcome: S(x.outcome), kind: "", effectType: x.effectType, effect: S(x.effect), ciLo: S(x.ciLo), ciHi: S(x.ciHi), baseline: "" });
      $("in-msg").textContent = "Copied the effect into the evidence column" + (r.certainty ? " and its certainty rating beside the certainty criterion" : "") + ". Set 'Event is' and the baseline risk in section 3; if this outcome is a harm, move the text to Undesirable effects."; paint(); save();
    });
    $("btn-load-pooled").addEventListener("click", function () {
      var list = (window.MaPooled && window.MaPooled.read && window.MaPooled.read()) || [];
      if (!list.length) { $("in-msg").textContent = "No pooled result is waiting. Open this page from Analyse my data, or use the pooled-result button on a pooling page."; return; }
      var r = E.fromPooled(list, state.outcomes); state.outcomes = r.outcomes;
      r.texts.forEach(function (t) { add("desirable", t); });
      try { window.MaPooled.clear(); } catch (e) {}
      $("in-msg").textContent = "Loaded " + r.added + " new outcome row(s)" + (r.updated ? ", updated " + r.updated + " with new numbers" : "") + (r.texts.length ? " and wrote " + r.texts.length + " result(s) into the Desirable effects evidence; move any that is a harm to Undesirable effects" : "") + "." + (r.left ? " " + r.left + " could not be loaded (no usable numbers, or more than 50 outcomes)." : "") + " Say whether each event is good or bad, and enter a baseline risk. Judgements are yours."; paint(); save();
    });
    $("in-magic").addEventListener("change", function () { readFile($("in-magic"), function (o) {
      var r = E.fromMagicapp(o); if (!r || !r.picos.length) { $("in-msg").textContent = "No PICOs found. Load the full published guideline JSON of a MAGICapp guideline (sections with picos)."; magicPicos = []; return; }
      magicPicos = r.picos; magicAsked = -1; var s = $("magic-pico"); s.textContent = ""; r.picos.forEach(function (p, i) { s.appendChild(el("option", { value: String(i), text: (i + 1) + ". " + (p.label || "PICO") })); });
      $("in-msg").textContent = "Found " + r.picos.length + " PICO(s). Pick one and press Import this PICO. Check the guideline's own licence before reusing its text."; }, 5e7); });
    $("btn-magic").addEventListener("click", function () {
      var pi = parseInt($("magic-pico").value, 10), p = magicPicos[pi]; if (!p) { $("in-msg").textContent = "Load a MAGICapp file first."; return; }
      // numbers of one PICO under the question of another would be read as the wrong comparison
      var other = E.otherQuestion(state, p);
      if (other.length && magicAsked !== pi) { magicAsked = pi; $("in-msg").textContent = "Nothing imported yet: the " + other.join(", ") + " on this page is worded differently from this PICO (" + p.label + "). If it is the same question, press Import this PICO again. If not, use Clear everything, or empty those boxes and remove the outcomes first."; return; }
      magicAsked = -1;
      var filled = [];
      [["population", "population"], ["intervention", "intervention"], ["comparator", "comparator"], ["setting", "setting"]].forEach(function (k) { if (!state[k[0]].trim() && p[k[1]]) { state[k[0]] = p[k[1]]; filled.push(k[0]); } });
      var m = E.mergeMagic(state.outcomes, p.rows); state.outcomes = m.outcomes;
      p.rows.forEach(function (r) { add("desirable", r.note + " (MAGICapp)."); }); p.texts.forEach(function (t) { add("desirable", t + " (MAGICapp)."); });
      if (p.lowestCritical) add("certainty", "Lowest certainty among the critical outcomes of this MAGICapp PICO: " + p.lowestCritical + (p.criticalUnrated ? " (" + p.criticalUnrated + " critical outcome(s) have no rating in the file)" : "") + ". A prompt only: the overall judgement is the panel's.");
      $("in-msg").textContent = "Imported " + m.added + " new outcome row(s)" + (m.updated ? ", updated " + m.updated : "") + (m.left ? ", left out " + m.left + " (more than 50 outcomes)" : "") + (p.rows.length || p.texts.length ? "; certainty ratings are in the Desirable effects evidence, move those of harms to Undesirable effects" : "") + (filled.length ? "; filled " + filled.join(", ") + " (only empty boxes are filled)" : "") + ". Whether each event is good or bad, and any baseline risk not given, is for you to set. Recommendations are not imported."; paint(); save();
    });
    $("btn-hta-load").addEventListener("click", function () {
      var raw = null; try { raw = JSON.parse(localStorage.getItem("hta-handoff-v1")); } catch (e) {}
      var h = raw && raw._schema === "hta-handoff-v1" && raw.handoff && typeof raw.handoff === "object" ? raw.handoff : null;
      if (!h) { $("in-msg").textContent = "No saved result from the HTA pooled-model page in this browser. Run the model there first, or paste its hand-off below."; return; }
      $("in-hta").value = JSON.stringify(h, null, 2);
      if (!state.intervention.trim() && typeof h.intervention === "string" && h.intervention !== "Intervention") state.intervention = h.intervention.slice(0, 200);
      if (!state.comparator.trim() && typeof h.comparator === "string" && h.comparator !== "Comparator") state.comparator = h.comparator.slice(0, 200);
      $("btn-hta").click();
    });
    $("btn-hta").addEventListener("click", function () {
      var o; try { o = JSON.parse($("in-hta").value); } catch (e) { $("in-msg").textContent = "That is not valid JSON."; return; }
      var r = E.fromHta(o); if (!r.evidence && !r.resources) { $("in-msg").textContent = "No usable fields found."; return; }
      state.hta = E.keepHta(o);
      add("costeff", r.evidence); if (r.resources) add("resources", r.resources);
      $("in-msg").textContent = "Copied into the cost-effectiveness and resources evidence. Judgements are yours to set."; paint(); save();
    });
    $("btn-vsheet").addEventListener("click", function () {
      var name = $("v-name").value.trim(); if (!name) { $("v-name").focus(); return; }
      if (E.badName(name)) { $("in-msg").textContent = "That member name cannot be used; choose another."; return; }
      activeMember = name;
      var mine = (state.votes[name] || {}), tb = $("t-vs").tBodies[0]; tb.textContent = ""; $("v-sheet").hidden = false;
      E.CRITERIA.forEach(function (c) { var s = el("select", {}); fillOptions(s, c.options, "No vote"); s.value = mine[c.id] || ""; s.setAttribute("aria-label", c.label + " vote");
        s.addEventListener("change", function () { var r = E.merge(state.votes, name, {}); state.votes = r.votes; if (!state.votes[name]) return; if (s.value) state.votes[name][c.id] = s.value; else delete state.votes[name][c.id]; changed(); });
        tb.appendChild(el("tr", {}, [el("td", { text: c.label }), el("td", {}, [s])])); });
    });
    $("v-name").addEventListener("input", function () { activeMember = ""; $("v-sheet").hidden = true; });
    $("btn-vexport").addEventListener("click", function () { var name = activeMember; if (!name) { $("in-msg").textContent = "Press Fill my votes for this name first."; return; } download("votes-" + name.replace(/[^A-Za-z0-9]+/g, "-") + ".json", "application/json", JSON.stringify({ _schema: "etd-votes-v1", member: name, votes: state.votes[name] || {} }, null, 2)); });
    $("v-import").addEventListener("change", function () { readFile($("v-import"), function (o) { var r = E.merge(state.votes, o && o.member, o && o.votes); if (!r.taken) { $("in-msg").textContent = "No votes found in that file."; return; } state.votes = r.votes; changed(); $("in-msg").textContent = "Took " + r.taken + " vote(s) from " + o.member + "."; }); });
    $("b-md").addEventListener("click", function () { download("etd-" + slug() + ".md", "text/markdown", E.toMarkdown(state)); });
    $("b-doc").addEventListener("click", function () { download("etd-" + slug() + ".doc", "application/msword", "<html><head><meta charset=\"utf-8\"><title>EtD</title></head><body>" + E.toHtml(state) + "</body></html>"); });
    $("b-json").addEventListener("click", function () { download("etd-" + slug() + ".json", "application/json", JSON.stringify(state, null, 2)); });
    $("b-print").addEventListener("click", function () { window.print(); });
    $("b-load").addEventListener("change", function () { readFile($("b-load"), function (o) {
      if (!o || o._schema !== "etd-v1") { $("in-msg").textContent = $("b-msg").textContent = "That file was not saved by this page; nothing was changed."; return; }
      state = load(o); paint(); save(); $("b-msg").textContent = "Loaded."; }); });
    $("b-clear").addEventListener("click", function () { if (window.confirm("Clear everything on this page?")) { state = E.blank(); paint(); save(); } });
    try { var s = localStorage.getItem(KEY); if (s) state = load(JSON.parse(s)); } catch (e) {}
    paint();
    window._almEtdState = function () { return state; };
  }
  init();
})();
