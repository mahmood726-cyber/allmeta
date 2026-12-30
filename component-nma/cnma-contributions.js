/* Evidence contributions in component network meta-analysis: which comparisons and studies each component effect rests on.
 *
 * Method: Yang Q, Shen J, Mao Z, Li Z. Evidence contributions in component network meta-analysis from the shortest-path
 * approach. BMC Med Res Methodol 2026, doi:10.1186/s12874-026-02766-8. For component c the row h of
 * Ha = (X'WX)^-1 X'W gives the estimate as h'y. Comparisons are oriented so that h >= 0 (the flow f), and flow is given
 * greedily to pseudo-paths: sets of comparisons with coefficients b > 0 such that sum b_j e_j = c alone, every other
 * component cancelling. A path takes phi = min(f_j / b_j); its share for comparison j is phi b_j / sum(b).
 *
 * Where this differs from the paper's R function, on purpose:
 *  - Nothing is left over. While sum(phi) < 1 the remaining flow satisfies sum f_j e_j = (1 - sum phi) c, so f itself is a
 *    feasible (long) pseudo-path and a vertex of the feasible set always exists; each step empties at least one
 *    comparison, so there are at most as many steps as comparisons. When sum(phi) = 1 the rest f0 has sum f0_j e_j = 0,
 *    and must be 0: h has the smallest sum h_j^2 / w_j among all rows giving c, and taking f0 away would make it smaller.
 *    The paper caps the path length (4) and spreads what remains in proportion to flow.
 *  - Shortest paths are searched exhaustively up to MAX_SEARCH comparisons; beyond that a vertex of the feasible set is
 *    used and marked `shortest: false` (a valid path, not proven the shortest).
 *  - Ties between equally short paths: `flow` (default) takes the one carrying most flow, then label order, so the result
 *    does not depend on the order or direction of the data rows. `input` takes the first in row order, as the paper does.
 *  - A comparison's share is passed on to its studies in proportion to their flow (same sign within a comparison). */
(function (g) {
  'use strict';
  const MAX_SEARCH = 5;        // exhaustive search up to this many comparisons in a path
  const MAX_NODES = 200000;    // search budget per path length
  const REL = 1e-11;           // flow below this fraction of the row's largest entry is round-off
  const fail = (m) => { throw new Error(m); };

  // Solve sum b_j E[set[j]] = t for a set of independent vectors; null if inconsistent or dependent.
  function solveIndependent(E, set, t) {
    const n = t.length, k = set.length;
    const A = t.map((ti, r) => [...set.map((j) => E[j][r]), ti]);
    let row = 0;
    for (let c = 0; c < k; c++) {
      let piv = row;
      for (let r = row + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (row >= n || Math.abs(A[piv][c]) < 1e-9) return null;
      [A[row], A[piv]] = [A[piv], A[row]];
      for (let r = 0; r < n; r++) {
        if (r === row || !A[r][c]) continue;
        const m = A[r][c] / A[row][c];
        for (let q = c; q <= k; q++) A[r][q] -= m * A[row][q];
      }
      row++;
    }
    for (let r = k; r < n; r++) if (Math.abs(A[r][k]) > 1e-9) return null;
    return set.map((_, c) => A[c][k] / A[c][c]);
  }

  // The same, but only when every comparison is really used (b > 0).
  function solveSet(E, set, t) {
    const b = solveIndependent(E, set, t);
    return b && b.every((x) => x > 1e-9) ? b : null;
  }

  // Every pseudo-path of exactly k comparisons. Any path must cancel each component it touches, so the search always
  // adds a comparison that supplies a missing sign; only a set with no missing sign branches on all comparisons.
  function pathsOfLength(E, active, t, k, budget) {
    const n = t.length, seen = new Set(), found = [];
    let complete = true;
    const need = (set) => {
      for (let r = 0; r < n; r++) {
        let pos = false, neg = false;
        for (const j of set) { if (E[j][r] > 0) pos = true; else if (E[j][r] < 0) neg = true; }
        if (t[r] ? !pos : pos !== neg) return { r, sign: t[r] ? 1 : (pos ? -1 : 1) };
      }
      return null;
    };
    const go = (set) => {
      if (budget.left-- <= 0) { complete = false; return; }
      const nd = need(set);
      if (set.length === k) {
        if (!nd) { const b = solveSet(E, set, t); if (b) found.push({ set, b }); }
        return;
      }
      for (const j of active) {
        if (set.includes(j) || (nd && !(E[j][nd.r] * nd.sign > 0))) continue;
        const next = [...set, j].sort((a, b) => a - b), key = next.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        go(next);
        if (!complete) return;
      }
    };
    go([]);
    return { found, complete };
  }

  // A vertex of {b >= 0 : sum b_j e_j = t}: start from the remaining flow (feasible) and remove dependent comparisons.
  function vertexFrom(E, active, flow, t) {
    const total = active.reduce((s, j) => s + flow[j] * E[j].reduce((a, x, r) => a + x * t[r], 0), 0);
    if (!(total > 0)) return null;
    let set = active.slice(), b = set.map((j) => flow[j] / total);
    for (;;) {
      const d = dependency(E, set);
      if (!d) break;
      let step = Infinity;
      const dir = d.some((x) => x > 0) ? d : d.map((x) => -x);
      dir.forEach((x, i) => { if (x > 1e-12) step = Math.min(step, b[i] / x); });
      b = b.map((x, i) => x - step * dir[i]);
      const top = Math.max(...b), keep = b.map((x) => x > 1e-13 * top);
      if (keep.every(Boolean)) keep[b.indexOf(Math.min(...b))] = false;
      set = set.filter((_, i) => keep[i]); b = b.filter((_, i) => keep[i]);
    }
    // A comparison that should have left the set can survive with a coefficient of round-off size; its exact coefficient
    // is then 0 and it is not part of the path.
    const exact = solveIndependent(E, set, t);
    if (!exact || exact.some((x) => x < -1e-9)) return null;
    const used = exact.map((x) => x > 1e-9);
    return { set: set.filter((_, i) => used[i]), b: exact.filter((_, i) => used[i]) };
  }

  // A non-zero combination of the vectors that sums to zero, or null when they are independent.
  function dependency(E, set) {
    const n = E[0].length, k = set.length, A = Array.from({ length: n }, (_, r) => set.map((j) => E[j][r]));
    const pivots = [];
    let row = 0;
    for (let c = 0; c < k; c++) {
      let piv = row;
      for (let r = row + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (row >= n || Math.abs(A[piv][c]) < 1e-9) {
        const d = Array(k).fill(0);
        d[c] = 1;
        pivots.forEach((pc, r) => { d[pc] = -A[r][c] / A[r][pc]; });
        return d;
      }
      [A[row], A[piv]] = [A[piv], A[row]];
      for (let r = 0; r < n; r++) {
        if (r === row || !A[r][c]) continue;
        const m = A[r][c] / A[row][c];
        for (let q = c; q < k; q++) A[r][q] -= m * A[row][q];
      }
      pivots.push(c); row++;
    }
    return null;
  }

  function sideLabel(x, comps, sign, inactive) {
    const s = comps.filter((_, r) => x[r] * sign > 0).map((c, _i) => c);
    return s.length ? s.join('+') : (inactive || 'none');
  }

  // Distinct comparisons in component space for one component, oriented so that every flow is positive.
  function orient(design, h, comps, inactive) {
    const map = new Map();
    design.X.forEach((x, i) => {
      const s = h[i] < 0 ? -1 : 1, e = x.map((v) => (v ? s * v : 0)), id = e.join(',');
      if (!map.has(id)) {
        map.set(id, { e, flow: 0, rows: [], key: sideLabel(e, comps, 1, inactive) + ':' + sideLabel(e, comps, -1, inactive), y: 0 });
      }
      const m = map.get(id), f = Math.abs(h[i]);
      m.flow += f; m.y += f * s * design.rows[i].te;
      m.rows.push({ study: design.rows[i].study, flow: f });
    });
    const list = [...map.values()], top = Math.max(...list.map((m) => m.flow));
    return list.filter((m) => m.flow > REL * top).map((m) => ({ ...m, y: m.y / m.flow }));
  }

  // `rank` (optional) is the order in which `input` takes tied paths; `memo` keeps the path searches of earlier calls on the
  // same comparisons, which do not depend on that order.
  function decompose(edges, t, ties, rank, memo) {
    if (ties === 'flow') edges.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const E = edges.map((m) => m.e), flow = edges.map((m) => m.flow), eps = REL * Math.max(...flow);
    const rk = rank || edges.map((_, j) => j), byRank = (a, b) => rk[a] - rk[b];
    let active = edges.map((_, j) => j), k = 1, given = 0;
    const paths = [];
    while (active.length && 1 - given > 1e-10) {
      let pick = null, shortest = true;
      for (; k <= Math.min(MAX_SEARCH, active.length) && !pick; k++) {
        const id = k + '|' + active.join(','), hit = memo && memo.get(id), got = hit || pathsOfLength(E, active, t, k, { left: MAX_NODES });
        if (memo && !hit) memo.set(id, got);
        const { found, complete } = got;
        if (!complete) shortest = false;
        if (!found.length) continue;
        found.forEach((p) => { p.order = p.set.map((j) => rk[j]).sort((a, b) => a - b); p.phi = Math.min(...p.set.map((j, i) => flow[j] / p.b[i])); });
        // sets are sorted by index, so comparing them item by item gives row order (`input`) or label order (`flow`)
        const lex = (a, b) => { for (let i = 0; i < a.order.length; i++) if (a.order[i] !== b.order[i]) return a.order[i] - b.order[i]; return 0; };
        const best = Math.max(...found.map((p) => p.phi));
        const pool = ties === 'flow' ? found.filter((p) => p.phi >= best * (1 - 1e-9)) : found;
        pick = { ...pool.reduce((a, b) => (lex(b, a) < 0 ? b : a)) };
        break;                         // the next path cannot be shorter, but may be as long as this one
      }
      if (!pick) {
        pick = vertexFrom(E, active.slice().sort(byRank), flow, t);
        if (!pick) break;
        shortest = false;
        pick.phi = Math.min(...pick.set.map((j, i) => flow[j] / pick.b[i]));
      }
      pick.set.forEach((j, i) => { flow[j] -= pick.phi * pick.b[i]; });
      const left = active.filter((j) => flow[j] > eps);
      if (left.length === active.length) fail('Contribution step made no progress (numerical precision).');
      active = left;
      given += pick.phi;
      paths.push({ set: pick.set, coefficients: pick.b, flow: pick.phi, shortest });
    }
    return { paths, unassigned: Math.max(0, 1 - given) };
  }

  // Oriented comparisons with their flow, and the target vector, for component number c.
  function flows(res, model, c) {
    const design = res.design;
    if (!design) fail('The fit carries no design; refit the network.');
    const cov = design.cov[model], w = design.weights[model];
    const h = design.X.map((x, i) => w[i] * x.reduce((s, v, a) => (v ? s + v * cov[c][a] : s), 0));
    return { edges: orient(design, h, res.comps, res.inactive), t: res.comps.map((_, i) => (i === c ? 1 : 0)) };
  }

  function shares(paths, n) {
    const share = Array(n).fill(0);
    for (const p of paths) {
      const tot = p.coefficients.reduce((a, b) => a + b, 0);
      p.set.forEach((j, i) => { share[j] += p.flow * p.coefficients[i] / tot; });
    }
    return share;
  }

  // mulberry32: the same orders on every run
  function prng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Equally short paths can be taken in more than one order. Lowest and highest share of every comparison over the default
  // result and `orders` random orders, for all components or for `component` only.
  function orderRange(res, options) {
    const opts = options || {}, model = opts.model === 'common' ? 'common' : 'random', orders = opts.orders || 50;
    const list = res.comps.map((component, c) => ({ component, c })).filter((x) => opts.component === undefined || x.component === opts.component);
    return list.map(({ component, c }) => {
      const { edges, t } = flows(res, model, c), rnd = prng(opts.seed || 1), memo = new Map();
      const first = decompose(edges, t, 'flow', null, memo);      // also puts the comparisons in label order
      const lo = shares(first.paths, edges.length), hi = lo.slice();
      for (let k = 0; k < orders; k++) {
        const rank = edges.map((_, i) => i);
        for (let i = rank.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rank[i], rank[j]] = [rank[j], rank[i]]; }
        shares(decompose(edges, t, 'input', rank, memo).paths, edges.length).forEach((x, j) => { lo[j] = Math.min(lo[j], x); hi[j] = Math.max(hi[j], x); });
      }
      const share = new Map(edges.map((e, j) => [e.key, [lo[j], hi[j]]]));
      return { component, orders, share };
    });
  }

  function contributions(res, options) {
    const opts = options || {}, model = opts.model === 'common' ? 'common' : 'random', ties = opts.ties === 'input' ? 'input' : 'flow';
    return res.comps.map((component, c) => {
      const { edges, t } = flows(res, model, c);
      const { paths, unassigned } = decompose(edges, t, ties), share = shares(paths, edges.length);
      const out = paths.map((p) => {
        return { comparisons: p.set.map((j) => edges[j].key), coefficients: p.coefficients, length: p.set.length, flow: p.flow,
          estimate: p.set.reduce((s, j, i) => s + p.coefficients[i] * edges[j].y, 0), shortest: p.shortest };
      });
      const studies = new Map();
      edges.forEach((e, j) => e.rows.forEach((r) => studies.set(r.study, (studies.get(r.study) || 0) + share[j] * r.flow / e.flow)));
      return { component, paths: out, unassigned, notProven: out.filter((p) => !p.shortest).reduce((s, p) => s + p.flow, 0),
        direct: out.filter((p) => p.length === 1).reduce((s, p) => s + p.flow, 0),
        edges: edges.map((e, j) => ({ key: e.key, flow: e.flow, estimate: e.y, contribution: share[j] })).sort((a, b) => b.contribution - a.contribution),
        studies: [...studies].map(([study, contribution]) => ({ study, contribution })).sort((a, b) => b.contribution - a.contribution) };
    });
  }

  const q = (s) => { s = String(s); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function csv(all, model, ranges) {
    const lines = ['model,component,type,item,share,estimate,coefficients,shortest,lowest_share,highest_share'];
    for (const c of all) {
      const rg = (ranges || []).find((x) => x.component === c.component);
      for (const e of c.edges) lines.push([model, q(c.component), 'comparison', q(e.key), e.contribution, e.estimate, '', '', ...(rg ? rg.share.get(e.key) : ['', ''])].join(','));
      for (const e of c.studies) lines.push([model, q(c.component), 'study', q(e.study), e.contribution, '', '', '', '', ''].join(','));
      for (const p of c.paths) lines.push([model, q(c.component), 'path', q(p.comparisons.join(' & ')), p.flow, p.estimate, p.coefficients.join(' '), p.shortest ? 'yes' : 'not proven', '', ''].join(','));
    }
    return lines.join('\n') + '\n';
  }

  const rStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  // R script that refits the network with netmeta and checks every path of the page against that fit.
  function rCode(rows, res, all, model) {
    const vec = (xs) => 'c(' + xs.join(', ') + ')';
    const flat = [];
    all.forEach((c) => c.paths.forEach((p, i) => p.comparisons.forEach((k, j) => {
      const at = k.indexOf(':');
      flat.push([c.component, i + 1, p.flow, k.slice(0, at), k.slice(at + 1), p.coefficients[j]]);
    })));
    const extra = res.tauPreset !== null ? `, tau.preset = ${res.tauPreset}` : '';
    return [
      '# Evidence contributions in component NMA (Yang et al. 2026, doi:10.1186/s12874-026-02766-8), as on the Ahmadmeta',
      '# component-nma page. netmeta fits the network; the paths found by the page are then checked against that fit.',
      'library(netmeta)',
      'd <- data.frame(',
      '  studlab = ' + vec(rows.map((r) => rStr(r.study))) + ',',
      '  treat1 = ' + vec(rows.map((r) => rStr(r.t1))) + ',',
      '  treat2 = ' + vec(rows.map((r) => rStr(r.t2))) + ',',
      '  TE = ' + vec(rows.map((r) => r.te)) + ',',
      '  seTE = ' + vec(rows.map((r) => r.se)) + ')',
      `fit <- discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = ${res.inactive ? rStr(res.inactive) : 'NULL'}${extra})`,
      `est <- fit$Comp.${model}; se <- fit$seTE.adj.${model}`,
      'X <- fit$X.matrix; W <- diag(1 / se^2)',
      'H <- MASS::ginv(t(X) %*% W %*% X) %*% t(X) %*% W   # estimate = H %*% TE',
      'rownames(H) <- colnames(X); names(est) <- fit$comps',
      '# one line per comparison in a path: component, path number, path flow, side 1, side 2, coefficient',
      'paths <- data.frame(',
      '  component = ' + vec(flat.map((f) => rStr(f[0]))) + ',',
      '  path = ' + vec(flat.map((f) => f[1])) + ',',
      '  flow = ' + vec(flat.map((f) => f[2])) + ',',
      '  side1 = ' + vec(flat.map((f) => rStr(f[3]))) + ',',
      '  side2 = ' + vec(flat.map((f) => rStr(f[4]))) + ',',
      '  coefficient = ' + vec(flat.map((f) => f[5])) + ')',
      'side <- function(s) as.numeric(colnames(X) %in% strsplit(s, "+", fixed = TRUE)[[1]])',
      'V <- do.call(rbind, Map(function(a, b) side(a) - side(b), paths$side1, paths$side2))',
      'key <- function(m) apply(round(m, 6) + 0, 1, paste, collapse = ",")',
      'check <- do.call(rbind, lapply(colnames(X), function(cc) {',
      '  s <- ifelse(H[cc, ] < 0, -1, 1); k <- key(X * s)',
      '  flow <- tapply(abs(H[cc, ]), k, sum); y <- tapply(abs(H[cc, ]) * s * fit$TE, k, sum) / flow',
      '  i <- paths$component == cc; pv <- V[i, , drop = FALSE]; b <- paths$coefficient[i]; f <- paths$flow[i]; id <- paths$path[i]',
      '  target <- as.numeric(colnames(X) == cc)',
      '  isolates <- max(abs(rowsum(pv * b, id) - matrix(target, length(unique(id)), ncol(X), byrow = TRUE)))',
      '  used <- tapply(b * f, key(pv), sum); all.used <- setNames(rep(0, length(flow)), names(flow)); all.used[names(used)] <- used',
      '  data.frame(component = cc, estimate = est[[cc]], from.paths = sum(f * b * y[key(pv)]),',
      '    total.flow = sum(f[!duplicated(id)]), max.flow.left = max(abs(flow - all.used)), max.isolation.error = isolates)',
      '}))',
      'print(check, digits = 6)',
      'stopifnot(max(abs(check$estimate - check$from.paths)) < 1e-6, max(abs(check$total.flow - 1)) < 1e-6,',
      '  max(check$max.flow.left) < 1e-6, max(check$max.isolation.error) < 1e-6)',
      'cat("All paths agree with the netmeta fit.\\n")',
      '# contribution of each comparison (percent)',
      'w <- paths$flow * paths$coefficient / ave(paths$coefficient, paths$component, paths$path, FUN = sum)',
      'print(round(100 * xtabs(w ~ paste(paths$side1, paths$side2, sep = ":") + paths$component), 1))',
    ].join('\n') + '\n';
  }

  const api = { contributions, orderRange, csv, rCode };

  // ---- panel (browser only) ----
  function mount(doc) {
    const anchor = doc.getElementById('cma-panel'), M = g.AlmCnmaMultiarm;
    if (!anchor || !M || doc.getElementById('ccn-panel')) return;
    const $ = (id) => doc.getElementById(id);
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const sec = doc.createElement('section');
    sec.id = 'ccn-panel'; sec.className = 'panel'; sec.setAttribute('data-alm-noautosave', ''); sec.setAttribute('aria-labelledby', 'ccn-title');
    sec.style.cssText = 'grid-column:1/-1;min-width:0;max-width:100%';
    const wrap = (id, labelled) => `<div class="ccn-wrap" tabindex="0" role="region" ${labelled}><table id="${id}"></table></div>`;
    sec.innerHTML = [
      '<h2 id="ccn-title">Where each component effect comes from</h2>',
      '<p id="ccn-note" class="hint">Optional. Shows how much of each component&rsquo;s estimate rests on each comparison and study, using the contrasts of the multi-arm panel above and the additive model. The estimate is split into evidence paths: sets of comparisons in which every other component cancels out. Shorter paths are used first. Shares add up to 100% and the paths add up exactly to the fitted estimate. A share says where the weight comes from, not whether that evidence is trustworthy.</p>',
      '<button type="button" id="ccn-run" class="primary">Show contributions</button> ',
      '<button type="button" id="ccn-csv" disabled>Download contributions CSV</button> ',
      '<button type="button" id="ccn-r" disabled>Download R code</button>',
      '<p id="ccn-status" role="status" aria-live="polite">Not calculated.</p>',
      '<div id="ccn-out" hidden>',
      '<h3 id="ccn-h-edge">Share of each comparison (%)</h3>', wrap('ccn-edges', 'aria-labelledby="ccn-h-edge"'),
      '<h3 id="ccn-h-study">Share of each study (%)</h3>', wrap('ccn-studies', 'aria-labelledby="ccn-h-study"'),
      '<label for="ccn-comp">Evidence paths for component</label> <select id="ccn-comp"></select>',
      wrap('ccn-paths', 'aria-label="Evidence paths"'),
      '<p id="ccn-summary" style="font-size:0.85rem"></p>',
      '<h3 id="ccn-h-range">Does the order of equally short paths matter?</h3>',
      '<p id="ccn-range-note" class="hint"></p>',
      wrap('ccn-range', 'aria-labelledby="ccn-h-range"'),
      '</div>',
      '<style>#ccn-panel .ccn-wrap{overflow-x:auto;max-width:100%;contain:inline-size}#ccn-panel button{margin:0.2rem 0}#ccn-panel h3{font-size:0.95rem;margin:0.8rem 0 0.3rem}#ccn-panel td.n{text-align:right;font-variant-numeric:tabular-nums}</style>',
    ].join('');
    ($('cia-panel') || anchor).insertAdjacentElement('afterend', sec);
    let last = null;
    const fmt = (x, d) => (Number.isFinite(x) ? (Math.abs(x) < 1e-12 ? 0 : x).toFixed(d) : '—');
    const pct = (x) => (x > 0 && x < 0.0005 ? '&lt; 0.1' : fmt(100 * x, 1));
    function clear(msg) {
      last = null; $('ccn-out').hidden = true; $('ccn-csv').disabled = true; $('ccn-r').disabled = true;
      $('ccn-status').textContent = msg || 'Not calculated for the current input.';
    }
    function options() {
      const val = (id) => {
        const el = $(id); if (!el) return '';
        if (el.validity && el.validity.badInput) fail('The ' + (el.getAttribute('aria-label') || el.id) + ' field is not a valid number.');
        return String(el.value).trim();
      };
      const tt = val('tau-preset'), tauPreset = tt === '' ? null : Number(tt);
      if (tauPreset !== null && !(Number.isFinite(tauPreset) && tauPreset >= 0)) fail('Preset τ must be blank or a non-negative number.');
      return { model: val('model') === 'common' ? 'common' : 'random', level: 0.95, tauPreset, inactive: val('cma-inactive') };
    }
    const canon = (k) => k.split(':').sort().join(' vs ');
    function shareTable(el, all, head, items, label) {
      const total = new Map();
      all.forEach((c) => items(c).forEach((e) => {
        const k = label(e);
        if (!total.has(k)) total.set(k, new Map());
        const m = total.get(k); m.set(c.component, (m.get(c.component) || 0) + e.contribution);
      }));
      const sum = (m) => [...m.values()].reduce((a, b) => a + b, 0);
      const rows = [...total].sort((a, b) => sum(b[1]) - sum(a[1]) || (a[0] < b[0] ? -1 : 1));
      el.innerHTML = `<thead><tr><th scope="col">${head}</th>${all.map((c) => `<th scope="col">${esc(c.component)}</th>`).join('')}</tr></thead><tbody>`
        + rows.map(([k, m]) => `<tr><th scope="row">${esc(k)}</th>${all.map((c) => `<td class="n">${pct(m.get(c.component) || 0)}</td>`).join('')}</tr>`).join('') + '</tbody>';
    }
    function showPaths() {
      if (!last) return;
      const c = last.all.find((x) => x.component === $('ccn-comp').value) || last.all[0];
      const more = M.moreDigits(last.rows);
      const term = (p) => (k, i) => (Math.abs(p.coefficients[i] - 1) < 1e-9 ? '' : +p.coefficients[i].toFixed(4) + ' &times; ') + `<code>${esc(k.replace(':', ' vs '))}</code>`;
      $('ccn-paths').innerHTML = '<thead><tr><th scope="col">Path</th><th scope="col">Weight (%)</th><th scope="col">Estimate from this path</th></tr></thead><tbody>'
        + c.paths.map((p) => `<tr><td>${p.comparisons.map(term(p)).join(' + ')}${p.shortest ? '' : ' *'}</td><td class="n">${pct(p.flow)}</td><td class="n">${fmt(p.estimate, 3 + more)}</td></tr>`).join('') + '</tbody>';
      const est = last.res[last.model].components.find((r) => r.name === c.component).est;
      const back = c.paths.reduce((s, p) => s + p.flow * p.estimate, 0);
      $('ccn-summary').textContent = `${c.component}: ${fmt(100 * c.direct, 1)}% of the weight is from comparisons that differ only by ${c.component}. ${c.paths.length} path${c.paths.length > 1 ? 's' : ''}; weighted together they give ${fmt(back, 3 + more)}, the fitted effect is ${fmt(est, 3 + more)}.`
        + (c.notProven ? ` * ${c.paths.filter((p) => !p.shortest).length} of the paths, with ${pct(c.notProven).replace('&lt;', '<')}% of the weight: valid, but not proven to be the shortest available.` : '')
        + ' Equally short paths can share the weight in other ways; the one that carries most weight is taken first.';
      const rg = orderRange(last.res, { model: last.model, component: c.component })[0];
      const width = Math.max(...[...rg.share.values()].map(([lo, hi]) => hi - lo));
      $('ccn-range-note').textContent = width < 5e-6 ? `No. Over ${rg.orders} random orders no share of a comparison for ${c.component} changed.`
        : `Over ${rg.orders} random orders the share of a comparison for ${c.component} changed by at most ${fmt(100 * width, width < 0.0005 ? 3 : 1)} percentage points. Comparisons that changed:`;
      const moved = c.edges.filter((e) => { const [lo, hi] = rg.share.get(e.key); return hi - lo >= 5e-6; });
      $('ccn-range').parentNode.hidden = !moved.length;
      $('ccn-range').innerHTML = '<thead><tr><th scope="col">Comparison</th><th scope="col">Share (%)</th><th scope="col">Lowest to highest (%)</th></tr></thead><tbody>'
        + moved.map((e) => { const [lo, hi] = rg.share.get(e.key); return `<tr><th scope="row">${esc(canon(e.key))}</th><td class="n">${pct(e.contribution)}</td><td class="n">${pct(lo)} to ${pct(hi)}</td></tr>`; }).join('') + '</tbody>';
    }
    function run() {
      try {
        const o = options(), text = $('cma-src').value;
        const res = M.fit(text, Object.assign({}, o, { stats: g }));
        const all = contributions(res, { model: o.model });
        const left = Math.max(...all.map((c) => c.unassigned));
        if (left > 1e-8) fail(`${(100 * left).toPrecision(2)}% of the weight could not be assigned to a path (numerical precision).`);
        last = { res, all, rows: M.parse(text, []), model: o.model };
        shareTable($('ccn-edges'), all, 'Comparison', (c) => c.edges, (e) => canon(e.key));
        shareTable($('ccn-studies'), all, 'Study', (c) => c.studies, (e) => e.study);
        const keep = $('ccn-comp').value;
        $('ccn-comp').innerHTML = all.map((c) => `<option value="${esc(c.component)}">${esc(c.component)}</option>`).join('');
        if (all.some((c) => c.component === keep)) $('ccn-comp').value = keep;
        showPaths();
        $('ccn-out').hidden = false; $('ccn-csv').disabled = false; $('ccn-r').disabled = false;
        $('ccn-status').textContent = `${o.model === 'common' ? 'Common-effect' : 'Random-effects'} model, ${res.network.k} studies, ${all.length} components.` + res.warnings.map((w) => ' Warning: ' + w).join('');
      } catch (e) { clear('Not calculated: ' + e.message); }
    }
    function download(name, text, type) {
      const url = URL.createObjectURL(new Blob([text], { type })), a = doc.createElement('a');
      a.href = url; a.download = name; doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    $('ccn-run').addEventListener('click', run);
    $('ccn-comp').addEventListener('change', showPaths);
    $('ccn-csv').addEventListener('click', () => { if (last) download('cnma-contributions.csv', csv(last.all, last.model, orderRange(last.res, { model: last.model })), 'text/csv'); });
    $('ccn-r').addEventListener('click', () => { if (last) download('cnma-contributions.R', rCode(last.rows, last.res, last.all, last.model), 'text/plain'); });
    for (const id of ['cma-src', 'cma-inactive', 'model', 'tau-preset']) {
      const el = $(id);
      if (el) { el.addEventListener('input', () => clear()); el.addEventListener('change', () => clear()); }
    }
    api.last = () => last;
  }
  api.mount = mount;

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    g.AlmCnmaContributions = api;
    if (g.document) {
      if (g.document.readyState !== 'loading') mount(g.document);
      else g.document.addEventListener('DOMContentLoaded', () => mount(g.document));
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
