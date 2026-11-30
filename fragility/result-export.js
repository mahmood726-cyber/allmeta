/* Dedicated analysis record; no statistical calculation. */
(function(global) {
  "use strict";
  function build(state, source) {
    if (!state) throw new Error("Compute a valid analysis before export.");
    var copy = JSON.parse(JSON.stringify(state));
    var modified = copy.studies.map(function(s) { return Object.assign({}, s); });
    (copy.page.mods || []).forEach(function(m) {
      modified[m.study - 1][m.arm === "control" ? "e0" : "e1"] += m.dir;
    });
    return { source: source, measure: copy.measure, method: "DL", level: 0.95,
      k: copy.studies.length, N: copy.studies.reduce(function(n,s) { return n+s.n1+s.n0; },0),
      rows: copy.studies.map(function(s,i) { return {id:i+1,label:copy.labels[i],counts:s}; }),
      results: copy.page, modified: modified };
  }
  var api = {build:build};
  if (typeof module !== "undefined" && module.exports) module.exports=api;
  global.FragilityExport=api;
})(typeof window !== "undefined" ? window : globalThis);
