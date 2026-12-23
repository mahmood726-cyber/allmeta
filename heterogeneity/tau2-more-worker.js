/* Worker for the "Calculate anyway" button of the more-tau2 panel: runs one estimator with a larger work limit off the
 * page's thread, so the page stays responsive. Receives {yi, vi, method, weights, maxWork}, answers {est} or {error}. */
importScripts("../shared/heterogeneity-ci.js", "tau2-ci-panel.js", "tau2-more-panel.js");
self.onmessage = function (m) {
  var j = m.data;
  try { self.postMessage({ est: self.AlmTau2More.estimate(j.yi, j.vi, j.method, { weights: j.weights, maxWork: j.maxWork }) }); }
  catch (e) { self.postMessage({ error: e && e.message ? e.message : String(e) }); }
};
