/* Dedicated worker for copas-t.js: one message per finished row; terminating it cancels the run. */
'use strict';
importScripts('../shared/dta-glmm.js', 'copas-t.js');
self.onmessage = function (event) {
  var q = event.data, C = self.DtaCopasT;
  try {
    var normal = null, ps = [1].concat(q.ps);
    try { normal = C.fitNormal(q.studies, { c0: q.c0, c1: q.c1, ps: ps, level: q.level, se: false }).rows.map(function (r) { return { p: r.p, sauc: r.converged ? r.summary.sauc : null }; }); }
    catch (e) { normal = []; }
    C.fit(q.studies, { c0: q.c0, c1: q.c1, ps: ps, nAGQ: q.nAGQ, level: q.level, base: q.base, onRow: function (row) {
      var n = normal.filter(function (r) { return r.p === row.p; })[0]; row.normalSauc = n ? n.sauc : null; self.postMessage({ row: row });
    } });
    self.postMessage({ done: true });
  } catch (error) { self.postMessage({ error: error.message }); }
};
