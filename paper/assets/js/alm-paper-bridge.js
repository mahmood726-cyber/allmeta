/* paper/assets/js/alm-paper-bridge.js — allmeta → Paper Studio bridge.
 *
 * Paper Studio (assets/js/paper-studio.js, ported verbatim from rapidmeta-kit's
 * latest pilot build) reads a host object `window.RapidMeta` with a `.state`.
 * In RapidMeta that state is the whole app; in allmeta we ASSEMBLE the same
 * shape from the cross-tool buses, so the same paper writer runs offline over an
 * allmeta review with NO change to paper-studio.js.
 *
 * Surface paper-studio.js requires (measured): RapidMeta.state, .switchTab,
 * .__paperStudioHooked. State fields it reads: protocol.{pop,int,comp,out,url},
 * pico.{intervention,primaryOutcome}, trials[].{title,authors,year,n,rob},
 * results.{estimate,ciLow,ciHigh,i2,tau2}.
 *
 * Buses consumed:
 *   sr-project-v1  (design app)   → protocol / pico
 *   sr-records-v1  (screen app)   → included trials + PRISMA counts
 *   ma-studies-v1  (MaStudies)    → per-study effect sizes
 *   ma-pooled-v1   (MaPooled)     → the pooled result (estimate/CI/tau2)
 *   AlmMaCore (optional)          → i2/tau2 if the pooled record omits them
 */
(function (global) {
  "use strict";

  function lsGet(key) {
    try {
      if (typeof localStorage === "undefined" || !localStorage) return null;
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  // Consensus screening decision for a record under the sr-records-v1 schema
  // (two fixed reviewers r1/r2 + a `resolved` override; `dup` marks duplicates).
  // Returns { decision: "include"|"exclude"|"maybe"|"", confirmed: bool, reason }.
  function decisionOf(r) {
    if (!r) return { decision: "", confirmed: false, reason: "" };
    var d1 = r.r1 && r.r1.d, d2 = r.r2 && r.r2.d, res = r.resolved;
    var reason = (r.r1 && r.r1.reason) || (r.r2 && r.r2.reason) || "";
    if (res) return { decision: res, confirmed: true, reason: reason };
    if (d1 && d2) {
      if (d1 === d2) return { decision: d1, confirmed: true, reason: reason };
      return { decision: "maybe", confirmed: false, reason: reason }; // unreconciled conflict
    }
    var only = d1 || d2 || "";
    return { decision: only, confirmed: false, reason: reason };
  }
  function includedRecords(recs) {
    return (recs || []).filter(function (r) {
      return r && !r.dup && decisionOf(r).decision === "include";
    });
  }

  // Join key between an sr-records record and an ma-studies-v1 study row. The
  // Extract app writes each study with label = clean(record.title, 80) (see
  // extract/index.html toMaStudy), so the record title's normalized 80-char prefix
  // is the reliable identity link — NOT array position, which silently mismatched
  // per-record effects whenever extraction order/count differed from screening.
  function normKey(s) {
    return String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, 80).toLowerCase();
  }
  function buildStudyIndex(studies) {
    var byLabel = {};
    (studies || []).forEach(function (st, i) {
      if (!st) return;
      var k = normKey(st.label);
      if (k && byLabel[k] == null) byLabel[k] = i; // first wins; collisions are rare
    });
    return byLabel;
  }

  // Several outcomes can be waiting on the pooled bus. The paper's result is the one the writer chose on
  // the page, or the one named like the primary outcome, else the last in the list; `from` says which, so
  // that the page can show it and offer the others. The sending pages leave the name optional, so a result
  // without one is identified, and shown, by its numbers.
  var CHOICE_KEY = "alm-paper-outcome-v1";
  function outcomeKey(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim().toLowerCase(); }
  function resultId(p) { return p.label || "(no name) " + p.pointEstimate.toFixed(2) + " (" + p.ciLo.toFixed(2) + " to " + p.ciHi.toFixed(2) + "), " + p.k + " studies"; }
  function pickPooled(list, primaryOutcome) {
    if (!list.length) return { pooled: null, from: null };
    var chosen = lsGet(CHOICE_KEY), want = outcomeKey(primaryOutcome);
    var named = list.filter(function (p) { return resultId(p) === chosen; });
    if (!named.length && want) named = list.filter(function (p) { return outcomeKey(p.label) === want; });
    var pooled = named.length ? named[named.length - 1] : list[list.length - 1];
    var labels = list.map(resultId).filter(function (id, i, all) { return all.indexOf(id) === i; });
    return { pooled: pooled, from: { label: resultId(pooled), labels: labels } };
  }

  // Optional heterogeneity fill from the per-study effects when the pooled
  // record doesn't carry i2/tau2 (ma-pooled-v1 carries tau2 sometimes, i2 rarely).
  function heterogeneity(studies) {
    if (!global.AlmMaCore || !studies || studies.length < 2) return {};
    try {
      var yi = [], vi = [];
      for (var i = 0; i < studies.length; i++) {
        if (studies[i].est == null || !(studies[i].se > 0)) return {};
        yi.push(studies[i].est); vi.push(studies[i].se * studies[i].se);
      }
      var p = global.AlmMaCore.pool(yi, vi, { method: "REML" });
      return { i2: p.I2 != null ? p.I2 : (p.i2 != null ? p.i2 : null), tau2: p.tau2 != null ? p.tau2 : null };
    } catch (e) { return {}; }
  }

  // The study bus holds whatever was shared last, which need not be the studies behind the pooled
  // result. Its heterogeneity is used only when the number of studies agrees and pooling them (common
  // effect, or random effects with any of the tau² estimators the pages offer) gives the pooled result
  // itself. Lying inside its CI is not enough: two outcomes of the same trials often do.
  function sameAnalysis(pooled, studies) {
    if (!global.AlmMaCore || !studies || studies.length < 2) return false;
    if (pooled.k != null && Number(pooled.k) !== studies.length) return false;
    var num = function (a, b) { return a != null ? Number(a) : b != null ? Number(b) : NaN; };
    var tx = pooled.scale === "ratio" ? Math.log : Number;
    var est = tx(num(pooled.pointEstimate, pooled.estimate));
    var width = tx(num(pooled.ciHi, pooled.ciHigh)) - tx(num(pooled.ciLo, pooled.ciLow));
    if (!isFinite(est) || !(width > 0)) return false;
    var yi = studies.map(function (s) { return s.est; }), vi = studies.map(function (s) { return s.se * s.se; });
    return ["REML", "PM", "DL", "FE", "ML", "HE", "HS", "SJ"].some(function (m) {
      try { return Math.abs(global.AlmMaCore.pool(yi, vi, { method: m }).mu - est) <= 0.005 * width; } catch (e) { return false; }
    });
  }

  function buildState() {
    var proj = lsGet("sr-project-v1") || {};
    var pico = proj.pico || proj.protocol || {};
    var recsEnv = lsGet("sr-records-v1") || {};
    var recs = Array.isArray(recsEnv.records) ? recsEnv.records : [];
    var included = includedRecords(recs);
    var studies = (global.MaStudies && global.MaStudies.read && global.MaStudies.read()) || [];
    var pooledList = (global.MaPooled && global.MaPooled.read && global.MaPooled.read()) || [];
    var picked = pickPooled(pooledList, pico.out || pico.outcome || pico.primaryOutcome), pooled = picked.pooled;

    var studyIdx = buildStudyIndex(studies);
    // Consensus-included records become trials, each carrying its screening status and
    // the full per-record fields the paper writer + transparency appendix need. Per-record
    // extracted effects are matched to ma-studies rows by IDENTITY (record title ==
    // study label, the key the Extract app writes) — NOT by array position, which
    // silently mismatched effects whenever extraction order/count differed from
    // screening. Positional fallback applies ONLY when no label matches at all AND the
    // counts line up exactly (legacy / analysis-only flows), and never fabricates data.
    var anyLabelMatch = false;
    included.forEach(function (r) { if (studyIdx[normKey(r.title)] != null) anyLabelMatch = true; });
    var positionalOk = !anyLabelMatch && included.length === studies.length && studies.length > 0;

    function trialFromRecord(r, inclPos) {
      var dec = decisionOf(r);
      var nct = (r.ids && r.ids.nctid) || r.nct || (function () { var m = String(r.id || "").match(/NCT\d{8}/i); return m ? m[0].toUpperCase() : ""; })();
      var st = null;
      var li = studyIdx[normKey(r.title)];
      if (li != null) st = studies[li];
      else if (positionalOk && inclPos >= 0) st = studies[inclPos] || null;
      var ctUrl = r.ctgovUrl || (nct ? "https://clinicaltrials.gov/study/" + nct : (/clinicaltrials\.gov/i.test(r.url || "") ? r.url : ""));
      return {
        id: nct || r.id || "",
        title: r.title || (st && st.label) || "",
        authors: Array.isArray(r.authors) ? r.authors.join("; ") : (r.authors || ""),
        year: r.year || (st && st.year) || null,
        journal: r.journal || "",
        source: r.source || "",
        status: dec.decision || "screened",
        reason: dec.reason || "",
        screenReview: { confirmed: !!dec.confirmed, decision: dec.decision || "" },
        pmid: r.pmid || "",
        doi: r.doi || "",
        nct: nct,
        abstract: r.abstract || "",
        abstractSource: r.abstractSource || "",
        ctgovUrl: ctUrl,
        sourceUrl: r.url || "",
        n: (r.n != null ? r.n : null),
        rob: (r.rob || (r.r1 && r.r1.rob) || null),
        effect: (st && st.est != null && st.se != null) ? { est: st.est, se: st.se } : null,
        extractMissing: !(st && st.est != null && st.se != null),
        data: { name: r.title || (st && st.label) || "", abstract: r.abstract || "" }
      };
    }

    var trials = included.map(function (r, i) { return trialFromRecord(r, i); });

    // Fall back to ma-studies as trials when no sr-records exist yet (analysis-only flow).
    if (!trials.length && studies.length) {
      trials = studies.map(function (st, i) {
        return {
          id: "", title: st.label || ("Study " + (i + 1)), authors: "", year: st.year || null,
          journal: "", source: "", status: "include", reason: "",
          screenReview: { confirmed: false, decision: "include" },
          pmid: "", doi: "", nct: "", abstract: "", abstractSource: "", ctgovUrl: "", sourceUrl: "",
          n: null, rob: null, effect: { est: st.est, se: st.se }, extractMissing: false,
          data: { name: st.label || ("Study " + (i + 1)), abstract: "" }
        };
      });
    }

    var het = pooled && sameAnalysis(pooled, studies) ? heterogeneity(studies) : {};
    var results = pooled ? {
      estimate: pooled.pointEstimate != null ? pooled.pointEstimate : (pooled.estimate != null ? pooled.estimate : null),
      ciLow: pooled.ciLo != null ? pooled.ciLo : (pooled.ciLow != null ? pooled.ciLow : null),
      ciHigh: pooled.ciHi != null ? pooled.ciHi : (pooled.ciHigh != null ? pooled.ciHigh : null),
      tau2: pooled.tau2 != null ? pooled.tau2 : (het.tau2 != null ? het.tau2 : null),
      i2: pooled.i2 != null ? pooled.i2 : (het.i2 != null ? het.i2 : null),
      // paper-studio.js reads or / lci / uci / n / measureType; keep estimate/ciLow/ciHigh for other consumers.
      or: pooled.pointEstimate != null ? pooled.pointEstimate : (pooled.estimate != null ? pooled.estimate : null),
      lci: pooled.ciLo != null ? pooled.ciLo : (pooled.ciLow != null ? pooled.ciLow : null),
      uci: pooled.ciHi != null ? pooled.ciHi : (pooled.ciHigh != null ? pooled.ciHigh : null),
      n: pooled.nTotal != null ? pooled.nTotal : null,
      measureType: pooled.measure || "",
      measure: pooled.measure || "", scale: pooled.scale || "",
      k: pooled.k != null ? pooled.k : (included.length || studies.length),
      from: picked.from
    } : null;
    // Paper Studio (paper-studio.js autofill, paper-figures.js forest) reads RapidMeta's names: or / lci / uci
    // for the pooled estimate and CI, and isContinuous (else study effects are exponentiated as log ratios).
    // Without them the pooled numbers never reached the paper and MD studies were drawn as exp(MD).
    if (results) {
      results.or = results.estimate; results.lci = results.ciLow; results.uci = results.ciHigh;
      results.isContinuous = pooled.scale !== "ratio";
      if (/^(MD|SMD)$/i.test(results.measure)) results.measureType = results.measure.toUpperCase();
      // A linear scale is not always a mean difference: name the measure for the text and the forest axis.
      // A ratio result is named too, so a label left from an earlier linear run is replaced.
      var M = String(results.measure || "").toUpperCase().replace(/^LOG\s*/, "");
      var LIN = { MD: "mean difference", SMD: "standardised mean difference", RD: "risk difference", ZCOR: "Fisher's z" };
      var LOGN = { OR: "odds ratio", RR: "risk ratio", HR: "hazard ratio", IRR: "incidence rate ratio", ROM: "ratio of means" };
      if (results.isContinuous) results.measureLabel = LIN[M] || (LOGN[M] ? "log " + LOGN[M] : (results.measure || "effect"));
      else results.measureLabel = LOGN[M] || results.measure || "ratio";
      results.effectMeasure = results.measureLabel;
    }

    return {
      protocol: {
        pop: pico.pop || pico.population || "",
        int: pico.int || pico.intervention || "",
        comp: pico.comp || pico.comparator || "",
        out: pico.out || pico.outcome || pico.primaryOutcome || "",
        url: proj.protocolUrl || pico.url || ""
      },
      pico: {
        intervention: pico.int || pico.intervention || "",
        primaryOutcome: pico.out || pico.outcome || pico.primaryOutcome || "",
        population: pico.pop || pico.population || "",
        comparator: pico.comp || pico.comparator || ""
      },
      trials: trials,
      results: results,
      outcomes: [], figures: [], style: {}, studentText: {}, analysis: null,
      search: { count: recs.length, included: included.length },
      activeTab: "paper"
    };
  }

  var RM = global.RapidMeta || {};
  if (!RM.state) RM.state = buildState();
  if (!RM.emLabel) RM.emLabel = function () {
    var r = RM.state && RM.state.results, m = r && r.measure;
    return (m && m !== "MD" && m !== "SMD") ? m : "";
  };
  if (!RM.switchTab) RM.switchTab = function () {};
  if (RM.__paperStudioHooked === undefined) RM.__paperStudioHooked = false;
  RM.chooseOutcome = function (label) {
    try { localStorage.setItem(CHOICE_KEY, JSON.stringify(String(label))); } catch (e) { /* this visit only */ }
    return RM.rebuildStateFromBuses();
  };
  RM.rebuildStateFromBuses = function () { RM.state = buildState(); return RM.state; };
  global.RapidMeta = RM;

  global.AlmPaperBridge = { buildState: buildState, includedRecords: includedRecords };
  if (typeof module !== "undefined" && module.exports) module.exports = global.AlmPaperBridge;
})(typeof window !== "undefined" ? window : globalThis);
