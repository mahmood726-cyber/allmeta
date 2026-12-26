(function (root) {
  "use strict";
  function apply(st, rob, RC) {
    if (st.framework !== "RoB2" || !rob) return;
    var s = st.suggestion, changed = new Set();
    function set(id, q, value) { s.answers[id][q] = value; changed.add(id); }
    if (rob.allocationConcealment === true) set("D1", "1.2", "PY");
    if (rob.randomized === true) set("D1", "1.1", "PY");
    // Blinding is free text when it comes from the AI route. Only a stated design is a signal:
    // "unknown" or "not reported" must not be read as open-label, nor "not double-blind" as blinded.
    var blinding = typeof rob.blinding === "string" ? rob.blinding.trim() : "";
    // "not double-blind" says only what the trial was not: drop it, then read what is left.
    var stated = blinding.replace(/\b(?:not|no|non)[\s-]+(?:a\s+)?(?:double|triple)(?:[\s-]*(?:or|nor|\/)[\s-]*(?:double|triple))*(?:[\s-]*(?:blind|mask)(?:ed|ing)?)?/gi, " ");
    if (/double|triple/i.test(stated)) {
      set("D2", "2.1", "PN"); set("D2", "2.2", "PN"); set("D4", "4.3", "PN");
    } else if (/^(?:no|none)$|\bopen(?:\b|label)|\bunblind|\bunmask|\bnon[\s-]?(?:blind|mask)|\b(?:not|no)[\s-]+(?:blind|mask)/i.test(stated.trim())) {
      set("D2", "2.1", "PY"); set("D2", "2.2", "PY");
    }
    if (rob.intentionToTreat === true) set("D2", "2.6", "PY");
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
