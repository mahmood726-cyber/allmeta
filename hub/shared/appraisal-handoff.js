/* appraisal-handoff.js — local, versioned hand-off of appraisal judgements
 * from rob2 / robins-i / robins-e to rob-traffic-light, plus per-assessment
 * JSON export / restore on those three pages.
 *
 * Nothing leaves the browser: ratings are kept in localStorage under
 * "appraisal-ratings-v1" as
 *   { schema: "appraisal-ratings-v1",
 *     entries: [ { tool, study, domains: [{id, name, judgement, rating, suggested?}],
 *                  overall: {judgement, rating, suggested?}, savedAt } ] }
 * `judgement` is the page's own label (e.g. "Serious") and is what the
 * traffic-light page receives; `rating` is the coarse category (low | some |
 * high | unclear). Where the reviewer recorded a judgement of their own, that is
 * the judgement and `suggested` keeps what the page had suggested. No judgement
 * algorithm lives here: the pages compute verdicts, this file only carries them.
 */
(function (root) {
  "use strict";
  var KEY = "appraisal-ratings-v1";
  var SCHEMA = "appraisal-ratings-v1";
  var ASSESSMENT_SCHEMA = "appraisal-assessment-v1";
  // page verdict key -> coarse category, kept with each entry.
  var RATING = { low: "low", some: "some", mod: "some", high: "high", ser: "high", crit: "high", ni: "unclear" };
  // Judgement words the traffic-light page reads, by tool. "Not judged" (RoB 2) is drawn as unclear.
  var WORDS = {
    rob2: /^(low|some concerns|high|not judged)$/i,
    "robins-i": /^(low|moderate|serious|critical|no information)$/i,
    "robins-e": /^(low|some concerns|high|very high|no information)$/i
  };
  var TOOL_NAMES = { rob2: "RoB 2", "robins-i": "ROBINS-I", "robins-e": "ROBINS-E" };

  function cleanLabel(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  // Study label goes into a comma-separated line on the traffic-light page, which takes "Smith, primary outcome" as
  // one label unless a later part reads as a rating ("Low, 2018, high"): only such a label gets semicolons.
  function safeLabel(s, isRating) {
    var parts = cleanLabel(s).replace(/^#+\s*/, "").split(/\s*,\s*/);
    return parts.join(parts.slice(1).every(function (x) { return x !== "" && isRating && !isRating(x); }) ? ", " : "; ");
  }
  function word(d) { return /^not judged$/i.test(cleanLabel(d.judgement)) ? "unclear" : cleanLabel(d.judgement).toLowerCase(); }
  function sameKey(a, b) { return a.tool === b.tool && cleanLabel(a.study).toLowerCase() === cleanLabel(b.study).toLowerCase(); }

  function readStore() {
    var raw;
    try { raw = root.localStorage.getItem(KEY); } catch (e) { return { entries: [], error: "browser storage is unavailable" }; }
    if (!raw) return { entries: [] };
    try {
      var p = JSON.parse(raw);
      if (!p || p.schema !== SCHEMA || !Array.isArray(p.entries)) return { entries: [], error: "the stored hand-off is not in the " + SCHEMA + " format" };
      var good = [], bad = 0;
      p.entries.forEach(function (e) { if (validEntry(e)) good.push(e); else bad++; });
      return { entries: good, skipped: bad };
    } catch (e) { return { entries: [], error: "the stored hand-off could not be read" }; }
  }
  function validEntry(e) {
    return !!e && typeof e.tool === "string" && TOOL_NAMES[e.tool] && cleanLabel(e.study) !== "" &&
      Array.isArray(e.domains) && e.domains.length > 0 &&
      e.domains.every(function (d) { return d && typeof d.name === "string" && WORDS[e.tool].test(cleanLabel(d.judgement)); }) &&
      e.overall && WORDS[e.tool].test(cleanLabel(e.overall.judgement));
  }

  function sameJudgements(a, b) {
    var f = function (e) { return JSON.stringify(e.domains.concat([e.overall]).map(function (d) { return [d.id, d.judgement, d.suggested]; })); };
    return f(a) === f(b);
  }

  // Send one assessment. verdicts: {D1: "low", ..., overall: "ser"}; domains: [{id, name}]
  // labels: {key: display label}. Returns {ok, error, message}.
  // Two assessments may carry the same study label (two outcomes, two reviewers). Where one is already there, opts.mode
  // decides: "replace", or "both" (the new one is stored as "Smith 2018 (2)"). Without a mode nothing is stored and
  // {ok: false, conflict: true, existing} asks, unless opts.session (one per page load) sent exactly this one before.
  // suggested: the page's own verdicts where the reviewer recorded other ones (optional).
  function send(tool, study, domains, verdicts, labels, suggested, opts) {
    var s = cleanLabel(study);
    if (!s) return { ok: false, error: "Enter a study label first (for example \"Smith 2018\"); nothing was sent." };
    if (!TOOL_NAMES[tool]) return { ok: false, error: "Unknown tool; nothing was sent." };
    var judged = domains.filter(function (d) { return verdicts[d.id] && verdicts[d.id] !== "ni"; }).length;
    if (!judged) return { ok: false, error: "No domain has a judgement yet; answer the signalling questions first. Nothing was sent." };
    var own = 0;
    function cell(key) {
      var c = { judgement: labels[verdicts[key]] || verdicts[key], rating: RATING[verdicts[key]] || "unclear" };
      if (suggested && suggested[key] !== verdicts[key]) { c.suggested = labels[suggested[key]] || suggested[key]; own++; }
      return c;
    }
    var entry = {
      tool: tool, study: s,
      domains: domains.map(function (d) { var c = cell(d.id); c.id = d.id; c.name = d.name; return c; }),
      overall: cell("overall"),
      savedAt: new Date().toISOString()
    };
    if (tool === "robins-i" || tool === "robins-e") entry.adapted = true;
    var store = readStore();
    opts = opts || {};
    var there = store.entries.filter(function (e) { return sameKey(e, entry); })[0], replaced = false;
    if (opts.session) entry.session = opts.session;
    if (there && opts.mode === "both") {
      var n = 2, taken = function (e) { return sameKey(e, entry); };
      do { entry.study = s + " (" + n + ")"; n++; } while (store.entries.some(taken));
      s = entry.study;
    } else if (there && opts.mode !== "replace") {
      if (opts.session && there.session === opts.session && sameJudgements(there, entry))
        return { ok: true, unchanged: true, entry: there, message: "\"" + s + "\" was already sent with these judgements; nothing was changed. If this is another assessment, give it another label." };
      return { ok: false, conflict: true, existing: there, error: "A " + TOOL_NAMES[tool] + " assessment \"" + there.study + "\" was already sent (overall: " + there.overall.judgement +
        "; this one: " + entry.overall.judgement + "). Nothing was sent yet. Is this a correction of it, or a second assessment?" };
    } else if (there) replaced = true;
    var entries = store.entries.filter(function (e) { return !(replaced && sameKey(e, entry)); });
    entries.push(entry);
    try { root.localStorage.setItem(KEY, JSON.stringify({ schema: SCHEMA, entries: entries })); }
    catch (e) { return { ok: false, error: "Could not save to browser storage; nothing was sent." }; }
    var unjudged = domains.length - judged;
    return { ok: true, replaced: replaced, entry: entry,
      message: (replaced ? "Replaced " : "Sent ") + TOOL_NAMES[tool] + " assessment \"" + s + "\" to the traffic-light page (" +
        judged + " of " + domains.length + " domains judged" + (unjudged ? "; " + unjudged + " shown as unclear" : "") +
        (own ? "; " + own + " differ from the page's suggestion because of your own judgements" : "") + "). Stored in this browser only; open Risk-of-Bias Traffic Light and choose \"Load from appraisal pages\"." };
  }

  function exportAssessment(tool, study, answers, verdicts, labels, own) {
    var out = { schema: ASSESSMENT_SCHEMA, tool: tool, study: cleanLabel(study), exportedAt: new Date().toISOString(), answers: answers, judgements: {} };
    if (tool === "robins-i" || tool === "robins-e") out.adapted = true;
    Object.keys(verdicts).forEach(function (k) { out.judgements[k] = labels[verdicts[k]] || verdicts[k]; });
    if (own && Object.keys(own).length) {
      out.ownJudgements = {};
      Object.keys(own).forEach(function (k) { out.ownJudgements[k] = labels[own[k]] || own[k]; });
    }
    return out;
  }
  // Validate an exported assessment against the page's own question ids.
  function parseAssessment(text, tool, domains, labels) {
    var p;
    try { p = JSON.parse(text); } catch (e) { return { ok: false, error: "Not valid JSON: " + e.message }; }
    if (!p || p.schema !== ASSESSMENT_SCHEMA) return { ok: false, error: "Not an exported appraisal assessment (expected schema " + ASSESSMENT_SCHEMA + ")." };
    if (p.tool !== tool) return { ok: false, error: "This file is a " + (TOOL_NAMES[p.tool] || String(p.tool)) + " assessment, not " + TOOL_NAMES[tool] + "." };
    if (!cleanLabel(p.study)) return { ok: false, error: "The file has no study label." };
    if (!p.answers || typeof p.answers !== "object") return { ok: false, error: "The file has no answers." };
    var ok = { Y: 1, PY: 1, PN: 1, N: 1, NI: 1 }, clean = {}, unknown = 0;
    domains.forEach(function (d) {
      clean[d.id] = {};
      d.questions.forEach(function (q) {
        var v = p.answers[d.id] ? p.answers[d.id][q.id] : null;
        clean[d.id][q.id] = (v != null && ok[v]) ? v : null;
        if (v != null && !ok[v]) unknown++;
      });
    });
    if (unknown) return { ok: false, error: unknown + " answer(s) in the file are not Y, PY, PN, N or NI; nothing was restored." };
    var own = {}, badOwn = 0, given = p.ownJudgements && typeof p.ownJudgements === "object" ? p.ownJudgements : {};
    domains.map(function (d) { return d.id; }).concat(["overall"]).forEach(function (k) {
      if (given[k] == null || !labels) return;
      var key = Object.keys(labels).filter(function (x) { return x !== "ni" && labels[x] === given[k]; })[0];
      if (key) own[k] = key; else badOwn++;
    });
    if (badOwn) return { ok: false, error: badOwn + " of your own judgements in the file are not levels of " + TOOL_NAMES[tool] + "; nothing was restored." };
    return { ok: true, study: cleanLabel(p.study), answers: clean, own: own };
  }

  // ---- traffic-light side --------------------------------------------------
  // Plan what to load for one tool. Returns {ok, tool, header, lines, report, count}.
  // isRating(text, tool): does the traffic-light page read this text as a rating? (needed to keep commas in labels)
  function plan(tool, isRating) {
    var store = readStore();
    if (store.error && !store.entries.length) return { ok: false, report: "Nothing loaded: " + store.error + "." };
    var entries = store.entries;
    if (!entries.length) return { ok: false, report: "Nothing loaded: no assessments have been sent from the RoB 2, ROBINS-I or ROBINS-E pages in this browser." };
    var tools = [];
    entries.slice().reverse().sort(function (a, b) { return a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0; }).forEach(function (e) { if (tools.indexOf(e.tool) < 0) tools.push(e.tool); });
    var use = tool && tools.indexOf(tool) >= 0 ? tool : tools[0];
    var mine = entries.filter(function (e) { return e.tool === use; }).sort(function (a, b) { return a.savedAt < b.savedAt ? -1 : a.savedAt > b.savedAt ? 1 : 0; });
    // keep only entries sharing the first entry's domain layout
    var layout = mine[0].domains.map(function (d) { return d.name; }).join("|");
    var same = mine.filter(function (e) { return e.domains.map(function (d) { return d.name; }).join("|") === layout; });
    var skippedLayout = mine.length - same.length;
    var header = mine[0].domains.map(function (d) { return d.name.replace(/,/g, ";"); }).concat(["Overall"]).join(", ");
    var rating = isRating ? function (x) { return isRating(x, use); } : null;
    var lines = same.map(function (e) {
      return [safeLabel(e.study, rating)].concat(e.domains.concat([e.overall]).map(word)).join(", ");
    });
    var others = tools.filter(function (t) { return t !== use; });
    var report = "Loaded " + same.length + " " + TOOL_NAMES[use] + " assessment" + (same.length === 1 ? "" : "s") + " (" +
      same.map(function (e) { return cleanLabel(e.study); }).join("; ") + ") from the appraisal pages; judgements are shown as sent, with the Overall column as judged on that page." +
      (skippedLayout ? " " + skippedLayout + " with a different domain layout were not loaded." : "") +
      (store.skipped ? " " + store.skipped + " unreadable stored entr" + (store.skipped === 1 ? "y was" : "ies were") + " ignored." : "") +
      (others.length ? " Other tools waiting (not loaded): " + others.map(function (t) { return TOOL_NAMES[t]; }).join(", ") + " \u2014 choose them in the list and load again." : "");
    return { ok: true, tool: use, tools: tools, header: header, lines: lines, report: report, count: same.length };
  }
  function forget() {
    try { root.localStorage.removeItem(KEY); return true; } catch (e) { return false; }
  }
  function toolsAvailable() { return plan().tools || []; }

  root.AppraisalHandoff = {
    KEY: KEY, SCHEMA: SCHEMA, ASSESSMENT_SCHEMA: ASSESSMENT_SCHEMA, TOOL_NAMES: TOOL_NAMES,
    cleanLabel: cleanLabel, readStore: readStore, send: send, exportAssessment: exportAssessment,
    parseAssessment: parseAssessment, plan: plan, forget: forget, toolsAvailable: toolsAvailable
  };

  // ---- assessment-page UI (rob2, robins-i, robins-e) -------------------------
  // cfg: {tool, domains (page DOMAINS), labels, getAnswers(), setAnswers(a), compute(a)->verdicts, evaluate()}
  // and, where the page lets reviewers record their own judgement: getOwn() -> {D1: "high", ...}, setOwn(o),
  // overall(domainVerdicts) -> verdict, used for the overall when only domains were judged by hand.
  // The reviewer's own judgements over the page's suggestions; the overall follows from the domains unless it was set too.
  root.AppraisalHandoff.withOwn = function (domains, suggested, own, overall) {
    var final = {};
    domains.forEach(function (d) { final[d.id] = own[d.id] || suggested[d.id]; });
    final.overall = own.overall || (Object.keys(own).length ? overall(final) : suggested.overall);
    return final;
  };
  var SESSION = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  root.AppraisalHandoff.mount = function (cfg) {
    var anchor = document.getElementById("btn-eval");
    if (!anchor || !anchor.parentNode) return;
    var name = TOOL_NAMES[cfg.tool];
    var box = document.createElement("fieldset");
    box.id = "ah-box";
    box.style.cssText = "margin-top:1rem;border:1px solid var(--border);border-radius:8px;padding:.7rem .9rem";
    box.innerHTML =
      '<legend style="font-size:.85rem;font-weight:600;padding:0 .3rem">Hand off / save this assessment</legend>' +
      '<label style="display:block;font-size:.85rem">Study label (required)<br>' +
      '<input type="text" id="ah-study" autocomplete="off" placeholder="e.g. Smith 2018" style="width:100%;padding:.35rem;margin-top:.2rem;border:1px solid var(--border);border-radius:5px;background:var(--input-bg);color:var(--ink)"></label>' +
      '<div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-top:.6rem">' +
      '<button type="button" id="ah-send" class="primary">Send to traffic-light</button>' +
      '<button type="button" id="ah-export">Export JSON</button>' +
      '<button type="button" id="ah-import">Import JSON</button>' +
      '<input type="file" id="ah-file" accept="application/json,.json" aria-label="Import ' + name + ' assessment JSON" style="display:none"></div>' +
      '<p id="ah-status" role="status" aria-live="polite" style="font-size:.82rem;margin:.6rem 0 0;color:var(--muted)">Sending stores the judgements in this browser only (key ' + KEY + '); nothing is uploaded.</p>';
    box.insertAdjacentHTML("beforeend", '<div id="ah-choice" style="display:none;gap:.5rem;flex-wrap:wrap;margin-top:.5rem">' +
      '<button type="button" id="ah-replace">Replace the one sent before</button><button type="button" id="ah-both">Keep both</button></div>');
    anchor.parentNode.insertBefore(box, anchor.nextSibling);
    var $ = function (id) { return document.getElementById(id); };
    function say(msg, bad) { var s = $("ah-status"); s.textContent = msg; s.style.color = bad ? "var(--high, var(--crit, #912121))" : "var(--ink)"; }
    function current() {
      var a = cfg.getAnswers(), suggested = cfg.compute(a), own = cfg.getOwn ? cfg.getOwn() : {};
      var final = root.AppraisalHandoff.withOwn(cfg.domains, suggested, own, cfg.overall);
      return { answers: a, verdicts: final, suggested: suggested, own: own };
    }
    function ask(on) { $("ah-choice").style.display = on ? "flex" : "none"; }
    function doSend(mode) {
      var c = current();
      cfg.evaluate();
      var r = send(cfg.tool, $("ah-study").value, cfg.domains.map(function (d) { return { id: d.id, name: d.name }; }), c.verdicts, cfg.labels, c.suggested, { mode: mode, session: SESSION });
      ask(!!r.conflict);
      say(r.ok ? r.message : r.error, !r.ok);
      if (r.ok && mode === "both") $("ah-study").value = r.entry.study;
      if (!r.ok && !cleanLabel($("ah-study").value)) $("ah-study").focus();
    }
    $("ah-send").addEventListener("click", function () { doSend(); });
    $("ah-replace").addEventListener("click", function () { doSend("replace"); });
    $("ah-both").addEventListener("click", function () { doSend("both"); });
    $("ah-study").addEventListener("input", function () { ask(false); });
    $("ah-export").addEventListener("click", function () {
      var study = cleanLabel($("ah-study").value);
      if (!study) { say("Enter a study label first; nothing was exported.", true); $("ah-study").focus(); return; }
      var c = current();
      var out = exportAssessment(cfg.tool, study, c.answers, c.verdicts, cfg.labels, c.own);
      var blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = cfg.tool + "-" + (study.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "assessment") + ".json";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      say("Exported " + name + " assessment \"" + study + "\" as " + a.download + ".");
    });
    $("ah-import").addEventListener("click", function () { $("ah-file").click(); });
    $("ah-file").addEventListener("change", function (ev) {
      var f = ev.target.files && ev.target.files[0];
      ev.target.value = "";
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        var p = parseAssessment(String(rd.result), cfg.tool, cfg.domains, cfg.getOwn ? cfg.labels : null);
        if (!p.ok) { say(p.error, true); return; }
        cfg.setAnswers(p.answers);
        if (cfg.setOwn) cfg.setOwn(p.own);
        $("ah-study").value = p.study;
        ask(false);
        cfg.evaluate();
        say("Restored " + name + " assessment \"" + p.study + "\"; judgements were recomputed from the answers" + (Object.keys(p.own).length ? ", and your own judgements were put back." : "."));
      };
      rd.onerror = function () { say("Could not read the file.", true); };
      rd.readAsText(f);
    });
  };
  // shared answer helpers for the radio-button pages
  root.AppraisalHandoff.radioAnswers = function (domains) {
    var out = {};
    domains.forEach(function (d) {
      out[d.id] = {};
      d.questions.forEach(function (q) {
        var c = document.querySelector('input[name="' + d.id + "-" + q.id + '"]:checked');
        out[d.id][q.id] = c ? c.value : null;
      });
    });
    return out;
  };
  root.AppraisalHandoff.setRadioAnswers = function (domains, answers) {
    domains.forEach(function (d) {
      d.questions.forEach(function (q) {
        var v = answers[d.id] ? answers[d.id][q.id] : null;
        var els = document.querySelectorAll('input[name="' + d.id + "-" + q.id + '"]');
        for (var i = 0; i < els.length; i++) els[i].checked = (v != null && els[i].value === v);
      });
    });
  };
})(typeof window !== "undefined" ? window : globalThis);
