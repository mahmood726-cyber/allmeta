(function (root) {
  "use strict";
  function apply(st, rob, RC) {
    if (st.framework !== "RoB2" || !rob) return;
    var s = st.suggestion, changed = new Set();
    function set(id, q, value) { s.answers[id][q] = value; changed.add(id); }
    if (rob.allocationConcealment === true) set("D1", "1.2", "PY");
    if (rob.randomized === true) set("D1", "1.1", "PY");
    if (typeof rob.blinding === "string" && /double|triple/i.test(rob.blinding)) {
      set("D2", "2.1", "PN"); set("D2", "2.2", "PN"); set("D4", "4.3", "PN");
    } else if (typeof rob.blinding === "string" && /open|none|no/i.test(rob.blinding)) {
      set("D2", "2.1", "PY"); set("D2", "2.2", "PY");
    }
    if (rob.intentionToTreat === true) set("D2", "2.5", "PY");
    changed.forEach(function (id) {
      var d = RC.ROB2_DOMAINS.find(function (d) { return d.id === id; });
      s.verdicts[id] = d.judge(s.answers[id]);
      s.support[id] = ""; s.cues[id] = "Extract signal; check source report"; delete s.confidence[id];
    });
    st.answers = JSON.parse(JSON.stringify(s.answers));
    s.verdicts.overall = RC.overallRoB2(s.verdicts);
  }
  var api = { apply: apply };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobSignals = api;
})(typeof window !== "undefined" ? window : globalThis);
