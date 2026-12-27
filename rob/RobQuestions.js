(function (root) {
  "use strict";
    function render(st, idx, d, RC, esc) {
      var domDef = RC.ROB2_DOMAINS.filter(function (x) { return x.id === d.id; })[0];
      if (!domDef) return "";
      var ans = st.answers[d.id] || {};
      var qs = domDef.q.map(function (qid) {
        var prompt = domDef.questions[qid];
        var opts = ["Y", "PY", "PN", "N", "NI"].map(function (v) {
          var ck = ans[qid] === v ? " checked" : "";
          return "<label><input type='radio' name='" + esc(st.id + "-" + d.id) + "-" + qid + "' value='" + v + "' data-act='sq' data-i='" + idx + "' data-d='" + esc(d.id) + "' data-q='" + qid + "'" + ck + "><span>" + v + "</span></label>";
        }).join("");
        return "<fieldset class='q'><legend>" + esc(qid + " " + prompt) + "</legend><div class='opts'>" + opts + "</div></fieldset>";
      }).join("");
      return "<details class='sq' data-panel='" + esc(st.id + "-" + d.id) + "'><summary>Signalling questions (auto-filled &mdash; edit to refine)</summary><p class='hint'>Y: Yes; PY: Probably yes; PN: Probably no; N: No; NI: No information. These answers are independent of imported AI ratings until edited.</p>" + qs + "</details>";
    }
  var api = { render: render };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobQuestions = api;
})(typeof window !== "undefined" ? window : globalThis);
