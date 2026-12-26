/* nma-inconsistency: path-based inconsistency of every comparison, with or without direct evidence.
 *
 * Definition: Tahmasebi N et al., Stat Med 2026, doi:10.1002/sim.70752. The row of the hat matrix for a comparison a:b
 * is a flow from a to b through the direct comparisons. Every path of that flow network gives an estimate of a:b; with
 * the estimates of an independent set of paths, Q = (paths - network)' Sigma^-1 (paths - network), chi-squared with
 * (independent paths - 1) degrees of freedom.
 *
 * No path has to be listed to get Q. All paths agree exactly when the direct estimates in the flow network satisfy the
 * loop equations, and the network estimate is the best linear one, so Q is the weighted distance of those estimates from
 * loop consistency: Q = (C d)' (C V C')^- (C d), C a loop basis of the flow network, df = rank. The number of paths grows
 * exponentially with the network; the number of loops does not. Two consequences are shown to the user:
 *  - the comparison must have two independent paths, not direct evidence;
 *  - when every direct comparison carries flow for a:b, the test uses all loops of the network, so it is the same test
 *    for all such comparisons (`global: true`), not a local one.
 *
 * V is the covariance of the pooled direct estimates with the model's tau2, including the covariance between comparisons
 * of one multi-arm study; loops closed inside a single study have no variance and no information, and add no df.
 *
 * E = { fitNMA, chiSqSF } are the page's own functions. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    root.AlmPathInconsistency = factory();
    if (root.document) {
      const go = () => root.AlmPathInconsistency.mount(root.document, root);
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', go); else go();
    }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const FLOW = 1e-9;       // a hat-matrix entry below this is zero (entries are at most 1)
  const RANK = 1e-9;       // relative pivot below which a loop adds no information
  const MAX_LIST = 5000;   // paths listed for one comparison

  // Weights, pooled direct estimates and their covariance; potentials of the network fit.
  function prepare(E, rows, tau2) {
    const fit = E.fitNMA(rows, undefined, tau2), t2 = tau2 || 0, trts = [...fit.trts].sort();
    const cov = (i, j) => { const a = fit.idx[i], b = fit.idx[j]; return a > 0 && b > 0 ? fit.cov[a - 1][b - 1] : 0; };
    const est = (t) => (fit.idx[t] > 0 ? fit.beta[fit.idx[t] - 1] : 0);
    const map = new Map(), studies = new Map();
    rows.forEach((r) => {
      const [x, y, s] = r.A < r.B ? [r.A, r.B, 1] : [r.B, r.A, -1], k = JSON.stringify([x, y]);
      const w = fit.w && typeof fit.w.get === 'function' ? fit.w.get(r) : 1 / (r.se * r.se + t2);
      if (!map.has(k)) map.set(k, { x, y, w: 0, wy: 0, rows: [] });
      const e = map.get(k); e.w += w; e.wy += w * s * r.te;
      const o = { x, y, w, v: r.se * r.se + t2, study: r.study }; e.rows.push(o);
      if (!studies.has(r.study)) studies.set(r.study, []);
      studies.get(r.study).push(o);
    });
    // a multi-arm contrast can get weight 0; a comparison seen only there carries no flow
    const edges = [...map.values()].filter((e) => e.w > 0).sort((a, b) => (a.x < b.x ? -1 : a.x > b.x ? 1 : a.y < b.y ? -1 : 1));
    edges.forEach((e, i) => { e.i = i; e.d = e.wy / e.w; e.rows.forEach((o) => { o.edge = i; o.a = o.w / e.w; }); });
    const m = edges.length, V = Array.from({ length: m }, () => Array(m).fill(0));
    for (const list of studies.values()) {
      const vv = {}; list.forEach((o) => { vv[JSON.stringify([o.x, o.y])] = o.v; });
      const v = (i, j) => (i === j ? 0 : vv[JSON.stringify(i < j ? [i, j] : [j, i])]);
      for (const p of list) for (const q of list) {
        if (p.edge === undefined || q.edge === undefined) continue;
        V[p.edge][q.edge] += p.a * q.a * (p === q ? p.v : (v(p.x, q.y) + v(p.y, q.x) - v(p.x, q.x) - v(p.y, q.y)) / 2);
      }
    }
    return { trts, edges, V, cov, est, studies: studies.size };
  }

  // Direct comparisons that carry flow for a:b, each directed along its flow.
  function flowNetwork(N, a, b) {
    const pot = {}; N.trts.forEach((t) => { pot[t] = N.cov(t, a) - N.cov(t, b); });
    return N.edges.map((e) => ({ e, f: e.w * (pot[e.x] - pot[e.y]) })).filter((o) => Math.abs(o.f) > FLOW)
      .map(({ e, f }) => ({ i: e.i, from: f > 0 ? e.x : e.y, to: f > 0 ? e.y : e.x, sign: f > 0 ? 1 : -1, flow: Math.abs(f) }));
  }

  // Loop basis from a spanning tree: one loop per comparison outside the tree, as a signed sum of comparisons (x minus y).
  function loops(N, used) {
    const parent = new Map(), adj = new Map(), out = [], tree = new Set();
    used.forEach((i) => { const e = N.edges[i]; for (const [p, q] of [[e.x, e.y], [e.y, e.x]]) { if (!adj.has(p)) adj.set(p, []); adj.get(p).push([q, i]); } });
    for (const s of adj.keys()) {
      if (parent.has(s)) continue;
      parent.set(s, null);
      for (const queue = [s]; queue.length;) {
        const t = queue.shift();
        for (const [q, i] of adj.get(t)) if (!parent.has(q)) { parent.set(q, [t, i]); tree.add(i); queue.push(q); }
      }
    }
    const toRoot = (t, sign, c) => { for (let p = parent.get(t); p; p = parent.get(t)) { c.set(p[1], (c.get(p[1]) || 0) + sign * (N.edges[p[1]].x === t ? 1 : -1)); t = p[0]; } };
    used.forEach((i) => {
      if (tree.has(i)) return;
      const c = new Map([[i, 1]]), e = N.edges[i];
      toRoot(e.x, -1, c); toRoot(e.y, 1, c);
      out.push([...c].filter(([, v]) => v !== 0));
    });
    return out;
  }

  // r' M^- r and rank of M, by Cholesky with pivoting; M positive semi-definite.
  function quadratic(M0, r0) {
    const n = r0.length, M = M0.map((x) => x.slice()), r = r0.slice(), left = new Set(r.keys());
    const scale = M0.map((x, i) => x[i]);
    let Q = 0, rank = 0;
    while (left.size) {
      let p = -1, best = RANK;
      for (const i of left) if (scale[i] > 0 && M[i][i] / scale[i] > best) { best = M[i][i] / scale[i]; p = i; }
      if (p < 0) break;
      left.delete(p); rank++; Q += r[p] * r[p] / M[p][p];
      for (const i of left) { const f = M[i][p] / M[p][p]; r[i] -= f * r[p]; for (const j of left) M[i][j] -= f * M[p][j]; }
    }
    return { Q, rank, n };
  }

  function testLoops(E, N, used) {
    const C = loops(N, used), top = Math.max(0, ...N.V.map((x, i) => x[i]));
    // a loop inside one multi-arm study has variance 0 up to round-off: take that as exactly 0
    const M = C.map((p) => C.map((q) => p.reduce((s, [i, x]) => s + q.reduce((t, [j, y]) => t + x * y * N.V[i][j], 0), 0)));
    M.forEach((x, i) => { if (x[i] < 1e-12 * top) x[i] = 0; });
    const q = quadratic(M, C.map((p) => p.reduce((s, [i, x]) => s + x * N.edges[i].d, 0)));
    return { Q: q.Q, df: q.rank, p: q.rank > 0 ? E.chiSqSF(q.Q, q.rank) : null };
  }

  function countPaths(net, a, b) {
    const next = new Map(), memo = new Map([[b, 1]]);
    net.forEach((e) => { if (!next.has(e.from)) next.set(e.from, []); next.get(e.from).push(e.to); });
    const go = (t) => { if (!memo.has(t)) { memo.set(t, 0); memo.set(t, (next.get(t) || []).reduce((s, q) => s + go(q), 0)); } return memo.get(t); };
    return go(a);
  }

  function analyse(E, rows, tau2) {
    const N = prepare(E, rows, tau2), cache = new Map(), out = [];
    const whole = testLoops(E, N, N.edges.map((e) => e.i));
    const direct = new Set(N.edges.map((e) => JSON.stringify([e.x, e.y])));
    for (let i = 0; i < N.trts.length; i++) for (let j = i + 1; j < N.trts.length; j++) {
      const a = N.trts[i], b = N.trts[j], net = flowNetwork(N, a, b), used = net.map((e) => e.i), key = used.join(',');
      if (!cache.has(key)) cache.set(key, testLoops(E, N, used));
      const t = cache.get(key);
      out.push({ a, b, direct: direct.has(JSON.stringify([a, b])), paths: countPaths(net, a, b), independentPaths: t.df + 1, Q: t.Q, df: t.df, p: t.p,
        comparisonsUsed: used.length, global: t.df > 0 && used.length === N.edges.length, network: N.est(a) - N.est(b), group: key });
    }
    return { tau2: tau2 || 0, comparisons: out, whole, directComparisons: N.edges.length, tests: new Set(out.filter((c) => c.df > 0).map((c) => c.group)).size };
  }

  // The paths of one comparison (for the plot): estimate, SE, distance from the network estimate.
  function paths(E, rows, tau2, a, b) {
    const N = prepare(E, rows, tau2), net = flowNetwork(N, a, b), next = new Map(), items = [];
    net.forEach((e) => { if (!next.has(e.from)) next.set(e.from, []); next.get(e.from).push(e); });
    const total = countPaths(net, a, b), vNet = N.cov(a, a) + N.cov(b, b) - 2 * N.cov(a, b), theta = N.est(a) - N.est(b);
    const go = (t, nodes, used) => {
      if (items.length >= MAX_LIST) return;
      if (t !== b) { for (const e of next.get(t) || []) go(e.to, [...nodes, e.to], [...used, e]); return; }
      const est = used.reduce((s, e) => s + e.sign * N.edges[e.i].d, 0);
      const v = used.reduce((s, e) => s + used.reduce((u, f) => u + e.sign * f.sign * N.V[e.i][f.i], 0), 0);
      const dv = v - vNet;
      items.push({ nodes, used, estimate: est, se: Math.sqrt(v), flow: Math.min(...used.map((e) => e.flow)), z: dv > 1e-12 * v ? (est - theta) / Math.sqrt(dv) : 0 });
    };
    go(a, [a], []);
    items.sort((x, y) => x.nodes.length - y.nodes.length || x.se - y.se);
    // difference of two paths; what they share cancels
    const conflict = (p, q) => {
      const c = new Map();
      for (const [o, s] of [[p, 1], [q, -1]]) o.used.forEach((e) => c.set(e.i, (c.get(e.i) || 0) + s * e.sign));
      const k = [...c].filter(([, x]) => x !== 0), v = k.reduce((s, [i, x]) => s + k.reduce((t, [j, y]) => t + x * y * N.V[i][j], 0), 0);
      return v > 1e-12 * p.se * p.se ? (p.estimate - q.estimate) / Math.sqrt(v) : 0;
    };
    return { total, items, conflict, network: { estimate: theta, se: Math.sqrt(vNet) } };
  }

  const cell = (s) => { s = String(s); if (/^[=+@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function csv(res) {
    return ['treatment1,treatment2,direct_evidence,network_estimate,paths,independent_paths,Q,df,p,same_as_global_test',
      ...res.comparisons.map((c) => [cell(c.a), cell(c.b), c.direct ? 'yes' : 'no', c.network, c.paths, c.independentPaths, c.Q, c.df, c.p === null ? 'NA' : c.p, c.global ? 'yes' : 'no'].join(','))].join('\n') + '\n';
  }

  const rStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  // Independent recalculation in R: network fit by netmeta, loops from the null space of the incidence matrix.
  function rCode(rows, res) {
    const v = (f) => 'c(' + rows.map(f).join(', ') + ')', pv = (f) => 'c(' + res.comparisons.map(f).join(', ') + ')';
    return `# Path-based inconsistency (Tahmasebi et al. 2026, doi:10.1002/sim.70752), as on the allmeta nma-inconsistency page.
# netmeta fits the network at the page's tau^2; Q is recalculated from that fit and compared with the page.
library(netmeta)
d <- data.frame(
  treat1 = ${v((r) => rStr(r.A))},
  treat2 = ${v((r) => rStr(r.B))},
  TE = ${v((r) => r.te)},
  seTE = ${v((r) => r.se)},
  studlab = ${v((r) => rStr(r.study))})
tau2 <- ${res.tau2}
nm <- netmeta(TE, seTE, treat1, treat2, studlab, data = d, common = FALSE, random = TRUE, tau.preset = sqrt(tau2))
trts <- nm$trts; w <- 1 / nm$seTE.adj.random^2; w[!is.finite(w)] <- 0
B <- outer(nm$treat1, trts, "==") - outer(nm$treat2, trts, "==")            # rows x treatments
Lp <- MASS::ginv(t(B) %*% (w * B))
flip <- match(nm$treat1, trts) > match(nm$treat2, trts); s <- ifelse(flip, -1, 1)
edge <- factor(paste(pmin(match(nm$treat1, trts), match(nm$treat2, trts)), pmax(match(nm$treat1, trts), match(nm$treat2, trts))))
We <- tapply(w, edge, sum); keep <- We > 0
A <- sapply(seq_along(w), function(i) (edge[i] == levels(edge)) * w[i] / We) * rep(s, each = nlevels(edge))
A <- matrix(A, nlevels(edge)); A[!is.finite(A)] <- 0
de <- drop(A %*% nm$TE); Be <- sign(A %*% B) * (abs(A %*% B) > 1e-9)         # pooled direct estimates, comparisons x treatments
v <- nm$seTE^2 + tau2; same <- outer(nm$studlab, nm$studlab, "==")
var1 <- function(st, i, j) if (i == j) 0 else v[nm$studlab == st & ((nm$treat1 == i & nm$treat2 == j) | (nm$treat1 == j & nm$treat2 == i))]
S <- matrix(0, length(w), length(w))
for (i in seq_along(w)) for (j in seq_along(w)) if (same[i, j]) { st <- nm$studlab[i]
  a <- nm$treat1[i]; b <- nm$treat2[i]; c1 <- nm$treat1[j]; c2 <- nm$treat2[j]
  S[i, j] <- (var1(st, a, c2) + var1(st, b, c1) - var1(st, a, c1) - var1(st, b, c2)) / 2 }
V <- A %*% S %*% t(A)
one <- function(a, b) {
  x <- (trts == a) - (trts == b); flow <- We * drop(Be %*% Lp %*% x)
  use <- which(keep & abs(flow) > 1e-9)
  C <- MASS::Null(Be[use, , drop = FALSE])                                   # loops of the flow network
  if (!ncol(C)) return(c(Q = 0, df = 0, p = NA))
  M <- t(C) %*% V[use, use] %*% C; r <- drop(t(C) %*% de[use]); e <- eigen(M, symmetric = TRUE); ok <- e$values > 1e-9 * max(diag(V))
  if (!any(ok)) return(c(Q = 0, df = 0, p = NA))
  Q <- sum(drop(t(e$vectors[, ok, drop = FALSE]) %*% r)^2 / e$values[ok]); c(Q = Q, df = sum(ok), p = pchisq(Q, sum(ok), lower.tail = FALSE))
}
page <- data.frame(
  a = ${pv((c) => rStr(c.a))},
  b = ${pv((c) => rStr(c.b))},
  Q = ${pv((c) => c.Q)},
  df = ${pv((c) => c.df)})
R <- as.data.frame(t(mapply(one, page$a, page$b)))
print(data.frame(page[c("a", "b")], Q = round(R$Q, 4), df = R$df, p = signif(R$p, 4)), row.names = FALSE)
stopifnot(all(R$df == page$df), max(abs(R$Q - page$Q) / pmax(1, R$Q)) < 1e-6)
cat("Q and df agree with the page for all", nrow(page), "comparisons.\\n")
`;
  }

  // ---- panel (browser only) ----
  const SHOWN = 12;        // paths in the conflict table
  const LISTABLE = 5000;   // above this the paths of a comparison are counted, not listed
  function mount(doc, win) {
    if (doc.getElementById('alm-pathinc')) return;
    // Mounted below </main>: the page's pinned validation replay reads the text of <main>, which must stay as archived.
    const anchor = doc.getElementById('alm-netimpact-wrap') || doc.querySelector('main');
    if (!anchor || typeof win.fitNMA !== 'function') return;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const wrap = doc.createElement('div'), sec = doc.createElement('section');
    wrap.id = 'alm-pathinc-wrap';
    wrap.style.cssText = 'width:min(1280px,calc(100% - 48px));margin:0 auto 24px;min-width:0;box-sizing:border-box';
    sec.id = 'alm-pathinc'; sec.className = 'panel'; sec.setAttribute('aria-labelledby', 'alm-pathinc-h'); sec.setAttribute('data-alm-noautosave', '');
    sec.style.cssText = 'min-width:0;max-width:100%;box-sizing:border-box';
    wrap.appendChild(sec);
    const box = (id, by) => `<div class="pi-wrap" tabindex="0" role="region" aria-labelledby="${by}"><table class="plus-table" id="${id}"></table></div>`;
    sec.innerHTML = [
      '<h2 id="alm-pathinc-h">Do the evidence paths agree?</h2>',
      '<p class="plus-sub">Node-splitting compares direct evidence with all indirect evidence pooled, so two indirect routes that err in opposite directions can cancel out unseen, and a comparison without direct evidence cannot be tested. ',
      'Here every comparison is tested over all the paths that feed its estimate (Tahmasebi et al., <i>Stat Med</i> 2026), with the model chosen above. The results above are not changed.</p>',
      '<p><button type="button" class="plus-btn" id="pi-run">Test all paths</button> ',
      '<button type="button" class="plus-btn" id="pi-csv" disabled>Download CSV</button> ',
      '<button type="button" class="plus-btn" id="pi-r" disabled>Download R code</button></p>',
      '<p id="pi-status" role="status" aria-live="polite">Not calculated.</p>',
      '<div id="pi-out" hidden>',
      '<h3 id="pi-all-h">Every comparison</h3>', box('pi-all', 'pi-all-h'),
      '<p class="plus-sub" id="pi-note"></p>',
      '<p><label for="pi-comp">Paths of one comparison</label> <select id="pi-comp"></select></p>',
      '<h3 id="pi-paths-h">Estimate from each path</h3>', box('pi-paths', 'pi-paths-h'),
      '<h3 id="pi-conf-h">Conflict between pairs of paths (|z|)</h3>', box('pi-conf', 'pi-conf-h'),
      '<p class="plus-sub" id="pi-detail"></p>',
      '</div>',
      '<style>#alm-pathinc .pi-wrap{overflow:auto;max-width:100%;max-height:28rem;contain:inline-size;margin:0 0 0.8rem}#alm-pathinc table{font-size:0.82rem}#alm-pathinc th,#alm-pathinc td{white-space:nowrap}#alm-pathinc tbody th{text-transform:none;letter-spacing:0;font-weight:600;text-align:left}#alm-pathinc td.pi-hi{font-weight:700;outline:2px solid currentColor;outline-offset:-3px}#alm-pathinc select{max-width:100%}</style>',
    ].join('');
    anchor.insertAdjacentElement('afterend', wrap);
    const $ = (id) => doc.getElementById(id), E = { fitNMA: win.fitNMA, chiSqSF: win.chiSqSF };
    let last = null;
    const fmt = (x, d) => (Number.isFinite(x) ? (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d) : '—');
    const fmtP = (p) => (p === null ? 'not testable' : p < 0.001 ? '&lt; 0.001' : p.toFixed(3));
    const count = (n) => (n < 1e6 ? String(n) : n.toExponential(1));
    function clear(msg) {
      last = null; $('pi-out').hidden = true; $('pi-csv').disabled = true; $('pi-r').disabled = true;
      $('pi-status').textContent = msg || 'Not calculated for the current input.';
    }
    function detail() {
      if (!last) return;
      const c = last.res.comparisons[Number($('pi-comp').value)];
      if (c.paths > LISTABLE) {
        $('pi-paths').innerHTML = ''; $('pi-conf').innerHTML = '';
        $('pi-detail').textContent = `${count(c.paths)} paths: too many to list. The test above uses all of them.`;
        return;
      }
      const l = paths(E, last.rows, last.res.tau2, c.a, c.b);
      const top = l.items.map((p, i) => [p, i]).sort((x, y) => y[0].flow - x[0].flow || x[1] - y[1]).slice(0, SHOWN).sort((x, y) => x[1] - y[1]).map((x) => x[0]);
      $('pi-paths').innerHTML = '<thead><tr><th scope="col">Path</th><th scope="col">Route</th><th scope="col">Estimate</th><th scope="col">SE</th><th scope="col">z against the network</th></tr></thead><tbody>'
        + top.map((p, i) => `<tr><th scope="row">${i + 1}</th><td>${p.nodes.map(esc).join(' &rarr; ')}</td><td>${fmt(p.estimate, 3)}</td><td>${fmt(p.se, 3)}</td><td>${fmt(p.z, 2)}</td></tr>`).join('') + '</tbody>';
      let worst = [0, 0, 0];
      const Z = top.map((p, i) => top.map((q, j) => { const z = Math.abs(l.conflict(p, q)); if (j > i && z > worst[0]) worst = [z, i, j]; return z; }));
      $('pi-conf').innerHTML = `<thead><tr><th scope="col">Path</th>${top.map((_, i) => `<th scope="col">${i + 1}</th>`).join('')}</tr></thead><tbody>`
        + Z.map((r, i) => `<tr><th scope="row">${i + 1}</th>${r.map((z, j) => (i === j ? '<td></td>' : `<td${z > 1.959963984540054 ? ' class="pi-hi"' : ''}>${fmt(z, 2)}</td>`)).join('')}</tr>`).join('') + '</tbody>';
      $('pi-detail').textContent = `${c.a} minus ${c.b}: network estimate ${fmt(l.network.estimate, 3)}, ${l.total} path${l.total > 1 ? 's' : ''}`
        + (l.total > SHOWN ? `, of which the ${SHOWN} that carry most weight are shown` : '') + '.'
        + (worst[0] > 0 ? ` Largest conflict shown: paths ${worst[1] + 1} and ${worst[2] + 1}, |z| = ${fmt(worst[0], 2)}.` : '')
        + ' Outlined values exceed 1.96. They are not adjusted for the number of pairs: use them to find where the conflict is, and the test above to decide whether there is one.';
    }
    function run() {
      try {
        const rows = win.parse($('src').value), issue = !rows.length ? 'No usable contrast rows.' : win.inputIssue(rows);
        if (issue) return clear('Not calculated: ' + String(issue).replace(/<[^>]*>/g, ''));
        const model = $('f-model').value, tau2 = model === 'FE' ? 0 : win.estimateTau2(rows, model);
        const res = analyse(E, rows, tau2), all = res.comparisons;
        last = { rows, res, model };
        const order = all.map((c, i) => i).sort((i, j) => (all[i].p === null) - (all[j].p === null) || (all[i].p ?? 0) - (all[j].p ?? 0) || i - j);
        $('pi-all').innerHTML = '<thead><tr><th scope="col">Comparison</th><th scope="col">Direct evidence</th><th scope="col">Paths</th><th scope="col">Independent paths</th><th scope="col">Q (df)</th><th scope="col">p</th></tr></thead><tbody>'
          + order.map((i) => { const c = all[i]; return `<tr${c.p !== null && c.p < 0.05 ? ' class="plus-flag"' : ''}><th scope="row">${esc(c.a)} vs ${esc(c.b)}</th><td>${c.direct ? 'yes' : 'no'}</td><td>${count(c.paths)}</td><td>${c.independentPaths}</td><td>${c.df ? `${fmt(c.Q, 2)} (${c.df})` : '—'}</td><td>${fmtP(c.p)}${c.global ? ' *' : ''}</td></tr>`; }).join('') + '</tbody>';
        const testable = all.filter((c) => c.df > 0), same = testable.filter((c) => c.global).length;
        $('pi-note').textContent = (same ? `* ${same} of ${testable.length} testable comparisons use every direct comparison of the network, so they share one and the same test of the whole network; their p-values do not point to a particular comparison. ` : '')
          + 'p-values are not adjusted for the number of comparisons. A large p-value does not show that the paths agree.';
        const keep = $('pi-comp').value;
        $('pi-comp').innerHTML = order.map((i) => `<option value="${i}">${esc(all[i].a)} vs ${esc(all[i].b)}</option>`).join('');
        if ([...$('pi-comp').options].some((o) => o.value === keep)) $('pi-comp').value = keep;
        detail();
        $('pi-out').hidden = false; $('pi-csv').disabled = false; $('pi-r').disabled = false;
        const nd = testable.filter((c) => !c.direct).length;
        $('pi-status').textContent = `${testable.length} of ${all.length} comparisons can be tested, ${nd} of them without direct evidence; ${testable.filter((c) => c.p < 0.05).length} with p < 0.05. `
          + (model === 'FE' ? 'Common-effect model.' : `Random-effects model, τ² = ${fmt(tau2, 4)} (${model}).`);
      } catch (e) {
        clear('Not calculated: the network cannot be fitted' + (e && e.message && e.message !== 'singular' ? ' (' + e.message + ')' : '') + '.');
      }
    }
    function download(name, text, type) {
      const url = URL.createObjectURL(new Blob([text], { type })), a = doc.createElement('a');
      a.href = url; a.download = name; doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    $('pi-run').addEventListener('click', run);
    $('pi-comp').addEventListener('change', detail);
    $('pi-csv').addEventListener('click', () => { if (last) download('path-inconsistency.csv', csv(last.res), 'text/csv'); });
    $('pi-r').addEventListener('click', () => { if (last) download('path-inconsistency.R', rCode(last.rows, last.res), 'text/plain'); });
    for (const id of ['src', 'f-model']) {
      const el = $(id);
      if (el) { el.addEventListener('input', () => clear()); el.addEventListener('change', () => clear()); }
    }
  }

  return { analyse, paths, csv, rCode, mount };
});
