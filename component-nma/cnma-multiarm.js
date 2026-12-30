/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: netmeta 3.4-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* Component NMA with multi-arm studies: study-labelled contrasts, as netmeta::discomb / netcomb.
 *
 * The main panel treats every contrast row as an independent two-arm study. netmeta's additive CNMA takes a
 * study label instead and gives a multi-arm study (k arms, all k(k-1)/2 contrasts) the graph-theoretical
 * reduced weights of Ruecker (2012), so its shared arms are not double-counted. Port of netmeta 3.4:
 *   prepare()/covar_study()/multiarm(): per study, variances v = seTE^2 + tau^2; for k > 2,
 *     R = matrix of v, Lt = -1/2 B'B R B'B / k^2, L = solve(Lt - J/k) + J/k (invmat), W = diag(diag(L)) - L,
 *     W[W < 0 & |W| / sum|W[lower]| < 0.001] <- 0, reduced weight of contrast (i, j) = W[i, j].
 *   nma_additive(): X = B C, L = X'WX, beta = L^-1 X'W TE, Cov = L^-1, Q.additive = r'Wr,
 *     tau^2 = max(0, (Q - df) / tr((I - H)(BB' o E / 2) W)), H = X L^-1 X'W, E = same-study indicator,
 *     df.Q.additive = sum(arms) - studies - rank(X).
 *   discomb(): random effects re-weight with tau (or tau.preset); standard NMA Q (netmeta, common effect)
 *     and Q.diff only for a connected network; counts k, m, n, d, c, s. Normal intervals at level.ma.
 *   chkmultiarm(): a multi-arm study needs every contrast once, consistent effects (tol.multiarm 0.001) and
 *     non-negative arm variances; otherwise it is refused, as netmeta() refuses it.
 * Input: the study-labelled reading needs a header line with a study column; otherwise rows are read as on the main
 * panel (one two-arm study per row) with a warning.
 * Components must be identifiable (full column rank), as on the main panel; netmeta would report NA instead.
 * The distribution helpers (isquared, chisqUpper, normQuantile, pTwoSided) are the page's own, passed in.
 * Validated against netmeta 3.4 (hub/shared/tests/unit/cnma-multiarm.test.mjs). */
(function (g) {
  'use strict';
  const Z975 = 1.959963984540054;
  const EPS075 = Math.pow(Number.EPSILON, 0.75);
  const fail = (msg) => { throw new Error(msg); };
  const fin = (x) => { if (!Number.isFinite(x)) fail('Effects or SEs exceed the supported numerical range.'); return x; };

  // Gauss-Jordan inverse with partial pivoting; refuses a numerically singular matrix.
  function inverse(M) {
    const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
    const scale = Math.max(...M.map((r) => Math.max(...r.map(Math.abs)))) || 1;
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k;
      if (!(Math.abs(A[p][i]) > 1e-13 * scale)) fail('Singular matrix: components are not identifiable from the contrasts.');
      [A[i], A[p]] = [A[p], A[i]];
      const piv = A[i][i];
      for (let j = 0; j < 2 * n; j++) A[i][j] /= piv;
      for (let k = 0; k < n; k++) if (k !== i && A[k][i] !== 0) {
        const f = A[k][i];
        for (let j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j];
      }
    }
    return A.map((r) => r.slice(n).map(fin));
  }
  function rankOf(X) {
    const A = X.map((r) => r.slice()), m = A.length, p = m ? A[0].length : 0;
    let rank = 0;
    for (let j = 0; j < p && rank < m; j++) {
      let piv = rank;
      for (let i = rank + 1; i < m; i++) if (Math.abs(A[i][j]) > Math.abs(A[piv][j])) piv = i;
      if (Math.abs(A[piv][j]) < 1e-12) continue;
      [A[rank], A[piv]] = [A[piv], A[rank]];
      for (let i = rank + 1; i < m; i++) {
        const f = A[i][j] / A[rank][j];
        for (let k = j; k < p; k++) A[i][k] -= f * A[rank][k];
      }
      rank++;
    }
    return rank;
  }

  // Parser rule: the study-labelled (multi-arm) reading is used only for the unambiguous new format, a first line
  // that is a header with a study column (study | treat1 | treat2 | TE | seTE). Without that header the rows are read
  // as the main panel reads them (treatment 1 | treatment 2 | effect | SE, each row its own two-arm study) with a
  // warning; five-field rows without the header are refused, as the main panel refuses them.
  const STUDY = /^stud(y|lab|ies|y\s*id|y\s*label)?$/i;
  const TREAT = /^(treat(ment)?\s*[12]|t[12]|arm\s*[12])$/i;
  const EFFECT = /^(te|effect|estimate|yi|est)$/i;
  const SE = /^(sete|se|std\.?\s*err(or)?|sei)$/i;
  const PLAIN_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
  function headerOf(line) {
    const f = line.split('|').map((s) => s.trim());
    if (!f.length || !STUDY.test(f[0])) return null;
    if (f.length !== 5 || !TREAT.test(f[1]) || !TREAT.test(f[2]) || !EFFECT.test(f[3]) || !SE.test(f[4])) {
      fail(`Line 1: a header with a study column must read study | treat1 | treat2 | TE | seTE (found "${line}").`);
    }
    // The treatment columns are read by name, as netmeta does: "treat2 | treat1" is a swapped order, not a relabel.
    const d1 = f[1].slice(-1), d2 = f[2].slice(-1);
    if (d1 === d2) fail(`Line 1: the header names one treatment column twice ("${f[1]}", "${f[2]}"); name them treat1 and treat2.`);
    f.swapped = d1 === '2';
    return f;
  }
  function normLabel(s) { return String(s).trim().split(/\s*\+\s*/).map((c) => c.trim().toLowerCase()).join('+'); }
  function parse(text, warnings) {
    const warn = Array.isArray(warnings) ? warnings : [];
    const lines = String(text || '').split(/\r?\n/).map((l, i) => ({ l: l.trim(), n: i + 1 })).filter((x) => x.l);
    const header = lines.length ? headerOf(lines[0].l) : null;
    if (header) {
      lines.shift();
      if (header.swapped) warn.push(`The header lists ${header[1]} before ${header[2]}: treatments are read by column name, so each TE is the ${header[2]} column vs the ${header[1]} column, as in netmeta.`);
    }
    else if (lines.length) {
      warn.push('No header with a study column: each row is read as its own two-arm study (treatment 1 | treatment 2 | effect | SE), as on the main panel. Start with the line study | treat1 | treat2 | TE | seTE to group multi-arm studies.');
    }
    const rows = lines.map(({ l, n }) => {
      const f0 = l.split('|').map((s) => s.trim());
      if (!header && f0.length === 5) fail(`Line ${n}: five fields but no header line; add study | treat1 | treat2 | TE | seTE as the first line to read the first field as a study label.`);
      const nf = header ? 5 : 4;
      if (f0.length !== nf || f0.some((s) => !s)) fail(header ? `Line ${n}: expected study | treatment 1 | treatment 2 | effect | SE.` : `Line ${n}: expected treatment 1 | treatment 2 | effect | SE.`);
      const f = header ? f0 : [`row ${n}`, ...f0];
      // Plain decimals only (optional exponent): Number() also reads "0x1" (hexadecimal) as 1.
      const te = PLAIN_NUMBER.test(f[3]) ? Number(f[3]) : NaN, se = PLAIN_NUMBER.test(f[4]) ? Number(f[4]) : NaN;
      if (!Number.isFinite(te) || !Number.isFinite(se) || !(se > 0)) fail(`Line ${n}: effect must be a number and SE a positive number.`);
      const t1 = normLabel(f[header && header.swapped ? 2 : 1]), t2 = normLabel(f[header && header.swapped ? 1 : 2]);
      for (const t of [t1, t2]) {
        const c = t.split('+');
        if (c.some((x) => !x)) fail(`Line ${n}: empty component in "${t}".`);
        if (new Set(c).size !== c.length) fail(`Line ${n}: repeated component in "${t}".`);
      }
      if (t1 === t2) fail(`Line ${n}: the two treatments must differ.`);
      return { study: f[0], t1, t2, te, se, line: n };
    });
    if (rows.length < 2) fail('At least 2 contrasts are required.');
    // netmeta treats differently written labels as different treatments; the page would merge them: refuse.
    const bySet = new Map();
    for (const r of rows) for (const t of [r.t1, r.t2]) {
      const key = t.split('+').sort().join('+');
      if (bySet.has(key) && bySet.get(key) !== t) fail(`Treatments "${bySet.get(key)}" and "${t}" have the same components; write each treatment one way.`);
      bySet.set(key, t);
    }
    return rows;
  }

  // Studies in input order, each with its sorted arms and its contrasts oriented treat1 < treat2 (as discomb).
  function studies(rows) {
    const map = new Map();
    for (const r0 of rows) {
      const r = r0.t1 < r0.t2 ? { ...r0 } : { ...r0, t1: r0.t2, t2: r0.t1, te: -r0.te };
      if (!map.has(r.study)) map.set(r.study, []);
      map.get(r.study).push(r);
    }
    const out = [];
    for (const [id, list] of map) {
      const arms = [...new Set(list.flatMap((r) => [r.t1, r.t2]))].sort();
      const k = arms.length;
      if (list.length !== k * (k - 1) / 2) fail(`Study "${id}": ${k} arms need ${k * (k - 1) / 2} contrasts (every pair once), found ${list.length}.`);
      const seen = new Set();
      for (const r of list) { const key = r.t1 + '\u0000' + r.t2; if (seen.has(key)) fail(`Study "${id}": duplicate contrast ${r.t1} vs ${r.t2}.`); seen.add(key); }
      // Contrasts in createB order: (1,2), (1,3), ..., (k-1,k).
      const pos = new Map(arms.map((a, i) => [a, i]));
      list.sort((a, b) => pos.get(a.t1) - pos.get(b.t1) || pos.get(a.t2) - pos.get(b.t2));
      list.forEach((r) => { r.i = pos.get(r.t1); r.j = pos.get(r.t2); });
      out.push({ id, arms, k, rows: list });
    }
    return out;
  }

  // netmeta chkmultiarm (tol.multiarm = 0.001): consistent effects and non-negative arm variances.
  function checkMultiarm(st) {
    if (st.k < 3) return;
    const k = st.k, te = st.rows.map((r) => r.te);
    // Projection onto the column space of B is BB'/k.
    st.rows.forEach((r, a) => {
      let fitted = 0;
      st.rows.forEach((s, b) => {
        const d = (r.i === s.i) + (r.j === s.j) - (r.i === s.j) - (r.j === s.i);
        fitted += d * te[b] / k;
      });
      if (Math.abs(te[a] - fitted) > 0.001) fail(`Study "${st.id}": inconsistent multi-arm effects (${r.t1} vs ${r.t2} deviates by ${(te[a] - fitted).toPrecision(3)} > 0.001); netmeta refuses it.`);
    });
    // Arm variances sigma2 = ginv(A) var, A = |B| (full column rank for k >= 3): solve (A'A) s = A'v.
    const A = st.rows.map((r) => st.arms.map((_, c) => (c === r.i || c === r.j ? 1 : 0)));
    const v = st.rows.map((r) => r.se * r.se);
    const AtA = st.arms.map((_, a) => st.arms.map((_, b) => A.reduce((s, row) => s + row[a] * row[b], 0)));
    const Atv = st.arms.map((_, a) => A.reduce((s, row, q) => s + row[a] * v[q], 0));
    const inv = inverse(AtA);
    const sigma2 = inv.map((row) => row.reduce((s, x, b) => s + x * Atv[b], 0));
    if (sigma2.some((s2) => s2 < 0 && !(Math.abs(s2) < 10 * Number.EPSILON))) {
      fail(`Study "${st.id}": the contrast SEs imply a negative arm variance; netmeta refuses it.`);
    }
  }

  // Reduced weights of one study's contrasts for between-study variance tau2 (netmeta multiarm / invmat).
  function studyWeights(st, tau2) {
    const v = st.rows.map((r) => fin(r.se * r.se + tau2));
    if (st.k === 2) return [fin(1 / v[0])];
    // netmeta's invmat, solve(Lt - J/k) + J/k, loses about log10(v) digits when the variances are far from 1 (the
    // J/k part is O(1) while L is O(1/v)): with SEs in the tens of thousands netmeta 3.4 itself drifts (1e4) or
    // returns NaN (1e5). The weights scale exactly as 1/v, so the study's variances are divided by their mean first
    // and the reduced weights rescaled after; identical in exact arithmetic, stable in floating point.
    const k = st.k, R = Array.from({ length: k }, () => Array(k).fill(0));
    const vs = v.reduce((a, b) => a + b, 0) / v.length;
    st.rows.forEach((r, q) => { R[r.i][r.j] = R[r.j][r.i] = v[q] / vs; });
    // B'B = kI - J; Lt = -1/2 (B'B) R (B'B) / k^2.
    const BtB = (i, j) => (i === j ? k - 1 : -1);
    const T = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => { let s = 0; for (let a = 0; a < k; a++) s += BtB(i, a) * R[a][j]; return s; }));
    const Lt = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => { let s = 0; for (let a = 0; a < k; a++) s += T[i][a] * BtB(a, j); return -0.5 * s / (k * k); }));
    const Linv = inverse(Lt.map((r) => r.map((x) => x - 1 / k))).map((r) => r.map((x) => x + 1 / k));
    const W = Linv.map((r, i) => r.map((x, j) => (i === j ? 0 : -x)));
    let tot = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) tot += Math.abs(W[i][j]);
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (W[i][j] < 0 && Math.abs(W[i][j]) / tot < 0.001) W[i][j] = 0;
    // A negative weight the zero-out leaves in place: netmeta takes sqrt(1 / weight) and stops with an error
    // ("infinite or missing values in 'x'"). Refuse by name rather than report a fit R cannot give.
    st.rows.forEach((r) => {
      if (W[r.i][r.j] < 0) fail(`Study "${st.id}": the contrast SEs give a negative reduced weight (${r.t1} vs ${r.t2}), so they cannot come from one multi-arm study; netmeta stops with an error on it. Check the SEs of this study.`);
    });
    return st.rows.map((r) => fin(W[r.i][r.j] / vs));
  }

  function components(trts, inactive) {
    const off = String(inactive || '').trim().toLowerCase();
    // netmeta (discomb / netcomb) refuses an inactive treatment that is not one of the network's components.
    const all = [...new Set(trts.flatMap((t) => t.split('+')))].sort();
    if (off && !all.includes(off)) {
      fail(`Inactive component "${off}" is not in the network; it must be one of ${all.map((c) => `"${c}"`).join(', ')}, or blank for none (as netmeta refuses it).`);
    }
    const comps = [...new Set(trts.flatMap((t) => t.split('+')).filter((c) => c !== off))].sort();
    const C = trts.map((t) => { const s = new Set(t.split('+')); return comps.map((c) => (s.has(c) ? 1 : 0)); });
    return { comps, C, off };
  }

  // Interaction terms, as netmeta::createC(C, comb.ia = "a+b"): one more column of the C matrix per interaction, the
  // product of its components' columns (1 for a treatment that contains all of them), named "a * b" as netmeta
  // names it. netmeta warns and leaves out an interaction no treatment contains, or whose column repeats a column
  // already there (the model would not be identifiable); here both are refused by name.
  function addInteractions(base, interactions) {
    const comps = base.comps.slice(), C = base.C.map((r) => r.slice()), names = [];
    for (const raw of interactions || []) {
      const parts = (Array.isArray(raw) ? raw : String(raw).split('+')).map((c) => String(c).trim().toLowerCase()).filter(Boolean).sort();
      const label = parts.join(' * ');
      if (parts.length < 2) fail(`Interaction "${parts.join('+')}": an interaction needs at least two components, separated by +.`);
      if (new Set(parts).size !== parts.length) fail(`Interaction "${label}": a component is named twice.`);
      for (const c of parts) if (!base.comps.includes(c)) fail(`Interaction "${label}": "${c}" is not an active component (${base.comps.map((x) => `"${x}"`).join(', ')}).`);
      if (names.includes(label)) fail(`Interaction "${label}" is given twice.`);
      const idx = parts.map((c) => base.comps.indexOf(c));
      const col = C.map((row) => (idx.every((i) => row[i] === 1) ? 1 : 0));
      if (!col.some((x) => x)) fail(`Interaction "${label}" cannot be estimated: no treatment contains ${parts.join(' and ')} together (netmeta ignores it with a warning).`);
      for (let j = 0; j < comps.length; j++) {
        if (C.every((row, i) => row[j] === col[i])) fail(`Interaction "${label}" cannot be told apart from "${comps[j]}": the same treatments contain both (netmeta ignores it with a warning).`);
      }
      C.forEach((row, i) => row.push(col[i]));
      comps.push(label); names.push(label);
    }
    return { comps, C, off: base.off, interactions: names };
  }

  function solveAdditive(rows, w, X) {
    const p = X[0].length, m = rows.length;
    const L = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => { let s = 0; for (let i = 0; i < m; i++) s += X[i][a] * w[i] * X[i][b]; return fin(s); }));
    const cov = inverse(L);
    const xty = Array.from({ length: p }, (_, a) => { let s = 0; for (let i = 0; i < m; i++) s += X[i][a] * w[i] * rows[i].te; return s; });
    const beta = cov.map((r) => r.reduce((s, x, b) => s + x * xty[b], 0));
    return { beta, cov };
  }

  function fit(input, options) {
    const opts = options || {};
    const S = opts.stats || g;
    const level = opts.level === undefined ? 0.95 : opts.level;
    if (!(level > 0 && level < 1)) fail('Confidence level must be strictly between 0 and 1.');
    const tauPreset = opts.tauPreset === undefined ? null : opts.tauPreset;
    const zq = level === 0.95 ? Z975 : S.normQuantile(1 - (1 - level) / 2);
    const warnings = [];
    const rows0 = typeof input === 'string' ? parse(input, warnings) : input;
    const sts = studies(rows0);
    sts.forEach(checkMultiarm);
    const rows = sts.flatMap((st) => st.rows.map((r) => ({ ...r, st })));
    const trts = [...new Set(rows.flatMap((r) => [r.t1, r.t2]))].sort();
    const tpos = new Map(trts.map((t, i) => [t, i]));
    const n = trts.length, m = rows.length, k = sts.length;
    const additive = components(trts, opts.inactive);
    const { comps, C, off, interactions } = addInteractions(additive, opts.interactions);
    const p = comps.length;
    if (!p) fail('No active component.');
    const X = rows.map((r) => comps.map((_, c) => C[tpos.get(r.t1)][c] - C[tpos.get(r.t2)][c]));
    if (rankOf(X) < p) {
      fail(interactions.length
        ? 'Components and interactions are not identifiable from the contrasts: the network does not hold enough different combinations to separate them (netmeta reports NA for the terms it cannot identify).'
        : 'Components are not identifiable from the contrasts.');
    }
    const nArms = sts.reduce((s, st) => s + st.k, 0);
    const df = nArms - k - p;
    const weights = (tau2) => sts.flatMap((st) => studyWeights(st, tau2));
    const wC = weights(0);
    const common = solveAdditive(rows, wC, X);
    const fitted = (beta, i) => X[i].reduce((s, x, c) => s + x * beta[c], 0);
    let Q = 0;
    rows.forEach((r, i) => { const e = r.te - fitted(common.beta, i); Q = fin(Q + wC[i] * e * e); });
    let tau2 = null;
    if (df > 0) {
      // tr((I - H)(BB' o E / 2) W), H = X Cov X' W; (BB')_ij = shared-arm sign of contrasts i and j.
      const bb = (a, b) => (a.t1 === b.t1) + (a.t2 === b.t2) - (a.t1 === b.t2) - (a.t2 === b.t1);
      const xc = X.map((x) => common.cov.map((row) => row.reduce((s, v, c) => s + v * x[c], 0)));
      let denom = 0;
      rows.forEach((ri, i) => {
        for (const rj of ri.st.rows) {
          const j = rows.findIndex((r) => r.st === ri.st && r.i === rj.i && r.j === rj.j);
          const Hij = X[i].reduce((s, x, c) => s + x * xc[j][c], 0) * wC[j];
          denom += ((i === j ? 1 : 0) - Hij) * bb(rj, ri) / 2 * wC[i];
        }
      });
      tau2 = Math.max(0, (Q - df) / denom);
    }
    const tau = tauPreset !== null ? tauPreset : (tau2 === null ? null : Math.sqrt(tau2));
    const wR = weights(tau === null ? 0 : tau * tau);
    const random = solveAdditive(rows, wR, X);

    const ci = (name, est, v) => {
      // A non-positive variance is a numerical failure, never a zero SE: refuse rather than report SE 0 and p = 0.
      fin(est);
      if (!(v > 0)) fail(`Non-positive variance for "${name}" (${v}): numerical precision lost; results not reported.`);
      const se = Math.sqrt(v), z = est / se;
      return { name, est, se, lower: est - zq * se, upper: est + zq * se, z, p: S.pTwoSided(z) };
    };
    const linear = (vec, fitM) => {
      let est = 0, v = 0;
      vec.forEach((a, i) => { if (!a) return; est += a * fitM.beta[i]; vec.forEach((b, j) => { if (b) v += a * b * fitM.cov[i][j]; }); });
      return [est, v];
    };
    const byModel = (fitM) => ({
      components: comps.map((c, i) => ci(c, fitM.beta[i], fitM.cov[i][i])),
      combinations: trts.map((t, ti) => [t, C[ti]]).filter(([, row]) => row.some((x) => x)).map(([t, row]) => ci(t, ...linear(row, fitM))),
    });

    // Network: subnetworks, designs and the standard (full-interaction) NMA with the same reduced weights.
    const parent = trts.map((_, i) => i);
    const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    rows.forEach((r) => { const a = find(tpos.get(r.t1)), b = find(tpos.get(r.t2)); if (a !== b) parent[a] = b; });
    const s = new Set(trts.map((_, i) => find(i))).size;
    const d = new Set(sts.map((st) => st.arms.join('\u0000'))).size;
    let Qs = null, dfs = null, Qd = null, dfd = null;
    if (s === 1) {
      dfs = nArms - k - (n - 1);
      // computed also when dfs = 0: multi-arm contrasts consistent only up to rounding leave a residual Q there, which
      // netmeta's Q.standard keeps (Codex #868); assuming 0 moved all of it into Q.diff
      Qs = 0;
      {
        const Xs = rows.map((r) => trts.slice(1).map((_, c) => (tpos.get(r.t1) === c + 1) - (tpos.get(r.t2) === c + 1)));
        const st = solveAdditive(rows, wC, Xs);
        rows.forEach((r, i) => { const e = r.te - Xs[i].reduce((a, x, c) => a + x * st.beta[c], 0); Qs = fin(Qs + wC[i] * e * e); });
      }
      Qd = Q - Qs;
      if (Math.abs(Qd) < EPS075) Qd = 0;
      dfd = n - 1 - p;
    }
    const i2 = df > 0 ? S.isquared(Q, df, zq) : null;
    return {
      level, tauPreset, inactive: off, comps, interactions, treatments: trts,
      common: byModel(common), random: byModel(random),
      Q_additive: Q, df_Q_additive: df, pval_Q_additive: df > 0 ? S.chisqUpper(Q, df) : null,
      tau, tau2: tau === null ? null : tau * tau,
      I2: i2 ? i2.I2 : null, lower_I2: i2 ? i2.lower : null, upper_I2: i2 ? i2.upper : null,
      Q_standard: Qs, df_Q_standard: dfs, pval_Q_standard: dfs ? S.chisqUpper(Qs, dfs) : null,
      Q_diff: Qd, df_Q_diff: dfd, pval_Q_diff: dfd ? (Qd <= 0 ? 1 : S.chisqUpper(Qd, dfd)) : null,
      // what the estimates were computed from; read by cnma-contributions.js
      design: { X, rows: rows.map((r) => ({ study: r.st.id, te: r.te })), weights: { common: wC, random: wR }, cov: { common: common.cov, random: random.cov } },
      network: { k, m, n, d, c: p, s }, warnings, multiarm: sts.filter((st) => st.k > 2).map((st) => st.id),
    };
  }

  // The R call this panel reproduces.
  function rCall(res) {
    const args = ['TE, seTE, treat1, treat2, studlab', `inactive = ${res.inactive ? JSON.stringify(res.inactive) : 'NULL'}`];
    if (res.level !== 0.95) args.push(`level.ma = ${res.level}`);
    if (res.tauPreset !== null) args.push(`tau.preset = ${res.tauPreset}`);
    return `netmeta::discomb(${args.join(', ')})  # same as netcomb(netmeta(...)) for a connected network`;
  }

  function csv(res) {
    const f = (x) => (x === null || x === undefined || !Number.isFinite(x) ? 'NA' : String(x));
    const q = (s) => { s = String(s); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = ['model,type,name,estimate,se,lower,upper,z,p'];
    for (const model of ['common', 'random']) for (const type of ['components', 'combinations']) {
      for (const r of res[model][type]) lines.push([model, type.slice(0, -1), q(r.name), f(r.est), f(r.se), f(r.lower), f(r.upper), f(r.z), f(r.p)].join(','));
    }
    for (const [key, v] of [['Q_additive', res.Q_additive], ['df_Q_additive', res.df_Q_additive], ['pval_Q_additive', res.pval_Q_additive],
      ['tau2', res.tau2], ['tau', res.tau], ['I2', res.I2], ['lower_I2', res.lower_I2], ['upper_I2', res.upper_I2],
      ['Q_standard', res.Q_standard], ['df_Q_standard', res.df_Q_standard], ['pval_Q_standard', res.pval_Q_standard],
      ['Q_diff', res.Q_diff], ['df_Q_diff', res.df_Q_diff], ['pval_Q_diff', res.pval_Q_diff],
      ...Object.entries(res.network)]) lines.push(['', 'statistic', key, f(v), '', '', '', '', ''].join(','));
    // What the limits and estimates above depend on: without these rows the file did not say which confidence level
    // "lower"/"upper" are, which component was inactive, whether tau was preset, or which model the screen showed.
    for (const [key, v] of [['level', String(res.level)], ['inactive', res.inactive ? q(res.inactive) : ''],
      ['tau_preset', res.tauPreset === null || res.tauPreset === undefined ? 'none' : String(res.tauPreset)],
      ...(res.model ? [['model_shown', res.model]] : [])]) lines.push(['', 'setting', key, v, '', '', '', '', ''].join(','));
    return lines.join('\n') + '\n';
  }

  // Extra decimals for effects in small units, from the smallest SE entered (0 while it is 0.01 or more).
  function moreDigits(rows) {
    const e = Math.floor(Math.log10(Math.min(...rows.map((r) => r.se))));
    return Number.isFinite(e) && e < -2 ? Math.min(-1 - e, 90) : 0;
  }
  const fmtVariance = (x, more, fmt) => (more && x > 0 && x < 1e-3 ? x.toExponential(3) : fmt(x, 4));   // τ²: squared units

  const api = { parse, fit, rCall, csv, moreDigits, fmtVariance };

  // ---- panel (browser only) ----
  function mountPanel(doc) {
    const $ = (id) => doc.getElementById(id);
    if (!$('cma-run')) return;
    let last = null;
    const fmt = (x, d) => (x === null || !Number.isFinite(x) ? '—' : (Math.abs(x) < 1e-12 ? 0 : x).toFixed(d));
    const fmtP = (p) => (p === null || !Number.isFinite(p) ? '—' : p < 0.0001 ? '< 0.0001' : p.toFixed(4));
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    function clear(msg) {
      last = null;
      $('cma-comp-body').innerHTML = ''; $('cma-comb-body').innerHTML = '';
      $('cma-summary').textContent = ''; $('cma-rcall').textContent = '';
      $('cma-csv').disabled = true;
      $('cma-status').textContent = msg || 'Not calculated for the current input.';
    }
    function options() {
      // A number input holding unparsable text (e.g. half-typed "1e-") reports value "" and validity.badInput:
      // refuse it rather than read it as blank (Codex #868).
      const val = (id) => {
        const el = $(id); if (!el) return '';
        if (el.validity && el.validity.badInput) fail('The ' + (el.getAttribute('aria-label') || el.id) + ' field is not a valid number.');
        return String(el.value).trim();
      };
      const model = val('model') === 'common' ? 'common' : 'random';
      const level = val('level') === '' ? 0.95 : Number(val('level'));
      if (!(Number.isFinite(level) && level > 0 && level < 1)) fail('Confidence level must be a number strictly between 0 and 1.');
      const tt = val('tau-preset');
      const tauPreset = tt === '' ? null : Number(tt);
      if (tauPreset !== null && !(Number.isFinite(tauPreset) && tauPreset >= 0)) fail('Preset τ must be blank or a non-negative number.');
      return { model, level, tauPreset, inactive: val('cma-inactive') };
    }
    function run() {
      try {
        const o = options();
        const res = fit($('cma-src').value, Object.assign({}, o, { stats: g }));
        res.model = o.model;
        const more = moreDigits(parse($('cma-src').value, [])), fmtVar = (x) => fmtVariance(x, more, fmt);
        const lv = String(Number((100 * res.level).toPrecision(12))) + '%';
        const row = (r) => `<tr><td><code>${esc(r.name)}</code></td><td>${fmt(r.est, 3 + more)}</td><td>${fmt(r.se, 3 + more)}</td><td>[${fmt(r.lower, 3 + more)}, ${fmt(r.upper, 3 + more)}]</td><td>${fmtP(r.p)}</td></tr>`;
        $('cma-comp-body').innerHTML = res[o.model].components.map(row).join('');
        $('cma-comb-body').innerHTML = res[o.model].combinations.map(row).join('');
        for (const id of ['cma-comp-ci', 'cma-comb-ci']) $(id).textContent = lv + ' CI';
        const het = res.df_Q_additive > 0
          ? `Additive Q = ${fmt(res.Q_additive, 3)}, df = ${res.df_Q_additive}, p = ${fmtP(res.pval_Q_additive)}; τ² = ${fmtVar(res.tau2)}${res.tauPreset !== null ? ' (preset)' : ''}; I² = ${fmt(100 * res.I2, 1)}%.`
          : `Additive Q = ${fmt(res.Q_additive, 3)}, df = 0: heterogeneity is not estimable${res.tauPreset !== null ? `; τ = ${fmt(res.tau, 4 + more)} (preset)` : ''}.`;
        const std = res.network.s === 1
          ? ` Standard NMA Q = ${fmt(res.Q_standard, 3)}, df = ${res.df_Q_standard}; additivity test Q diff = ${fmt(res.Q_diff, 3)}, df = ${res.df_Q_diff}, p = ${fmtP(res.pval_Q_diff)}.`
          : ` Standard NMA Q and the additivity test are not available: ${res.network.s} subnetworks (netmeta reports NA).`;
        const nw = res.network;
        $('cma-summary').textContent = `${o.model === 'common' ? 'Common-effect' : 'Random-effects'} model. ${het}${std} Network: k = ${nw.k} studies (${res.multiarm.length} multi-arm), m = ${nw.m} contrasts, n = ${nw.n} treatments, d = ${nw.d} designs, c = ${nw.c} components, s = ${nw.s}.`;
        $('cma-rcall').textContent = rCall(res);
        $('cma-status').textContent = `Fitted ${nw.k} studies (${res.multiarm.length} multi-arm) with multi-arm reduced weights.` +
          res.warnings.map((w) => ' Warning: ' + w).join('');
        $('cma-csv').disabled = false;
        last = res;
      } catch (e) {
        clear('Not calculated: ' + e.message);
      }
    }
    $('cma-run').addEventListener('click', run);
    $('cma-csv').addEventListener('click', () => {
      if (!last) return;
      const url = URL.createObjectURL(new Blob([csv(last)], { type: 'text/csv' }));
      const a = doc.createElement('a'); a.href = url; a.download = 'cnma-multiarm.csv';
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    });
    for (const id of ['cma-src', 'cma-inactive', 'model', 'level', 'tau-preset']) {
      const el = $(id);
      if (el) { el.addEventListener('input', () => clear()); el.addEventListener('change', () => clear()); }
    }
    api.last = () => last;
    clear('Not calculated.');
  }
  api.mountPanel = mountPanel;

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    g.AlmCnmaMultiarm = api;
    if (g.document) {
      if (g.document.readyState !== 'loading') mountPanel(g.document);
      else g.document.addEventListener('DOMContentLoaded', () => mountPanel(g.document));
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
