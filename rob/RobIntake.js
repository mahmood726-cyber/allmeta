(function (root) {
  "use strict";
  function records(recs, existing) {
    var accepted = [], refused = [];
    var seen = new Set(existing.map(function (st) { return st.doi ? "doi:" + st.doi.toLowerCase().trim() : "title:" + st.label.trim(); }));
    recs.forEach(function (r, i) {
      var label = r && typeof r.title === "string" ? r.title.trim() : "";
      function refuse(reason) { refused.push("Extract row " + (i + 1) + " (" + (label || "missing title") + "): " + reason); }
      if (!r || !label || typeof r.design !== "string" || (r.doi != null && typeof r.doi !== "string")) { refuse("invalid title, design or DOI field"); return; }
      var fw = /non[ -]?random|cohort|observational|case[ -]control|registry/i.test(r.design) ? "ROBINS-I" : /randomi[sz]ed|\bRCT\b/i.test(r.design) ? "RoB2" : null;
      if (!fw) { refuse("unsupported design; choose a framework manually"); return; }
      var key = r.doi ? "doi:" + r.doi.toLowerCase().trim() : "title:" + label;
      if (seen.has(key)) { refuse("duplicate identity"); return; }
      var pico = r.pico || {};
      var fields = [r.title,pico.population,pico.intervention,pico.comparator,pico.outcome,r.design];
      if (fields.some(function (s) { return s != null && typeof s !== "string"; })) { refuse("non-text summary field"); return; }
      seen.add(key);
      accepted.push({label:label,text:fields.filter(Boolean).join(". "),framework:fw,doi:r.doi || "",rob:r.rob && typeof r.rob === "object" ? r.rob : {}});
    });
    return {accepted:accepted,refused:refused};
  }
  var api = { records: records };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobIntake = api;
})(typeof window !== "undefined" ? window : globalThis);
