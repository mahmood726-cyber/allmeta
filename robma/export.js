(function (g) {
  "use strict";
  function serialize(text, result, build) {
    if (!result) return null;
    var rows = g.RobmaInput.parse(text);
    if (rows.errors.length || rows.yi.length !== result.k) return null;
    return JSON.stringify({schema:"robma-export-v1", input:text, labels:rows.labels, yi:rows.yi, sei:rows.sei,
      settings:{muSD:1, tauSD:1, modelWeights:[0.25,0.25,0.25,0.25]}, build:build || null, result:result},
      function (key, value) { return typeof value === "number" && !isFinite(value) ? String(value) : value; }, 2);
  }
  g.RobmaExport = {serialize:serialize};
})(typeof window !== "undefined" ? window : globalThis);
