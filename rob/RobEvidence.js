(function (root) {
  "use strict";
  function combine(s) {
    [["D1", ["sequence", "allocation"]], ["D2", ["performance", "attrition"]]].forEach(function (pair) {
      s.support[pair[0]] = pair[1].map(function (key) { var r = s.raw[key]; return r.sentence ? key + ": " + r.sentence : ""; }).filter(Boolean).join("\n");
      s.cues[pair[0]] = pair[1].map(function (key) { return key + ": " + (s.raw[key].cue || "no cue"); }).join("; ");
    });
    return s;
  }
  function supportText(text) { return text; }
  var api = { combine: combine, supportText: supportText };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobEvidence = api;
})(typeof window !== "undefined" ? window : globalThis);
