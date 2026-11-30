(function (root) {
  "use strict";
  function validate(studies) {
    var refused = [];
    studies.forEach(function (st) {
      var reason = st.framework !== "RoB2" ? "only RoB2 is supported" : /[,\r\n]/.test(st.label) ? "label contains a CSV delimiter" : "";
      if (reason) refused.push(st.label + " [" + st.id + "]: " + reason);
    });
    return refused;
  }
  var api = { validate: validate };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobTraffic = api;
})(typeof window !== "undefined" ? window : globalThis);
