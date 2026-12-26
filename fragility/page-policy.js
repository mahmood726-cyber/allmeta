/* Page-local input policy; shared statistical code is unchanged. */
(function (global) {
  "use strict";
  function inputError(errs) {
    return errs.length ? "Not computed: correct " + errs.join(", ") + "; no rows were analysed." : "";
  }
  var api = { inputError: inputError };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.FragilityPagePolicy = api;
})(typeof window !== "undefined" ? window : globalThis);
