/* Shared count-input compatibility policy for the two RR network pages.
 * Arms are distinct, validated treatments with numeric e (events) and n.
 * A single all-event arm has mathematically zero RR sampling variance;
 * reconstructing it from contrast variances can round to either side of zero.
 * Decide this boundary from counts, never from that reconstructed sign.
 */
(function (global) {
  "use strict";
  var reason = "RR studies with three or more arms and exactly one all-event arm are not supported here because netmeta can fail on the zero arm variance";
  function singleAllEvent(arms) {
    return arms.length > 2 && arms.every(function (a) {
      return Number.isFinite(a.e) && Number.isFinite(a.n) && a.n > 0 && a.e >= 0 && a.e <= a.n;
    }) && arms.filter(function (a) { return a.e === a.n; }).length === 1;
  }
  var api = { singleAllEvent: singleAllEvent, reason: reason };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.AlmRrCountPolicy = api;
})(typeof window !== "undefined" ? window : globalThis);
