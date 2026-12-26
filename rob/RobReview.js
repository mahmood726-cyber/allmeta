(function (root) {
  "use strict";
  function pending(studies) {
    if (!studies.length) return ["No studies"];
    var missing = [];
    studies.forEach(function (st) {
      st.domains.forEach(function (d) {
        if (!st.confirmed || st.confirmed[d.id] !== true) missing.push(st.label + " [" + st.id + "] / " + d.id + " " + d.name);
      });
    });
    return missing;
  }
  function allConfirmed(st) { return st.domains.length > 0 && pending([st]).length === 0; }
  var api = { pending: pending, allConfirmed: allConfirmed };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobReview = api;
})(typeof window !== "undefined" ? window : globalThis);
