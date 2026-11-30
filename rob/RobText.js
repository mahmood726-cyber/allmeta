(function (root) {
  "use strict";
  function update(st, text, RC, evidence) {
    var next = Object.assign({}, st, { text: text, override: {}, confirmed: {} });
    next.suggestion = st.framework === "ROBINS-I" ? RC.suggestRobinsI(text) : evidence.combine(RC.suggestRoB2(text));
    if (st.framework === "RoB2") next.answers = JSON.parse(JSON.stringify(next.suggestion.answers));
    return next;
  }
  var api = { update: update };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobText = api;
})(typeof window !== "undefined" ? window : globalThis);
