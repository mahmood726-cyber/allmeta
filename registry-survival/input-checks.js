/* registry-survival input checks. The reconstruction engine is vendored verbatim (shared/vendor/registry-ipd,
 * see NOTICE) and is not edited; these checks sit around it and state two behaviours it has. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RegistryInputChecks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  function lastT(a) {
    var m = -Infinity;
    (a.km_points || []).forEach(function (p) { if (p && isFinite(p.t) && p.t > m) m = p.t; });
    return m;
  }
  // Inputs refused: a follow-up maximum earlier than the arm's last posted curve point (the engine puts the
  // tail censoring at follow_up_max, before later events, and the reconstructed curve collapses).
  function refusals(trial) {
    var out = [];
    ((trial && trial.arms) || []).forEach(function (a) {
      if (!a || a.follow_up_max == null) return;
      var m = lastT(a);
      if (isFinite(m) && a.follow_up_max < m)
        out.push("Arm " + (a.label || a.arm_id) + ": follow_up_max (" + a.follow_up_max + ") is earlier than the last curve point (t = " + m +
          "). The engine would place censoring before later events and the reconstructed curve collapses; correct follow_up_max or the curve points.");
    });
    return out;
  }
  // Warnings: the quadratic-programming method does not read number_at_risk and cannot exceed the event count the
  // curve implies, so it can differ from the posted total_events.
  function warnings(trial, result) {
    var out = [];
    if (!result || result.method !== "qp" || !result.arms) return out;
    var parts = [];
    (trial.arms || []).forEach(function (a) {
      var ra = result.arms.filter(function (x) { return x.arm_id === a.arm_id; })[0];
      if (!ra || !ra.ipd) return;
      var ev = ra.ipd.filter(function (r) { return r.status === 1; }).length;
      var bits = [];
      if (a.total_events != null) bits.push("posted " + a.total_events + " events, reconstructed " + ev);
      if (a.number_at_risk && a.number_at_risk.length) bits.push("number-at-risk table not used");
      if (bits.length) parts.push((a.label || a.arm_id) + ": " + bits.join("; "));
    });
    if (parts.length)
      out.push("The quadratic-programming method was selected. It ignores the number-at-risk table and cannot exceed the event count implied by the curve, so it may not reproduce the posted total events (" + parts.join(" | ") + ").");
    return out;
  }
  return { refusals: refusals, warnings: warnings };
});
