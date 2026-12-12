(function (global) {
"use strict";
function serialize(input, result) {
  if (!input || !result || !result.ok) throw new Error("Run a successful analysis before exporting.");
  return JSON.stringify({ input: input, result: result, fieldNotes: { valueSE: "standard deviation of simulated total value (divisor N), not the standard error of an estimated mean" } }, null, 2);
}
var api = { serialize: serialize };
if (typeof module !== "undefined" && module.exports) module.exports = api;
global.AlmBRExport = api;
})(typeof window !== "undefined" ? window : globalThis);
