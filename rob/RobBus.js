(function (root) {
  "use strict";
  function labels(rows, existing, framework) {
    if (!Array.isArray(rows)) return {accepted:[],refused:["Bus rows must be an array"]};
    if (["RoB2", "ROBINS-I"].indexOf(framework) < 0) throw new Error("Choose a supported framework");
    var accepted = [], refused = [], seen = new Set(existing.map(function (s) { return s.label.trim(); }));
    rows.forEach(function (s, i) {
      var label = s && typeof s.label === "string" ? s.label.trim() : "";
      if (!label || seen.has(label)) { refused.push("Bus row " + (i + 1) + " (" + (label || "missing label") + "): invalid or duplicate label"); return; }
      seen.add(label); accepted.push({label:label, framework:framework});
    });
    return {accepted:accepted,refused:refused};
  }
  var api = { labels: labels };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobBus = api;
})(typeof window !== "undefined" ? window : globalThis);
