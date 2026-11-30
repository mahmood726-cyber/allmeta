(function (root) {
  "use strict";
  function answer(st, id, q, value, RC) {
          st.answers[id][q] = value;
          // re-run the Sterne judge for that domain from edited answers
          var domDef = RC.ROB2_DOMAINS.filter(function (x) { return x.id === id; })[0];
          st.suggestion.verdicts[id] = domDef.judge(st.answers[id]);
          st.suggestion.verdicts.overall = RC.overallRoB2(st.suggestion.verdicts);
          // editing signalling answers clears any prior override so the new suggestion shows
          if (st.override) delete st.override[id];
          if (st.confirmed) st.confirmed[id] = false;
    st.suggestion.support[id] = "";
    st.suggestion.cues[id] = "Reviewer-edited answers; no source excerpt attached";
    delete st.suggestion.confidence[id];
  }
  var api = { answer: answer };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RobEdit = api;
})(typeof window !== "undefined" ? window : globalThis);
