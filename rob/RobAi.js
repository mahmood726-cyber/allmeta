(function (root) {
  "use strict";
  function applyAi(studies, arr, RC) {
    if (!Array.isArray(arr) || !arr.length) throw new Error("Expected a non-empty assessment array.");
    var next = JSON.parse(JSON.stringify(studies)), seen = new Set();
    arr.forEach(function (o, index) {
      var where = "AI row " + (index + 1) + " (" + (o && o.id || "missing ID") + "): ";
      function refuse(message) { throw new Error(where + message); }
      if (!o || typeof o.id !== "string" || seen.has(o.id)) refuse("missing or duplicate study ID");
      seen.add(o.id);
      var matches = next.filter(function (s) { return s.id === o.id; });
      if (matches.length !== 1) refuse("study ID must match exactly one record");
      var st = matches[0];
      if (o.framework !== st.framework) refuse("framework mismatch");
      var allowed = st.framework === "RoB2" ? ["low", "some", "high"] : ["low", "moderate", "serious", "critical"];
      if (!o.domains || Array.isArray(o.domains) || typeof o.domains !== "object" || !Object.keys(o.domains).length) refuse("domains must be a non-empty object");
      Object.keys(o.domains).forEach(function (id) {
        var j = o.domains[id];
        if (!st.domains.some(function (d) { return d.id === id; })) refuse("unknown domain " + id);
        if (!j || allowed.indexOf(j.judgment) < 0) refuse("invalid rating for " + id);
        if (j.sentence !== undefined && typeof j.sentence !== "string") refuse("invalid support for " + id);
        st.suggestion.verdicts[id] = j.judgment;
        st.suggestion.support[id] = j.sentence || "";
        st.suggestion.cues[id] = "AI suggestion; source not verified";
        delete st.suggestion.confidence[id];
        delete st.override[id];
        st.confirmed[id] = false;
      });
      var ratings = st.suggestion.verdicts;
      if (st.framework === "RoB2") ratings.overall = RC.overallRoB2(ratings);
      else {
        var order = ["low", "moderate", "serious", "critical"];
        ratings.overall = order[Math.max.apply(null, st.domains.map(function (d) { return order.indexOf(ratings[d.id]); }))];
      }
    });
    return next;
  }
  var api = { applyAi: applyAi };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobAi = api;
})(typeof window !== "undefined" ? window : globalThis);
