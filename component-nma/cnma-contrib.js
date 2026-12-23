/* component-nma: how much each comparison and study contributes to a component effect.
 *
 * Method: Yang et al., Evidence contributions in component network meta-analysis from the shortest-path approach,
 * BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02766-8. Written from the paper, not from the authors' code.
 *   beta = Ha y, Ha = (X'WX)^-1 X'W. Row s of Ha gives the flow |h_j| of comparison j towards component s, and its
 *   sign the direction. A pseudo-path is a set of directed comparisons with coefficients b >= 0 and sum b_j e_j = the
 *   unit vector of s: every other component cancels. Paths are taken shortest first, each carries
 *   phi = min f_j / b_j, and comparison j receives phi b_j / sum(b).
 *
 * What is added to the paper:
 *   1. The paper searches paths of up to kmax = 4 comparisons and spreads what is left in proportion to the remaining
 *      flows. That step is not needed. The remaining flow is always a non-negative combination of longer pseudo-paths:
 *      it satisfies E f = c * unit(s), and it holds no cycle, because h_j = w_j x_j'v with v = (X'WX)^-1 unit(s), so
 *      every directed e_j has e_j'v > 0 and no non-negative combination of them can be zero. The longer paths are
 *      peeled off exactly, so the flows sum to 1 and the flow-weighted path estimates give beta itself.
 *   2. The same comparison entered in opposite directions is merged after orienting it (the paper merges equal rows).
 *   3. The greedy choice depends on the order of equally short paths (the paper's own limitation). Comparisons are put
 *      in one fixed order, so the entry order of the data does not matter, and orderRange() recomputes the
 *      contributions under random orders and reports the observed range.
 */
(function (g) {
  'use strict';
  const fail = (m) => { throw new Error(m); };
  const EPS = 1e-10;

  // The b with sum b_j cols_j = target, or null when the columns are dependent or the target is out of reach.
  function solveTall(cols, target) {
    const k = cols.length, p = target.length;
    const M = Array.from({ length: p }, (_, i) => [...cols.map((c) => c[i]), target[i]]);
    let r = 0;
    for (let j = 0; j < k; j++) {
      let q = r;
      for (let i = r + 1; i < p; i++) if (Math.abs(M[i][j]) > Math.abs(M[q][j])) q = i;
      if (r >= p || Math.abs(M[q][j]) < 1e-9) return null;
      [M[r], M[q]] = [M[q], M[r]];
      for (let i = 0; i < p; i++) if (i !== r && M[i][j] !== 0) {
        const f = M[i][j] / M[r][j];
        for (let c = j; c <= k; c++) M[i][c] -= f * M[r][c];
      }
      r++;
    }
    for (let i = r; i < p; i++) if (Math.abs(M[i][k]) > 1e-9) return null;
    return cols.map((_, j) => M[j][k] / M[j][j]);
  }

  // A non-zero z with sum z_j cols_j = 0, or null when the columns are independent.
  function nullVector(cols) {
    const k = cols.length, p = cols[0].length, M = Array.from({ length: p }, (_, i) => cols.map((c) => c[i]));
    const pivots = [];
    let r = 0;
    for (let j = 0; j < k; j++) {
      let q = -1, best = 1e-9;
      for (let i = r; i < p; i++) if (Math.abs(M[i][j]) > best) { best = Math.abs(M[i][j]); q = i; }
      if (q < 0) {
        const z = Array(k).fill(0);
        z[j] = 1;
        pivots.forEach((c, i) => { z[c] = -M[i][j] / M[i][c]; });
        return z;
      }
      [M[r], M[q]] = [M[q], M[r]];
      for (let i = 0; i < p; i++) if (i !== r && M[i][j] !== 0) {
        const f = M[i][j] / M[r][j];
        for (let c = j; c < k; c++) M[i][c] -= f * M[r][c];
      }
      pivots.push(j);
      r++;
    }
    return null;
  }

  // Directed, merged comparisons with positive flow towards the target component.
  function edgesFor(X, h, y) {
    const map = new Map(), top = Math.max(...h.map(Math.abs));
    X.forEach((x, j) => {
      if (!(Math.abs(h[j]) > 1e-12 * top)) return;
      const d = h[j] > 0 ? 1 : -1, e = x.map((v) => (v === 0 ? 0 : d * v)), key = e.join(',');
      if (!map.has(key)) map.set(key, { e, flow: 0, sum: 0, rows: [] });
      const E = map.get(key), f = Math.abs(h[j]);
      E.flow += f; E.sum += f * d * y[j]; E.rows.push({ j, flow: f });
    });
    return [...map.values()].map((E) => ({ e: E.e, flow: E.flow, est: E.sum / E.flow, rows: E.rows }));
  }

  function decompose(edges, s, options) {
    const o = Object.assign({ kmax: 4, complete: true, tol: EPS }, options);
    const p = edges.length ? edges[0].e.length : 0, m = edges.length;
    const f = edges.map((E) => E.flow), alive = f.map((v) => v > o.tol);
    const unit = Array.from({ length: p }, (_, c) => (c === s ? 1 : 0));
    const paths = [];
    const take = (idx, b, stage) => {
      const phi = Math.min(...idx.map((i, q) => f[i] / b[q]));
      idx.forEach((i, q) => { f[i] -= phi * b[q]; if (f[i] <= o.tol) { f[i] = 0; alive[i] = false; } });
      paths.push({ idx: idx.slice(), b: b.slice(), phi, stage, est: idx.reduce((a, i, q) => a + b[q] * edges[i].est, 0) });
    };
    // In a pseudo-path every other component occurs with both signs or not at all: a bit test that skips most subsets.
    const bits = p <= 30, S = bits ? 1 << s : 0;
    const mask = (sign) => edges.map((E) => (bits ? E.e.reduce((a, v, c) => (v * sign > 0 ? a | (1 << c) : a), 0) : 0));
    const pos = mask(1), neg = mask(-1), sel = [];
    const search = (start, left, P, N) => {
      if (left === 0) {
        if (bits && (((P ^ N) & ~S) !== 0 || !(P & S))) return;
        const b = solveTall(sel.map((i) => edges[i].e), unit);
        if (b && b.every((v) => v > 1e-9)) take(sel, b, 'short');
        return;
      }
      for (let i = start; i <= m - left; i++) {
        if (!alive[i]) continue;
        sel.push(i);
        search(i + 1, left - 1, P | pos[i], N | neg[i]);
        sel.pop();
        if (sel.some((q) => !alive[q])) return;
      }
    };
    for (let k = 1; k <= Math.min(o.kmax, p, m); k++) search(0, k, 0, 0);
    const assignedShort = paths.reduce((a, q) => a + q.phi, 0);
    for (let guard = 0; o.complete && guard <= m; guard++) {
      let idx = alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
      const c = idx.reduce((a, i) => a + f[i] * edges[i].e[s], 0);
      if (!idx.length || !(c > o.tol)) break;
      let b = idx.map((i) => f[i] / c);
      // Walk to a vertex: along a null direction, the way that lowers sum(b), until one comparison drops out.
      for (;;) {
        let z = nullVector(idx.map((i) => edges[i].e));
        if (!z) break;
        if (z.reduce((a, v) => a + v, 0) < -1e-9) z = z.map((v) => -v);
        let t = Infinity, out = -1;
        z.forEach((v, q) => { if (v > 1e-12 && b[q] / v < t) { t = b[q] / v; out = q; } });
        if (out < 0) fail('Internal error: a cycle in the evidence flow.');
        b = b.map((v, q) => v - t * z[q]);
        const keep = b.map((v, q) => q !== out && v > 1e-12);
        idx = idx.filter((_, q) => keep[q]);
        b = b.filter((_, q) => keep[q]);
      }
      const exact = solveTall(idx.map((i) => edges[i].e), unit);
      if (!exact || exact.some((v) => !(v > 0))) break;
      take(idx, exact, 'long');
    }
    const prop = Array(m).fill(0);
    for (const q of paths) {
      const tot = q.b.reduce((a, v) => a + v, 0);
      q.idx.forEach((i, r) => { prop[i] += q.phi * q.b[r] / tot; });
    }
    return { paths, prop, assigned: paths.reduce((a, q) => a + q.phi, 0), assignedShort, left: f };
  }

  // mulberry32, so that the reported range is the same on every run
  function prng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function orderRange(edges, s, options) {
    const o = Object.assign({ orders: 50, seed: 1 }, options), m = edges.length, rnd = prng(o.seed);
    const lo = Array(m).fill(Infinity), hi = Array(m).fill(-Infinity);
    for (let r = 0; r <= o.orders; r++) {
      const ord = Array.from({ length: m }, (_, i) => i);
      if (r) for (let i = m - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ord[i], ord[j]] = [ord[j], ord[i]]; }
      const d = decompose(ord.map((i) => edges[i]), s, o);
      ord.forEach((i, q) => { lo[i] = Math.min(lo[i], d.prop[q]); hi[i] = Math.max(hi[i], d.prop[q]); });
    }
    return { lo, hi, orders: o.orders };
  }

  // One fixed order (component names sorted within each side, then by code unit), so that the result does not depend
  // on the order in which studies or components were entered, and the R script walks the paths in the same order.
  const orderKey = (e, comps) => [1, -1].map((g1) => comps.filter((_, i) => e[i] * g1 > 0).sort().join('+')).join('|');
  function canonical(edges, comps) {
    return edges.map((E) => ({ E, k: orderKey(E.e, comps) })).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0)).map((q) => q.E);
  }

  const side = (e, comps, off, sign) => comps.filter((_, i) => e[i] * sign > 0).join('+') || off || 'none';
  const edgeLabel = (e, comps, off) => `${side(e, comps, off, 1)} vs ${side(e, comps, off, -1)}`;

  // design = { X, w, y, cov, beta, comps, off, studies }: one row per contrast, w the (reduced) weights of the model
  function contributions(design, component, options) {
    const { X, w, y, cov, beta, comps, off } = design, s = comps.indexOf(component);
    if (s < 0) fail(`"${component}" is not a component of the fitted model.`);
    const h = X.map((x, j) => w[j] * cov[s].reduce((a, v, c) => a + v * x[c], 0));
    const edges = canonical(edgesFor(X, h, y), comps), d = decompose(edges, s, options);
    if (!(options && options.complete === false) && !(Math.abs(d.assigned - 1) < 1e-6)) {
      fail(`The evidence flows of "${component}" sum to ${d.assigned.toPrecision(6)}, not 1: numerical precision lost, contributions not reported.`);
    }
    const labels = edges.map((E) => edgeLabel(E.e, comps, off)), studies = new Map();
    edges.forEach((E, i) => E.rows.forEach((r) => {
      const id = design.studies[r.j];
      studies.set(id, (studies.get(id) || 0) + d.prop[i] * r.flow / E.flow);
    }));
    return {
      component, s, edges, estimate: beta[s], rebuilt: d.paths.reduce((a, q) => a + q.phi * q.est, 0),
      assigned: d.assigned, assignedShort: d.assignedShort,
      comparisons: edges.map((E, i) => ({ label: labels[i], flow: E.flow, est: E.est, contribution: d.prop[i], studies: [...new Set(E.rows.map((r) => design.studies[r.j]))] })),
      paths: d.paths.map((q) => ({ parts: q.idx.map((i, r) => ({ label: labels[i], b: q.b[r], e: edges[i].e })), length: q.idx.length, flow: q.phi, est: q.est, stage: q.stage })),
      studies: [...studies].map(([study, contribution]) => ({ study, contribution })).sort((a, b) => b.contribution - a.contribution),
    };
  }

  const api = { contributions, decompose, orderRange, edgesFor, edgeLabel, solveTall, nullVector };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else g.AlmCnmaContrib = api;
})(typeof window !== 'undefined' ? window : globalThis);
