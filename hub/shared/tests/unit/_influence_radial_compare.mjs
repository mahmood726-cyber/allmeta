// Shared by unit/b1-influence-radial.test.mjs (over the committed fixture) and ../_influence_radial_gen.mjs --report
// (over the full R output): every value of metafor's radial() and baujat() that a case carries, paired with the page
// module's value. Keys missing from a case (the fixture keeps per-study arrays only for small k) are skipped.
// Tolerances, relative to max(1, |R|), fixed by the kind of estimator. Closed form (FE, DL, HE, HS, SJ): 1e-9.
// Iterative (REML, ML, PM, EB): metafor stops Fisher scoring / its root search at an absolute change of 1e-12 in tau^2
// while the page solves its own estimating equation, and at the zero boundary metafor stops at ~1e-13 where the page
// gives 0; with x = 1/sqrt(v + tau^2) for within-study variances ~1e-5 that moves coordinates by up to ~1e-6 relative.
// Hence 1e-5 for those (and for Baujat points whose leave-one-out refit R had to redo with default control).
export const TOL = { FE: 1e-9, DL: 1e-9, HE: 1e-9, HS: 1e-9, SJ: 1e-9, REML: 1e-5, ML: 1e-5, PM: 1e-5, EB: 1e-5 };

// Returns { pairs: [[group, what, app, R, tol]], exact: [[what, app, R]] } for one case.
export function compareCase(c, R, rows) {
  const tol = TOL[c.model], pairs = [], exact = [];
  const add = (group, what, a, b, t = tol) => pairs.push([group, what, a, b, t]);
  const arr = (group, what, a, b, t) => {
    exact.push([what + ' length', a.length, b.length]);
    b.forEach((v, i) => add(group, `${what}[${i}]`, a[i], v, t));
  };
  const r = R.radial(rows, { model: c.model, level: c.level });
  for (const k of ['tau2', 'beta', 'ci_lb', 'ci_ub']) add('fit', k, r[k], c[k][0]);
  arr('usr', 'usr', [...r.xlim, ...r.zlim], c.usr);
  exact.push(['R ids are 1..k', c.ids_ok, true], ['R slab is the labels', c.slab_ok, true]);
  exact.push(['ids', r.ids.join(), rows.map((_, i) => i + 1).join()], ['slab', r.slab.join('\u0001'), rows.map((x) => x.label).join('\u0001')]);
  if (c.rx) { arr('radial', 'radial x', r.x, c.rx); arr('radial', 'radial y', r.y, c.ry); }
  const seg = (s, ref, what) => { if (ref) arr('line/band', what, [s.x0, s.z0, s.x1, s.z1], [ref.x0[0], ref.y0[0], ref.x1[0], ref.y1[0]]); };
  seg(r.line, c.line, 'line'); seg(r.band[0], c.band_lo, 'band lower'); seg(r.band[1], c.band_hi, 'band upper');
  const segs = (list, ref, what, group) => {
    const v = list.filter((t) => t.valid);
    if (ref === undefined) return;
    if (ref === null) return exact.push([what + ': R drew none', v.length, 0]);
    for (const [mine, key] of [['x0', 'x0'], ['z0', 'y0'], ['x1', 'x1'], ['z1', 'y1']]) if (ref[key]) arr(group, `${what} ${key}`, v.map((t) => t[mine]), ref[key]);
  };
  segs(r.ticks, c.ticks, 'axis ticks', 'arc ticks'); segs(r.ciTicks, c.ci_ticks, 'CI ticks', 'CI ticks');
  if (c.labels !== undefined) {
    const lv = r.labels.filter((t) => t.valid);
    if (c.labels === null) exact.push(['R wrote no tick label', lv.length, 0]);
    else {
      exact.push(['tick label text', lv.map((t) => t.label).join(' '), c.labels.labels.join(' ')]);
      if (c.labels.x) { arr('arc tick labels', 'label x', lv.map((t) => t.x), c.labels.x); arr('arc tick labels', 'label y', lv.map((t) => t.z), c.labels.y); }
    }
  }
  for (const [mine, ref, what] of [[r.axisArc, c.arc, 'axis arc'], [r.ciArc, c.ci_arc, 'CI arc']]) {
    if (!ref) continue;
    exact.push([what + ' points', mine.length, ref.n]);
    if (ref.x && mine.length) {
      arr('arcs', what + ' x ends', [mine[0].x, mine[mine.length - 1].x], ref.x);
      arr('arcs', what + ' y ends', [mine[0].z, mine[mine.length - 1].z], ref.y);
    }
  }
  if (c.bx) {
    const b = R.baujat(rows, { model: c.model, level: c.level });
    exact.push(['R baujat slab', c.bslab_ok, true], ['page leave-one-out refits that failed', b.failed, 0]);
    arr('baujat', 'baujat x', b.x, c.bx);
    exact.push(['baujat y length', b.y.length, c.by.length]);
    c.by.forEach((v, i) => add('baujat', `baujat y[${i}]`, b.y[i], v, c.filled && c.filled.includes(i + 1) ? 1e-5 : tol));
  }
  return { pairs, exact };
}

// Relative difference as the tolerances use it.
export const relDiff = (a, b) => (b === null ? (Number.isFinite(a) ? Infinity : 0) : Math.abs(a - b) / Math.max(1, Math.abs(b)));
