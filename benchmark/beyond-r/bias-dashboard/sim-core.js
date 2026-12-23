// Runs INSIDE the publication-bias page (window.__almPubBiasEngine, AlmSelModel). Seeded; returns per-replication p-values.
// Data: k studies, true effect theta, between-study sd tau, SE = sqrt(4/n), n ~ U(30, 300) (SE about 0.07 to 0.37).
// bias = false: every study is published (null). bias = 'small-study': true effect rises with SE by gamma (theta + gamma*se; the Egger/PET
// alternative, no selection). bias = 'selection': a study is published with probability 1 if its one-sided z > 1.96 in the
// positive direction and with probability pns otherwise; studies are generated until k are published.
window.__simCell = function (spec) {
  var E = window.__almPubBiasEngine, SM = window.AlmSelModel;
  var s = spec.seed >>> 0; function rnd() { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function norm() { var u = 1 - rnd(), v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  var out = [], t0 = Date.now();
  for (var rep = 0; rep < spec.reps; rep++) {
    var rows = [];
    while (rows.length < spec.k) {
      var n = 30 + rnd() * 270, se = Math.sqrt(4 / n), te = spec.theta + (spec.bias === 'small-study' ? spec.gamma * se : 0) + spec.tau * norm() + se * norm();
      if (spec.bias !== 'selection' || te / se > 1.96 || rnd() < spec.pns) rows.push({ te: te, se: se });
    }
    var p = [NaN, NaN, NaN, NaN], k0 = NaN;
    try { p[0] = E.eggerGeneric(rows).p; } catch (e) {}
    try { p[1] = E.beggMazumdar(rows).p; } catch (e) {}
    try { var th = E.thompsonSharp(rows); if (!th.refused) p[2] = th.p; } catch (e) {}
    try { var sel = SM.fit(rows.map(function (r) { return r.te; }), rows.map(function (r) { return r.se * r.se; }), { steps: [0.025], method: 'REML' }); if (sel && isFinite(sel.LRTp)) p[3] = sel.LRTp; } catch (e) {}
    try { k0 = E.trimFill(rows).k0; } catch (e) {}
    out.push(p.concat([k0]));
  }
  return { rows: out, ms: Date.now() - t0 };
};
