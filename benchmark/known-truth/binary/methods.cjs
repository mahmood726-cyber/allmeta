// The allmeta engines scored in Part 1. Each returns { est, lo, hi } on the log odds ratio scale, or throws.
'use strict';
const path = require('path'), S = (f) => require(path.join(__dirname, '../../../shared', f));
const MA = S('ma-core.js'), GL = S('rare-events-glmm.js'), BB = S('beta-binomial-ma.js'), GM = S('gmeta-exact.js'), EO = S('exact-optimal.js'), PS = S('prior-sensitivity.js');
const P = S('analysis-plan.js'), A = S('analyse-my-data.js'), PW = S('analysis-plan-pairwise.js');
const Z = 1.959963984540054;
// metafor escalc(measure="OR") defaults: add 1/2 to every cell of a study with a zero cell (to = "only0"), double-zero kept.
function escalc(rows) {
  const y = [], v = [];
  for (const r of rows) { let a = r.e1, b = r.n1 - r.e1, c = r.e0, d = r.n0 - r.e0; if (a === 0 || b === 0 || c === 0 || d === 0) { a += .5; b += .5; c += .5; d += .5; } y.push(Math.log(a * d / (b * c))); v.push(1 / a + 1 / b + 1 / c + 1 / d); }
  return { y, v };
}
const iv = (o) => (rows) => { const e = escalc(rows), f = MA.pool(e.y, e.v, o); return { est: f.mu, lo: f.ciLo, hi: f.ciHi, tau2: f.tau2 }; };
const cells = (rows) => ({ measure: 'OR', cell: (role) => rows.map((r) => ({ ev1: r.e1, n1: r.n1, ev0: r.e0, n0: r.n0 })[role]) });
const mh = (m) => (rows) => { const f = PW.mh(cells(rows), m); return { est: f.mu, lo: f.lo, hi: f.hi }; };
const glRows = (rows) => rows.map((r, i) => ({ label: 'S' + (i + 1), events_T: r.e1, n_T: r.n1, events_C: r.e0, n_C: r.n0 }));
function pick(f, names) { for (const n of names) if (f && f[n] != null) return f[n]; return undefined; }
const glmm = (model) => (rows) => { const f = GL.fitModel(model, glRows(rows)); if (f.ok === false) throw new Error(f.error || 'not ok'); return shape(f); };
function shape(f) { // tolerant of the engines' field names; checked against one data set in selftest.cjs
  const est = pick(f, ['theta', 'mu', 'est']), se = pick(f, ['se_theta', 'se']);
  let lo = pick(f, ['ciLo', 'ci_lb', 'lo', 'lower']), hi = pick(f, ['ciHi', 'ci_ub', 'hi', 'upper']);
  if (lo == null && se != null) { lo = est - Z * se; hi = est + Z * se; }
  return { est, lo, hi, tau2: pick(f, ['tau2']), raw: f };
}
function planTable(rows) { return 'study,events_treatment,n_treatment,events_control,n_control\n' + rows.map((r, i) => `S${i + 1},${r.e1},${r.n1},${r.e0},${r.n0}`).join('\n') + '\n'; }
// allmeta's suggested analysis: the plan as proposed, effect measure set to the odds ratio (the quantity simulated).
function suggested(rows) {
  const table = A.parseTable(planTable(rows)), det = A.detect(table), plan = P.propose(P.design(table, det, 'OR'));
  const out = P.run(plan, table, det), r = out.results.find((x) => x.id === plan.primary);
  if (!r) throw new Error('no primary result'); if (r.error) throw new Error(r.error);
  const e = r.est && r.est[0]; if (!e) throw new Error('primary gave no estimate');
  return { est: e.mu, lo: e.lo, hi: e.hi, primary: plan.primary, warn: (r.warn || []).length };
}
const METHODS = {
  iv_reml_wald: iv({ method: 'REML', knha: false }),
  iv_reml_hk: iv({ method: 'REML', knha: true }),
  mh: mh('mh'), peto: mh('peto'),
  glmm_umfs: glmm('UM.FS'), glmm_umrs: glmm('UM.RS'), glmm_cmal: glmm('CM.AL'), glmm_cmel: glmm('CM.EL'),
  betabin: (rows) => { const f = BB.fit(glRows(rows)); if (f.ok === false) throw new Error(f.error || 'not ok'); return shape(f); },
  gmeta_exact1: (rows) => { const f = GM.exact1(rows.map((r) => r.e1), rows.map((r) => r.n1), rows.map((r) => r.e0), rows.map((r) => r.n0)); return { est: f.mean, lo: f.ci[0], hi: f.ci[1] }; },
  exact_optimal: (rows) => { const f = EO.fit(rows.map((r) => ({ x: r.e1, n: r.n1, y: r.e0, m: r.n0 })), { measure: 'OR' }); return { est: f.median, lo: f.ci[0], hi: f.ci[1], raw: f }; },
  bayes_hn05: (rows) => { const e = escalc(rows), f = PS.fit(e.y, e.v, { family: 'halfNormal', scale: 0.5 }); if (!f.ok) throw new Error(f.error); return { est: f.mean, lo: f.lo, hi: f.hi }; },
  suggested,
};

// R-equivalent arms (meta::metabin(sm = "OR") defaults, meta 8.3-0), written here so that all repetitions can be scored;
// they are used only where they reproduce real R on the first 100 repetitions of the cell (see summarise.cjs).
// Defaults: method = "MH", incr = 0.5 for studies with a zero cell (method.incr = "only0"), double-zero studies left out,
// MH.exact = FALSE (the correction also enters the Mantel-Haenszel sums), random effects = inverse variance with REML.
function metabinPrep(rows) {
  const y = [], v = [], T = [];
  for (const r of rows) { let a = r.e1, b = r.n1 - r.e1, c = r.e0, d = r.n0 - r.e0; if ((a === 0 && c === 0) || (b === 0 && d === 0)) continue;
    if (a === 0 || b === 0 || c === 0 || d === 0) { a += .5; b += .5; c += .5; d += .5; } y.push(Math.log(a * d / (b * c))); v.push(1 / a + 1 / b + 1 / c + 1 / d); T.push([a, b, c, d]); }
  if (!y.length) throw new Error('no study with events');
  return { y, v, T };
}
function metabinCommon(rows) {
  const { T } = metabinPrep(rows); let R = 0, S = 0, PR = 0, PSQR = 0, QS = 0;
  for (const [a, b, c, d] of T) { const n = a + b + c + d, r = a * d / n, s = b * c / n, p = (a + d) / n, q = (b + c) / n; R += r; S += s; PR += p * r; PSQR += p * s + q * r; QS += q * s; }
  const est = Math.log(R / S), se = Math.sqrt(PR / (2 * R * R) + PSQR / (2 * R * S) + QS / (2 * S * S));
  if (!isFinite(est) || !isFinite(se)) throw new Error('not estimable'); return { est, lo: est - Z * se, hi: est + Z * se };
}
const metabinRandom = (knha) => (rows) => { const { y, v } = metabinPrep(rows), f = MA.pool(y, v, { method: 'REML', knha }); return { est: f.mu, lo: f.ciLo, hi: f.ciHi }; };
const EMU = { emu_metabin_common: metabinCommon, emu_metabin_random: metabinRandom(false), emu_metabin_random_hk: metabinRandom(true) };
Object.assign(METHODS, EMU);
const SLOW = { emu_metabin_common: true, emu_metabin_random: true, emu_metabin_random_hk: true, gmeta_exact1: true }; // run in a separate, smaller pass (0.6 s a dataset)
module.exports = { METHODS, SLOW, escalc, planTable };
