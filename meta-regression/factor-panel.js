/* meta-regression/factor-panel.js -- categorical moderators, linear hypotheses and permutation tests, as
 * metafor 4.8 does them:
 *   rma(yi, vi, mods = ~ x + group + ...)        categorical columns are coded automatically (treatment contrasts,
 *                                                explicit deterministic levels, the first one the reference)
 *   anova(res, btt = ...)                        Wald test of all coefficients of one categorical moderator
 *   anova(res, X = rbind(...), rhs = ...)        any linear combination of the coefficients, each tested, and all
 *                                                of them jointly when the rows are linearly independent
 *   permutest(res, exact = , iter = )            permutation test of every coefficient and of the omnibus test:
 *                                                rows of the model matrix are permuted (sign flips of yi in the
 *                                                intercept-only model); exact when the number of distinct
 *                                                permutations is at most iter (or on request), else random
 *   rma(yi, vi, mods = ~ rcs(x, 4) + ...)        restricted cubic spline of a numeric moderator (rms::rcs, Harrell):
 *                                                knots at Hmisc::rcspline.eval's default quantiles or as given;
 *                                                test of the whole curve and of its non-linear part; the fitted
 *                                                curve as differences from the median with confidence limits
 *   vif(res), vif(res, btt = ...)                variance inflation factor of every coefficient and the generalised
 *                                                factor of every moderator with several coefficients
 * The model itself is fitted by estimator-panel.js (AlmMetaRegEstimators.fit), which is checked against rma().
 * The page's own results and the estimator panel are untouched; this panel sits beside them.
 */
(function (root) {
  'use strict';
  const E = root.AlmMetaRegEstimators || (typeof require === 'function' ? require('./estimator-panel.js') : null);
  const Tail = root.AlmTail || (typeof require === 'function' ? require('../shared/upper-tail.js') : null);
  const COMPTOL = Math.sqrt(2.220446049250313e-16);   // metafor permutest: control$comptol
  const EXACT_LIMIT = 1e6;                             // most distinct permutations an exact test will enumerate

  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const RNAME = /^[A-Za-z][A-Za-z0-9._]*$/;
  const RESERVED = ['if', 'else', 'repeat', 'while', 'function', 'for', 'next', 'break', 'TRUE', 'FALSE', 'NULL', 'Inf', 'NaN', 'NA', 'in',
    'yi', 'vi', 'sei', 'x', 'dat', 'res', 'factor', 'intrcpt'];
  const MISSING = ['', 'na', 'nan', 'null', 'n/a', '.', '-'];
  const isNum = (c) => DECIMAL.test(c) && Number.isFinite(Number(c));

  function records(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((raw, i) => { const t = raw.trim(); if (t && !t.startsWith('#')) out.push({ line: i + 1, raw: t, cells: t.split(/\s*[,\t]\s*/) }); });
    return out;
  }

  // split a header line at commas and tabs that are not inside parentheses: rcs(dose, 4) is one name
  function splitTop(t) {
    const out = []; let depth = 0, cur = '';
    for (const ch of t) {
      if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
      if ((ch === ',' || ch === '\t') && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  // ---- restricted cubic splines (rms::rcs, Hmisc::rcspline.eval) ---------------------------------------------
  const cmpNum = (a, b) => a - b;
  // quantile(x, p), R's default type 7, on sorted x
  function quantile7(sorted, pr) {
    const n = sorted.length, index = (n - 1) * pr, lo = Math.floor(index), hi = Math.ceil(index), h = index - lo;
    return h > 0 && sorted[hi] !== sorted[lo] ? (1 - h) * sorted[lo] + h * sorted[hi] : sorted[lo];
  }
  const seqLen = (from, to, n) => Array.from({ length: n }, (_, i) => (n === 1 ? from : from + i * ((to - from) / (n - 1))));
  /**
   * rcsKnots(x, nk): the knots Hmisc::rcspline.eval(x, nk = nk) chooses (fractied = 0.05): quantiles 0.05 to 0.95
   * (0.1 to 0.9 for three knots, 0.025 to 0.975 for more than six), the outer two replaced by the 5th smallest and
   * 5th largest value when there are fewer than 100 values, and its rules for heavily tied ends and for too few
   * distinct values. Returns { knots, note } (note when the number of knots is not the number asked for).
   */
  function rcsKnots(x, nk) {
    const n = x.length;
    if (n < 6) fail('A spline needs at least 6 studies when the knots are not given (as in R).');
    if (!(nk >= 3)) fail('A restricted cubic spline needs at least 3 knots.');
    let xx = x.slice().sort(cmpNum);
    const xu = Array.from(new Set(xx)), nxu = xu.length;
    let knots, note = null;
    if (nxu - 2 <= nk) {
      knots = xu.slice(1, -1);
      note = nk + ' knots were asked for but the moderator has ' + nxu + ' distinct values, so the ' + (nxu - 2) + ' interior values are the knots (as R does, with a warning)';
    } else {
      const outer = nk > 6 ? 0.025 : nk > 3 ? 0.05 : 0.1;
      let nke = nk, first = [], last = [], overFirst = false, overLast = false;
      const count = (v) => xx.filter((u) => u === v).length / n;
      const interiorMax = Math.max.apply(null, xu.slice(1, -1).map(count));
      if (interiorMax < 0.05) {
        const fFirst = count(xu[0]), fLast = count(xu[nxu - 1]);     // table(xx) / n before either end is cut
        if (fFirst >= 0.05) { first = [xu[1]]; xx = xx.filter((v) => v > first[0]); nke--; overFirst = true; }
        if (fLast >= 0.05) { const below = xx.filter((v) => v < xx[xx.length - 1]); last = [below[below.length - 1]]; xx = xx.filter((v) => v < last[0]); nke--; overLast = true; }
      }
      const med = (a) => { const m = a.length; return m % 2 ? a[(m - 1) / 2] : (a[m / 2 - 1] + a[m / 2]) / 2; };
      if (nke === 1) knots = [med(xx)];
      else if (nxu <= nke) knots = xu.slice();
      else {
        const pr = nke === 2 ? seqLen(0.5, 1 - outer, nke) : seqLen(outer, 1 - outer, nke);
        knots = pr.map((q) => quantile7(xx, q));
        if (new Set(knots).size < Math.min(nke, 3)) {
          knots = seqLen(outer, 1 - outer, 2 * nke).map((q) => quantile7(xx, q));
          if (first.length && new Set(knots).size < 3) {
            const mid = first.length && last.length ? (first[0] + last[0]) / 2 : med(xx);
            knots = [first[0], mid, last.length ? last[0] : quantile7(xx, 1 - outer)].sort(cmpNum);
          }
          if (new Set(knots).size < 3) fail('The moderator has too many equal values for a spline: fewer than 3 distinct knots can be placed (R stops here too).');
          note = 'the default rule could not place ' + nke + ' distinct knots; R\'s alternate rule was used';
        }
        if (xx.length < 100) {
          if (!overFirst) knots[0] = xx[4];
          if (!overLast) knots[nke - 1] = xx[xx.length - 5];
        }
      }
      knots = first.concat(knots, last);
    }
    knots = Array.from(new Set(knots.filter((v) => v !== undefined && Number.isFinite(v)))).sort(cmpNum);
    if (knots.length < 3) fail('Fewer than 3 distinct knots can be placed for this moderator, so no spline can be fitted (R stops here too).');
    if (!note && knots.length !== nk) note = nk + ' knots were asked for; ' + knots.length + ' distinct knots could be placed';
    return { knots, note };
  }
  /** rcsBasis(v, knots): the row [v, s1(v), ..., s_{nk-2}(v)] of rcspline.eval(x, knots, inclx = TRUE), norm = 2. */
  function rcsBasis(v, knots) {
    const nk = knots.length, k1 = knots[0], kn = knots[nk - 1], kn1 = knots[nk - 2], kd = Math.pow(kn - k1, 2 / 3);
    const pp = (u) => { const z = Math.max(u / kd, 0); return z * z * z; };
    const row = [v];
    for (let j = 0; j < nk - 2; j++) row.push(pp(v - knots[j]) + ((kn1 - knots[j]) * pp(v - kn) - (kn - knots[j]) * pp(v - kn1)) / (kn - kn1));
    return row;
  }

  /**
   * parseColumns(text, k): header line of column names, then one line per study (in the order of the studies the
   * page analysed). A column whose every cell is a number is numeric; a column with no number at all is
   * categorical; a mixed column is refused (a typing slip must not turn a number column into categories).
   * Header forms:  name            numeric or categorical, by content
   *                factor(name)    categorical even when the cells are numbers (1, 2, 3 as codes)
   *                name[ref=B]     categorical with B as the reference level (also factor(name)[ref=2])
   *                rcs(name, 4)    restricted cubic spline of a numeric column with 4 knots at R's default places;
   *                                rcs(name, c(1, 5, 9)) with the knots given
   * Returns [{ name, type: 'numeric' | 'factor' | 'rcs', values (numbers) | codes (level index per study), levels,
   *            knots, knotNote }].
   */
  function parseColumns(text, k) {
    const recs = records(text);
    if (!recs.length) return [];
    const heads = splitTop(recs[0].raw).map((h) => {
      const sp = h.match(/^rcs\(\s*([^(),\s]+)\s*(?:,\s*(.+?)\s*)?\)$/);
      if (sp) {
        const nm = sp[1];
        if (!RNAME.test(nm) || RESERVED.includes(nm)) fail('Moderators, line ' + recs[0].line + ': "' + nm.slice(0, 30) + '" is not usable as a moderator name (letters, digits, . and _; not yi, vi, sei, x or an R keyword).');
        if (sp[2] === undefined) fail('Moderators, line ' + recs[0].line + ': say how many knots the spline of ' + nm + ' should have, for example rcs(' + nm + ', 3), or give them: rcs(' + nm + ', c(1, 5, 9)).');
        const given = sp[2].match(/^c\(([^()]*)\)$/);
        if (given) {
          const kn = given[1].split(',').map((c) => c.trim());
          if (!kn.every(isNum)) fail('Moderators, line ' + recs[0].line + ': the knots of rcs(' + nm + ', c(...)) must be numbers.');
          const ks = Array.from(new Set(kn.map(Number))).sort(cmpNum);
          if (ks.length < 3) fail('Moderators, line ' + recs[0].line + ': a restricted cubic spline needs at least 3 different knots.');
          return { name: nm, rcs: true, knots: ks };
        }
        if (!/^\d+$/.test(sp[2]) || Number(sp[2]) < 3 || Number(sp[2]) > 10) fail('Moderators, line ' + recs[0].line + ': the number of knots in rcs(' + nm + ', ...) must be a whole number from 3 to 10.');
        return { name: nm, rcs: true, nk: Number(sp[2]) };
      }
      const m = h.match(/^(?:(factor)\(([^()]*)\)|([^()[\]]*))(?:\[ref=([^\]]*)\])?$/);
      if (!m) fail('Moderators, line ' + recs[0].line + ': "' + h.slice(0, 40) + '" is not a column name. Use name, factor(name) or name[ref=level].');
      const name = m[1] ? m[2] : m[3];
      if (!RNAME.test(name) || RESERVED.includes(name)) fail('Moderators, line ' + recs[0].line + ': "' + name.slice(0, 30) + '" is not usable as a moderator name (letters, digits, . and _; not yi, vi, sei, x or an R keyword).');
      return { name, forced: !!m[1] || m[4] !== undefined, ref: m[4] };
    });
    if (new Set(heads.map((h) => h.name)).size !== heads.length) fail('Moderators: column names must be different.');
    const rows = recs.slice(1);
    rows.forEach((r) => { if (r.cells.length !== heads.length) fail('Moderators, line ' + r.line + ': ' + r.cells.length + ' values but ' + heads.length + ' column names.'); });
    if (rows.length !== k) fail('Moderators: ' + rows.length + ' data rows, but the page analysed ' + k + ' studies. Give one row per study, in the same order.');
    return heads.map((h, j) => {
      const cells = rows.map((r) => r.cells[j]);
      cells.forEach((c, i) => { if (MISSING.includes(c.toLowerCase())) fail('Moderators, line ' + rows[i].line + ', column ' + h.name + ': the value is missing ("' + c + '"). Every study needs a value; remove the study above or fill the value in.'); });
      const nNum = cells.filter(isNum).length;
      if (h.rcs) {
        if (nNum !== cells.length) { const i = cells.findIndex((c) => !isNum(c)); fail('Moderators, line ' + rows[i].line + ', column ' + h.name + ': "' + cells[i].slice(0, 20) + '" is not a number; a spline needs a numeric moderator.'); }
        const values = cells.map(Number);
        const K = h.knots ? { knots: h.knots, note: null } : rcsKnots(values, h.nk);
        if (K.knots.length - 1 >= k - 1) fail('Moderators, column ' + h.name + ': a spline with ' + K.knots.length + ' knots has ' + (K.knots.length - 1) + ' coefficients, too many for ' + k + ' studies.');
        return { name: h.name, type: 'rcs', values, knots: K.knots, knotNote: K.note, knotsGiven: !!h.knots };
      }
      if (!h.forced && nNum === cells.length) return { name: h.name, type: 'numeric', values: cells.map(Number) };
      if (!h.forced && nNum > 0) {
        const i = cells.findIndex((c) => !isNum(c));
        fail('Moderators, line ' + rows[i].line + ', column ' + h.name + ': "' + cells[i].slice(0, 20) + '" is not a number but ' + nNum + ' other value' + (nNum > 1 ? 's are' : ' is') +
          '. A column must be all numbers, or all categories; write factor(' + h.name + ') in the header to treat every value as a category.');
      }
      cells.forEach((c, i) => { if (/["\\]/.test(c) || c.length > 60) fail('Moderators, line ' + rows[i].line + ', column ' + h.name + ': category names cannot contain quotes or backslashes, or be longer than 60 characters.'); });
      // Deterministic levels: numbers by value, text by lowercase then original code units.
      // R's default factor() ordering depends on its locale; the export supplies explicit levels.
      let levels = Array.from(new Set(cells));
      if (levels.every(isNum)) {
        levels.sort((a, b) => Number(a) - Number(b) || (a < b ? -1 : 1));
        const seen = new Map();
        levels.forEach((l) => { const v = Number(l); if (seen.has(v)) fail('Moderators, column ' + h.name + ': "' + seen.get(v) + '" and "' + l + '" are the same number written two ways; write the category the same way in every row.'); seen.set(v, l); });
      } else levels.sort((a, b) => { const A = a.toLowerCase(), B = b.toLowerCase(); return A < B ? -1 : A > B ? 1 : a < b ? -1 : a > b ? 1 : 0; });
      if (levels.length < 2) fail('Moderators, column ' + h.name + ': every study has the same category ("' + levels[0] + '"), so there is nothing to compare.');
      if (levels.length === k) fail('Moderators, column ' + h.name + ': every study has its own category, so the model cannot be fitted. Is this a label column?');
      if (h.ref !== undefined) {
        const r = levels.indexOf(h.ref);
        if (r < 0) fail('Moderators, column ' + h.name + ': reference level "' + String(h.ref).slice(0, 30) + '" does not occur. Levels: ' + levels.join(', ') + '.');
        levels = [levels[r]].concat(levels.filter((_, i) => i !== r));
      }
      return { name: h.name, type: 'factor', levels, codes: cells.map((c) => levels.indexOf(c)) };
    });
  }

  /**
   * buildDesign(columns, k): the model matrix without the intercept, as model.matrix(~ a + b + ...) builds it.
   * Returns { mods (k x q), names (q coefficient names, e.g. groupB), terms: [{ name, type, coef: positions in the
   * coefficient vector (0 = intercept), levels }] }.
   */
  function buildDesign(columns, k) {
    const mods = Array.from({ length: k }, () => []), names = [], terms = [];
    for (const c of columns) {
      if (c.type === 'numeric') {
        terms.push({ name: c.name, type: 'numeric', coef: [names.length + 1] });
        names.push(c.name); for (let i = 0; i < k; i++) mods[i].push(c.values[i]);
      } else if (c.type === 'rcs') {
        // coefficient names as rms: dose, dose', dose''
        const coef = c.knots.slice(1).map((_, j) => { names.push(c.name + "'".repeat(j)); return names.length; });
        for (let i = 0; i < k; i++) Array.prototype.push.apply(mods[i], rcsBasis(c.values[i], c.knots));
        terms.push({ name: c.name, type: 'rcs', coef, knots: c.knots.slice(), values: c.values.slice(), knotNote: c.knotNote });
      } else {
        const coef = [];
        for (let l = 1; l < c.levels.length; l++) {
          coef.push(names.length + 1); names.push(c.name + c.levels[l]);
          for (let i = 0; i < k; i++) mods[i].push(c.codes[i] === l ? 1 : 0);
        }
        terms.push({ name: c.name, type: 'factor', coef, levels: c.levels.slice() });
      }
    }
    if (new Set(names).size !== names.length) fail('Two coefficients would have the same name (' + names.find((n, i) => names.indexOf(n) !== i) + '); rename a column or a category.');
    return { mods, names, terms };
  }

  // ---- small dense linear algebra ---------------------------------------------------------------------------
  // Rank and Cholesky-free solve of a symmetric positive (semi)definite m x m system by Gaussian elimination with
  // complete pivoting on a scaled copy. Returns null when A is singular to working precision.
  function solveSym(A, b) {
    const m = A.length, d = A.map((r, i) => Math.sqrt(Math.abs(r[i])) || 1);
    const M = A.map((r, i) => r.map((v, j) => v / (d[i] * d[j])).concat([b[i] / d[i]]));
    for (let c = 0; c < m; c++) {
      let piv = c; for (let r = c + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (!(Math.abs(M[piv][c]) > 1e-12)) return null;
      [M[c], M[piv]] = [M[piv], M[c]];
      for (let r = c + 1; r < m; r++) { const f = M[r][c] / M[c][c]; if (f) for (let j = c; j <= m; j++) M[r][j] -= f * M[c][j]; }
    }
    const x = new Array(m).fill(0);
    for (let r = m - 1; r >= 0; r--) { let s = M[r][m]; for (let j = r + 1; j < m; j++) s -= M[r][j] * x[j]; x[r] = s / M[r][r]; }
    return x.map((v, i) => v / d[i]);
  }
  function rowRank(L) {
    const M = L.map((r) => { const s = Math.max.apply(null, r.map(Math.abs)) || 1; return r.map((v) => v / s); });
    const m = M.length, p = M[0].length; let rank = 0;
    for (let c = 0; c < p && rank < m; c++) {
      let piv = rank; for (let r = rank + 1; r < m; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (!(Math.abs(M[piv][c]) > 1e-10)) continue;
      [M[rank], M[piv]] = [M[piv], M[rank]];
      for (let r = rank + 1; r < m; r++) { const f = M[r][c] / M[rank][c]; if (f) for (let j = c; j < p; j++) M[r][j] -= f * M[rank][j]; }
      rank++;
    }
    return rank;
  }

  /**
   * hypotheses(r, L, rhs): anova(res, X = L, rhs = rhs) for a fit r from AlmMetaRegEstimators.fit.
   * Each row: estimate = L beta - rhs, its SE, z or t, p and confidence interval. Joint Wald test of all rows
   * (chi-square, or F on the model's residual df) when they are linearly independent, as metafor.
   */
  function hypotheses(r, L, rhs) {
    const p = r.beta.length, m = L.length;
    rhs = rhs || new Array(m).fill(0);
    L.forEach((row, i) => { if (!Array.isArray(row) || row.length !== p || !row.every(Number.isFinite)) fail('Hypothesis ' + (i + 1) + ' needs ' + p + ' finite coefficients (one per model term, intercept first).'); });
    const tFamily = r.ddf !== null && r.ddf !== undefined;
    const Lb = L.map((row, i) => row.reduce((s, v, j) => s + v * r.beta[j], 0) - rhs[i]);
    const LV = L.map((row) => r.vb[0].map((_, c) => row.reduce((s, v, j) => s + v * r.vb[j][c], 0)));
    const V = LV.map((row) => L.map((l2) => row.reduce((s, v, j) => s + v * l2[j], 0)));
    const rows = L.map((row, i) => {
      const se = Math.sqrt(V[i][i]), stat = Lb[i] / se;
      return { hyp: hypText(row, r.names, rhs[i]), L: row.slice(), rhs: rhs[i], estimate: Lb[i], se, stat,
        p: tFamily ? Tail.p2t(stat, r.ddf) : Tail.p2norm(stat), ci_lb: Lb[i] - r.crit * se, ci_ub: Lb[i] + r.crit * se };
    });
    let QM = null, QMp = null, QMdf = null;
    if (rowRank(L) === m) {
      const sol = solveSym(V, Lb);
      if (sol) {
        QM = Math.max(0, sol.reduce((s, v, i) => s + v * Lb[i], 0));
        if (tFamily) { QM /= m; QMdf = [m, r.ddf]; QMp = Tail.pfUpper(QM, m, r.ddf); } else { QMdf = [m, null]; QMp = Tail.pchisqUpper(QM, m); }
      }
    }
    return { rows, QM, QMdf, QMp, m };
  }
  const numTxt = (v) => String(Number(Number(v).toPrecision(6)));
  function hypText(row, names, rhs) {
    const parts = [];
    row.forEach((v, j) => {
      if (!v) return;
      const a = Math.abs(v), term = (a === 1 ? '' : numTxt(a) + '*') + names[j];
      parts.push(parts.length ? (v < 0 ? ' - ' : ' + ') + term : (v < 0 ? '-' : '') + term);
    });
    return (parts.join('') || '0') + ' = ' + numTxt(rhs || 0);
  }

  /**
   * termTests(r, terms): for every categorical moderator, the Wald test of its coefficients (anova(res, btt = ...)),
   * and every pairwise difference between its levels (later level minus earlier level).
   */
  function termTests(r, terms) {
    const p = r.beta.length, out = [];
    for (const t of terms) {
      if (t.type !== 'factor') continue;
      const unit = (j) => { const row = new Array(p).fill(0); row[j] = 1; return row; };
      const wald = hypotheses(r, t.coef.map(unit));
      const L = [], labels = [];
      for (let a = 0; a < t.levels.length; a++) for (let b = a + 1; b < t.levels.length; b++) {
        const row = new Array(p).fill(0);
        row[t.coef[b - 1]] = 1; if (a > 0) row[t.coef[a - 1]] = -1;
        L.push(row); labels.push(t.levels[b] + ' − ' + t.levels[a]);
      }
      const pairs = hypotheses(r, L).rows.map((h, i) => Object.assign(h, { label: labels[i] }));
      out.push({ name: t.name, levels: t.levels, btt: t.coef.map((j) => j + 1), QM: wald.QM, QMdf: wald.QMdf, QMp: wald.QMp, pairs });
    }
    return out;
  }

  /**
   * splineTests(r, terms): for every spline moderator the Wald test of all its coefficients (is there any
   * association), of the non-linear ones (is a straight line enough), and the fitted curve as the difference from
   * the moderator's median, which does not depend on the other moderators: at the smallest value, the knots and the
   * largest value (points), and on an even grid of 41 values for the plot (curve). All by anova(res, X = ...).
   */
  function splineTests(r, terms) {
    const p = r.beta.length, out = [];
    for (const t of terms) {
      if (t.type !== 'rcs') continue;
      const unit = (j) => { const row = new Array(p).fill(0); row[j] = 1; return row; };
      const all = hypotheses(r, t.coef.map(unit)), nl = hypotheses(r, t.coef.slice(1).map(unit));
      const sorted = t.values.slice().sort(cmpNum), n = sorted.length, ref = n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
      const b0 = rcsBasis(ref, t.knots);
      const rowAt = (v) => { const row = new Array(p).fill(0), b = rcsBasis(v, t.knots); t.coef.forEach((j, q) => { row[j] = b[q] - b0[q]; }); return row; };
      const at = Array.from(new Set([sorted[0]].concat(t.knots, [sorted[n - 1]]))).sort(cmpNum).filter((v) => v !== ref);
      const grid = seqLen(sorted[0], sorted[n - 1], 41);
      const pick = (vals) => { const rows = vals.map(rowAt), H = hypotheses(r, rows).rows; return vals.map((v, i) => ({ x: v, L: rows[i], estimate: H[i].estimate, se: H[i].se, ci_lb: H[i].ci_lb, ci_ub: H[i].ci_ub, p: H[i].p })); };
      out.push({ name: t.name, knots: t.knots.slice(), knotNote: t.knotNote, reference: ref, btt: t.coef.map((j) => j + 1),
        QM: all.QM, QMdf: all.QMdf, QMp: all.QMp, nonlinear: { QM: nl.QM, QMdf: nl.QMdf, QMp: nl.QMp, btt: t.coef.slice(1).map((j) => j + 1) },
        points: pick(at), curve: pick(grid), range: [sorted[0], sorted[n - 1]] });
    }
    return out;
  }

  // determinant by elimination with partial pivoting; 1 for the empty matrix, as R
  function det(A) {
    const n = A.length, M = A.map((r) => r.slice()); let d = 1;
    for (let c = 0; c < n; c++) {
      let piv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      if (M[piv][c] === 0) return 0;
      if (piv !== c) { [M[c], M[piv]] = [M[piv], M[c]]; d = -d; }
      d *= M[c][c];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let j = c; j < n; j++) M[r][j] -= f * M[c][j]; }
    }
    return d;
  }
  /**
   * collinearity(r, terms): metafor's vif(res) and vif(res, btt = ...). From the correlation matrix R of the
   * coefficient estimates without the intercept: VIF of a set S of coefficients = det(R[S,S]) det(R[-S,-S]) / det(R).
   * For one coefficient this is the usual variance inflation factor; for the coefficients of one moderator the
   * generalised factor (Fox and Monette 1992). SIF = VIF^(1/(2m)): by how much the confidence region is stretched
   * per dimension. Returns null when the model has fewer than two moderator coefficients.
   */
  function collinearity(r, terms) {
    const q = r.beta.length - 1;
    if (q < 2) return null;
    const sd = []; for (let j = 1; j <= q; j++) sd.push(Math.sqrt(r.vb[j][j]));
    const Rm = sd.map((si, i) => sd.map((sj, j) => r.vb[i + 1][j + 1] / (si * sj))), dAll = det(Rm);
    const sub = (idx) => idx.map((i) => idx.map((j) => Rm[i][j]));
    const gv = (set) => { const rest = []; for (let i = 0; i < q; i++) if (!set.includes(i)) rest.push(i); return det(sub(set)) * det(sub(rest)) / dAll; };
    const coef = []; for (let j = 0; j < q; j++) { const v = gv([j]); coef.push({ name: r.names[j + 1], vif: v, sif: Math.sqrt(v) }); }
    const sets = (terms || []).filter((t) => t.coef.length > 1 && t.coef.length < q).map((t) => { const m = t.coef.length, v = gv(t.coef.map((j) => j - 1));
      return { name: t.name, btt: t.coef.map((j) => j + 1), m, gvif: v, gsif: Math.pow(v, 1 / (2 * m)) }; });
    // one line per moderator: its VIF (one coefficient) or generalised VIF (several)
    const byTerm = (terms || []).map((t) => { const m = t.coef.length, set = sets.find((x) => x.name === t.name);
      const v = m === 1 ? coef[t.coef[0] - 1].vif : set ? set.gvif : 1;
      return { name: t.name, type: t.type, m, vif: v, sif: Math.pow(v, 1 / (2 * m)) }; });
    return { coef, terms: sets, byTerm, max: byTerm.length ? Math.max.apply(null, byTerm.map((c) => c.sif)) : NaN };
  }

  /**
   * levelMeans(r, terms): when the only moderator is one categorical column, the estimated average effect in each
   * level (intercept, and intercept + coefficient), as predict(res, newmods = diag(levels - 1)).
   */
  function levelMeans(r, terms) {
    if (terms.length !== 1 || terms[0].type !== 'factor') return null;
    const t = terms[0], p = r.beta.length;
    const L = t.levels.map((_, l) => { const row = new Array(p).fill(0); row[0] = 1; if (l > 0) row[t.coef[l - 1]] = 1; return row; });
    return hypotheses(r, L).rows.map((h, l) => ({ level: t.levels[l], estimate: h.estimate, se: h.se, ci_lb: h.ci_lb, ci_ub: h.ci_ub,
      pi_lb: h.estimate - r.crit * Math.sqrt(h.se * h.se + r.tau2), pi_ub: h.estimate + r.crit * Math.sqrt(h.se * h.se + r.tau2) }));
  }

  // Hypothesis rows typed by the user: p numbers per line, optionally "= value" at the end.
  function parseHypotheses(text, p) {
    const L = [], rhs = [];
    String(text || '').split(/\r?\n/).forEach((raw, i) => {
      const t = raw.trim(); if (!t || t.startsWith('#')) return;
      const eq = t.split('=');
      if (eq.length > 2) fail('Hypotheses, line ' + (i + 1) + ': more than one "=".');
      const cells = eq[0].trim().split(/\s*[,\t]\s*|\s+/).filter((c) => c !== '');
      if (cells.length !== p) fail('Hypotheses, line ' + (i + 1) + ': ' + cells.length + ' numbers, but the model has ' + p + ' coefficients (intercept first).');
      const row = cells.map((c) => { if (!isNum(c)) fail('Hypotheses, line ' + (i + 1) + ': "' + c.slice(0, 20) + '" is not a number.'); return Number(c); });
      if (row.every((v) => v === 0)) fail('Hypotheses, line ' + (i + 1) + ': every coefficient is 0.');
      let r0 = 0;
      if (eq.length === 2) { const c = eq[1].trim(); if (!isNum(c)) fail('Hypotheses, line ' + (i + 1) + ': the value after "=" ("' + c.slice(0, 20) + '") is not a number.'); r0 = Number(c); }
      L.push(row); rhs.push(r0);
    });
    return { L, rhs };
  }

  // ---- permutation test ---------------------------------------------------------------------------------------
  // Number of distinct permutations of the rows of the model matrix: k! / prod(n_g!) over groups of equal rows.
  function exactIterations(mods, k) {
    if (!mods[0] || !mods[0].length) return Math.pow(2, k);
    const count = new Map();
    mods.forEach((r) => { const key = r.join('\u0001'); count.set(key, (count.get(key) || 0) + 1); });
    let logN = 0; for (let i = 2; i <= k; i++) logN += Math.log(i);
    count.forEach((n) => { for (let i = 2; i <= n; i++) logN -= Math.log(i); });
    return logN > 34 ? Infinity : Math.round(Math.exp(logN));
  }
  // Next permutation in lexicographic order of an integer array with repeats; false after the last.
  function nextPerm(a) {
    let i = a.length - 2; while (i >= 0 && a[i] >= a[i + 1]) i--;
    if (i < 0) return false;
    let j = a.length - 1; while (a[j] <= a[i]) j--;
    let t = a[i]; a[i] = a[j]; a[j] = t;
    for (let l = i + 1, r = a.length - 1; l < r; l++, r--) { t = a[l]; a[l] = a[r]; a[r] = t; }
    return true;
  }
  // xoshiro128** seeded by splitmix32: reproducible random permutations (not R's stream).
  function rng(seed) {
    let h = (seed >>> 0) || 1;
    const sm = () => { h = (h + 0x9e3779b9) | 0; let z = h; z = Math.imul(z ^ (z >>> 16), 0x85ebca6b); z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35); return (z ^ (z >>> 16)) >>> 0; };
    let a = sm(), b = sm(), c = sm(), d = sm();
    return () => {
      const r = Math.imul(((Math.imul(b, 5) << 7) | (Math.imul(b, 5) >>> 25)), 9) >>> 0, t = b << 9;
      c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = (d << 11) | (d >>> 21);
      return r / 4294967296;
    };
  }

  /**
   * permutest(input, { exact, iter, seed }): metafor::permutest(res, exact, iter) for the model
   * AlmMetaRegEstimators.fit(input) fits. input.mods may have no columns (intercept-only model: signs of yi are
   * flipped). Returns { exact, iterations, exactIterations, failed, pval: one per coefficient, QMp }.
   * Every permutation refits the model with the same estimator and test; a refit that fails is left out, as in R.
   * Undefined statistics are omitted separately for each test; an undefined observed statistic gives NaN.
   * p = share of permutations with |statistic| >= |observed| - sqrt(eps)  (two-sided, p2defn "abs", stat "test").
   */
  function permutest(input, opts) {
    opts = opts || {};
    const k = input.yi.length, q = input.mods[0] ? input.mods[0].length : 0;
    const iter = Math.round(opts.iter === undefined ? 1000 : opts.iter);
    if (!(iter >= 2) || !Number.isFinite(iter)) fail('Permutations: the number of iterations must be at least 2.');
    if (iter > 1e6) fail('Permutations: at most 1,000,000 iterations.');
    const base = { yi: input.yi, vi: input.vi, mods: input.mods, names: input.names, method: input.method, test: input.test, allowNull: true, lean: true };
    const obs = E.fit(base), p = obs.coef.length;
    const zObs = obs.coef.map((c) => c.stat), nEx = exactIterations(input.mods, k);
    let exact = !!opts.exact || nEx <= iter;
    if (exact && !(nEx <= EXACT_LIMIT)) fail('An exact test needs ' + (Number.isFinite(nEx) ? nEx.toLocaleString('en-US') : 'more than 10^14') + ' permutations (limit ' + EXACT_LIMIT.toLocaleString('en-US') + '). Untick "exact" to draw random permutations.');
    const n = exact ? nEx : iter;
    const ge = new Array(p).fill(0), valid = new Array(p).fill(0);
    let geQ = 0, validQ = 0, done = 0, failed = 0;
    // Infinite test statistics are defined (e.g. a nonzero coefficient with zero KH SE).
    const defined = (v) => typeof v === 'number' && !Number.isNaN(v);
    const tally = (r) => {
      done++;
      for (let j = 0; j < p; j++) if (defined(r.coef[j].stat)) {
        valid[j]++;
        if (Math.abs(r.coef[j].stat) >= Math.abs(zObs[j]) - COMPTOL) ge[j]++;
      }
      if (defined(r.QM)) {
        validQ++;
        if (r.QM >= obs.QM - COMPTOL) geQ++;
      }
    };
    const refit = (yi, mods) => { try { tally(E.fit(Object.assign({}, base, { yi, mods }))); } catch (e) { if (!e.refusal) throw e; failed++; } };
    if (q === 0) {
      if (exact) {
        for (let s = 0; s < n; s++) refit(input.yi.map((y, i) => (((s >>> i) & 1) ? -y : y)), input.mods);
      } else {
        const u = rng(opts.seed === undefined ? 1234 : opts.seed);
        tally(obs);
        while (done < n && failed < 10 * n) refit(input.yi.map((y) => (u() < 0.5 ? -y : y)), input.mods);
      }
    } else if (exact) {
      // group index of each row; permute the indices over the studies
      const keys = input.mods.map((r) => r.join('\u0001')), uniq = Array.from(new Set(keys)), rowOf = uniq.map((u) => input.mods[keys.indexOf(u)]);
      const a = keys.map((u) => uniq.indexOf(u)).sort((x, y) => x - y);
      do { refit(input.yi, a.map((g) => rowOf[g])); } while (nextPerm(a));
    } else {
      const u = rng(opts.seed === undefined ? 1234 : opts.seed), idx = input.mods.map((_, i) => i);
      tally(obs);
      while (done < n && failed < 10 * n) {
        for (let i = k - 1; i > 0; i--) { const j = Math.floor(u() * (i + 1)), t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
        refit(input.yi, idx.map((i) => input.mods[i]));
      }
    }
    if (!done) fail('Permutation test: no permutation could be fitted.');
    return { exact, iterations: done, requested: n, exactIterations: nEx, failed,
      pval: ge.map((g, j) => defined(zObs[j]) ? g / valid[j] : NaN), QMp: defined(obs.QM) ? geQ / validQ : NaN,
      zval: zObs, QM: obs.QM, names: obs.names, seed: exact ? null : (opts.seed === undefined ? 1234 : opts.seed) };
  }

  // ---- R script and CSV -------------------------------------------------------------------------------------------
  const rstr = (s) => '"' + String(s) + '"';
  function rScript(input) {
    // input: { yi, sei, x (or null), columns, method, test, L, rhs, perm: { exact, iter } | null, control }
    const cols = ['  yi  = c(' + input.yi.join(', ') + ')', '  sei = c(' + input.sei.join(', ') + ')'];
    const rhsTerms = [];
    if (input.x) { cols.push('  x = c(' + input.x.join(', ') + ')'); rhsTerms.push('x'); }
    for (const c of input.columns) {
      if (c.type === 'numeric' || c.type === 'rcs') cols.push('  ' + c.name + ' = c(' + c.values.join(', ') + ')');
      else cols.push('  ' + c.name + ' = factor(c(' + c.codes.map((i) => rstr(c.levels[i])).join(', ') + '),\n    levels = c(' + c.levels.map(rstr).join(', ') + '))');
      rhsTerms.push(c.type === 'rcs' ? 'rcs(' + c.name + ', c(' + c.knots.join(', ') + '))' : c.name);
    }
    // Pass columns as a list so names such as row.names cannot bind data.frame's formal arguments.
    const hasSpline = input.columns.some((c) => c.type === 'rcs');
    const lines = ['library(metafor)'].concat(hasSpline ? ['library(rms)   # rcs(): restricted cubic spline; the knots are written out, so R uses the same ones'] : []).concat(['dat <- data.frame(list(', cols.join(',\n'), '))',
      'res <- rma(yi, sei = sei, ' + (rhsTerms.length ? 'mods = ~ ' + rhsTerms.join(' + ') + ', ' : '') + 'data = dat, method = "' + input.method + '", test = "' + input.test + '",',
      '           control = list(' + input.control + '))', 'res']);
    const bttTxt = (coef) => (coef.length > 1 ? (coef[0] + 1) + ':' + (coef[coef.length - 1] + 1) : String(coef[0] + 1));
    (input.terms || []).forEach((t) => {
      if (t.type !== 'rcs') return;
      lines.push('anova(res, btt = ' + bttTxt(t.coef) + ')   # any association with ' + t.name);
      lines.push('anova(res, btt = ' + bttTxt(t.coef.slice(1)) + ')   # non-linear part of ' + t.name);
    });
    const nMod = (input.x ? 1 : 0) + (input.terms || []).reduce((s2, t) => s2 + t.coef.length, 0);
    if (nMod >= 2) {
      lines.push('vif(res)   # variance inflation factors');
      (input.terms || []).forEach((t) => { if (t.coef.length > 1 && t.coef.length < nMod) lines.push('vif(res, btt = ' + bttTxt(t.coef) + ')   # generalised factor for ' + t.name); });
    }
    (input.terms || []).forEach((t) => {
      if (t.type !== 'factor') return;
      lines.push('anova(res, btt = ' + (t.coef.length > 1 ? (t.coef[0] + 1) + ':' + (t.coef[t.coef.length - 1] + 1) : String(t.coef[0] + 1)) + ')   # all coefficients of ' + t.name);
    });
    if (input.L && input.L.length) {
      lines.push('anova(res, X = rbind(' + input.L.map((r) => 'c(' + r.join(', ') + ')').join(', ') + ')' +
        (input.rhs.some((v) => v !== 0) ? ', rhs = c(' + input.rhs.join(', ') + ')' : '') + ')');
    }
    if (input.perm) {
      lines.push(input.perm.exact ? 'permutest(res, exact = TRUE)' : 'set.seed(1234)\npermutest(res, iter = ' + input.perm.iter + ')   # random permutations: p-values differ from the page\'s by simulation error');
    }
    return lines.join('\n');
  }
  function csvCell(v) {
    if (v === null || v === undefined) return 'NA';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : (Number.isNaN(v) ? 'NaN' : String(v));
    let s = String(v); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(res) {
    const r = res.fit, df = r.ddf === null ? 'NA' : r.ddf;
    const rows = [['section', 'term', 'estimate', 'se', 'statistic', 'df1', 'df2', 'p', 'ci_lb', 'ci_ub', 'p_permutation']];
    r.coef.forEach((c, j) => rows.push(['coefficient', c.name, c.estimate, c.se, c.stat, df, '', c.p, c.ci_lb, c.ci_ub, res.perm ? res.perm.pval[j] : '']));
    rows.push(['test', r.k - r.p + 1 === r.k ? 'QM_intercept' : 'QM_moderators', r.QM, '', r.QM, r.QMdf[0], r.ddf === null ? '' : r.ddf, r.QMp, '', '', res.perm ? res.perm.QMp : '']);
    rows.push(['test', 'QE', r.QE, '', r.QE, r.QEdf, '', r.QEp, '', '', '']);
    rows.push(['heterogeneity', 'tau2', r.tau2, r.se_tau2, '', '', '', '', '', '', '']);
    rows.push(['heterogeneity', 'I2_percent', r.I2, '', '', '', '', '', '', '', '']);
    rows.push(['heterogeneity', 'R2_percent', r.R2, '', '', '', '', '', '', '', '']);
    for (const t of res.terms) {
      rows.push(['moderator_test', t.name, t.QM, '', t.QM, t.QMdf ? t.QMdf[0] : null, t.QMdf ? (t.QMdf[1] === null ? '' : t.QMdf[1]) : null, t.QMp, '', '', '']);
      for (const h of t.pairs) rows.push(['pairwise', t.name + ': ' + h.label.replace(' − ', ' - '), h.estimate, h.se, h.stat, df, '', h.p, h.ci_lb, h.ci_ub, '']);
    }
    for (const sp of (res.splines || [])) {
      rows.push(['spline_test', sp.name + ' (all coefficients)', sp.QM, '', sp.QM, sp.QMdf[0], sp.QMdf[1] === null ? '' : sp.QMdf[1], sp.QMp, '', '', '']);
      rows.push(['spline_test', sp.name + ' (non-linear)', sp.nonlinear.QM, '', sp.nonlinear.QM, sp.nonlinear.QMdf[0], sp.nonlinear.QMdf[1] === null ? '' : sp.nonlinear.QMdf[1], sp.nonlinear.QMp, '', '', '']);
      rows.push(['spline_knots', sp.name + ': ' + sp.knots.join(' | '), '', '', '', '', '', '', '', '', '']);
      for (const c of sp.curve) rows.push(['spline_curve', sp.name + ' = ' + c.x + ' vs ' + sp.reference, c.estimate, c.se, '', df, '', c.p, c.ci_lb, c.ci_ub, '']);
    }
    if (res.vif) {
      for (const c of res.vif.coef) rows.push(['vif', c.name, c.vif, '', c.sif, 1, '', '', '', '', '']);
      for (const t of res.vif.terms) rows.push(['gvif', t.name, t.gvif, '', t.gsif, t.m, '', '', '', '', '']);
    }
    if (res.means) for (const m of res.means) rows.push(['level_mean', m.level, m.estimate, m.se, '', df, '', '', m.ci_lb, m.ci_ub, '']);
    if (res.hyp) {
      for (const h of res.hyp.rows) rows.push(['hypothesis', h.hyp, h.estimate, h.se, h.stat, df, '', h.p, h.ci_lb, h.ci_ub, '']);
      if (res.hyp.QM !== null) rows.push(['hypothesis_joint', 'all rows', res.hyp.QM, '', res.hyp.QM, res.hyp.QMdf[0], res.hyp.QMdf[1] === null ? '' : res.hyp.QMdf[1], res.hyp.QMp, '', '', '']);
    }
    rows.push(['model', 'method=' + r.method + ' test=' + r.test + ' k=' + r.k + (res.perm ? ' permutations=' + res.perm.iterations + (res.perm.exact ? ' (exact)' : ' (random, seed ' + res.perm.seed + ')') : ''), '', '', '', '', '', '', '', '', '']);
    return rows.map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
  }

  /** analyse({ yi, vi, x (or null), columns, method, test, hypText, perm }) -> everything the panel shows. */
  function analyse(a) {
    const k = a.yi.length, D = buildDesign(a.columns, k);
    const mods = a.yi.map((_, i) => (a.x ? [a.x[i]] : []).concat(D.mods[i]));
    const names = (a.x ? ['x'] : []).concat(D.names);
    const terms = D.terms.map((t) => Object.assign({}, t, { coef: t.coef.map((j) => j + (a.x ? 1 : 0)) }));
    const input = { yi: a.yi, vi: a.vi, mods, names, method: a.method, test: a.test, allowNull: true };
    const fit = E.fit(input);
    const H = parseHypotheses(a.hypText, fit.beta.length);
    const allTerms = (a.x ? [{ name: 'x', type: 'numeric', coef: [1] }] : []).concat(terms);
    return { input, fit, terms: termTests(fit, terms), splines: splineTests(fit, terms), vif: collinearity(fit, allTerms), designTerms: terms, means: a.x ? null : levelMeans(fit, terms),
      hyp: H.L.length ? hypotheses(fit, H.L, H.rhs) : null, L: H.L, rhs: H.rhs,
      perm: a.perm ? permutest(input, a.perm) : null };
  }

  const api = { parseColumns, buildDesign, rcsKnots, rcsBasis, splineTests, collinearity, hypotheses, termTests, levelMeans, parseHypotheses, permutest, exactIterations, rScript, toCSV, analyse,
    EXACT_LIMIT, _nextPerm: nextPerm, _rowRank: rowRank };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.AlmMetaRegFactors = api;

  // ---- Panel ------------------------------------------------------------------------------------------------
  if (typeof document === 'undefined') return;
  function init() {
    const mount = document.getElementById('alm-facpanel');
    if (!mount || mount.dataset.ready) return;
    mount.dataset.ready = '1';
    mount.innerHTML =
      '<h2 id="mrfac-title">Categorical moderators, splines, contrasts, collinearity and permutation tests (metafor <code>rma</code>, <code>anova</code>, <code>vif</code>, <code>permutest</code>)</h2>' +
      '<p>Refits the studies the page analysed with moderators that may be categories (for example <code>setting</code> with values <code>hospital</code>, <code>community</code>). ' +
      'Categories use treatment coding with explicit levels: numeric codes by value, text by lowercase then original UTF-16 character order (for example, A before a). The first level is the reference. ' +
      'R\'s default <code>factor()</code> order depends on its locale; the exported script supplies the displayed levels explicitly. The results above do not change.</p>' +
      '<div class="mrfac-row"><label for="mrfac-method">τ² estimator</label> <select id="mrfac-method">' +
      E.METHODS.map((m) => '<option value="' + m + '">' + m + '</option>').join('') + '</select> ' +
      '<label for="mrfac-test">Test</label> <select id="mrfac-test">' +
      '<option value="z">z (normal; QM chi-square)</option><option value="t">t (Student t, k − p df; QM F)</option>' +
      '<option value="knha">knha (Knapp-Hartung)</option><option value="adhoc">adhoc (Knapp-Hartung, scale at least 1)</option></select> ' +
      '<label><input type="checkbox" id="mrfac-usex" checked> Keep the numeric moderator <code>x</code> from the data above in the model</label></div>' +
      '<label for="mrfac-cols">Moderator columns</label>' +
      '<p id="mrfac-cols-hint" class="mrfac-hint">Header line of names, then one line per study in the same order as the studies above, comma-separated. A column of words is categorical; a column of numbers is numeric. ' +
      'Write <code>factor(grade)</code> to treat number codes as categories, <code>group[ref=placebo]</code> to choose the reference level, and <code>rcs(dose, 3)</code> for a smooth curve instead of a straight line (restricted cubic spline with 3 knots; <code>rcs(dose, c(1, 5, 9))</code> sets the knots). Leave empty (and untick the box above) for the model without moderators.</p>' +
      '<textarea id="mrfac-cols" spellcheck="false" rows="5" aria-describedby="mrfac-cols-hint"></textarea>' +
      '<label for="mrfac-hyp">Linear hypotheses (optional)</label>' +
      '<p id="mrfac-hyp-hint" class="mrfac-hint">One line per hypothesis: one number per coefficient in the order of the results table (intercept first), optionally <code>= value</code>. ' +
      'For example <code>0, 1, -1</code> tests whether the second and third coefficients are equal. Fit once to see the coefficient order.</p>' +
      '<textarea id="mrfac-hyp" spellcheck="false" rows="2" aria-describedby="mrfac-hyp-hint"></textarea>' +
      '<fieldset class="mrfac-row"><legend>Permutation test</legend>' +
      '<label><input type="checkbox" id="mrfac-perm"> Run it</label> ' +
      '<label for="mrfac-iter">Random permutations</label> <input type="number" id="mrfac-iter" min="2" max="1000000" step="1" value="1000"> ' +
      '<label><input type="checkbox" id="mrfac-exact"> Exact (all distinct permutations)</label>' +
      '<p class="mrfac-hint">As in R, the test is exact without asking when the number of distinct permutations is no larger than the number requested.</p></fieldset>' +
      '<div><button type="button" id="mrfac-run">Fit with these moderators</button> <button type="button" id="mrfac-csv" disabled>Download CSV</button></div>' +
      '<p id="mrfac-status" role="status" aria-live="polite">Not fitted for the current input.</p>' +
      '<div id="mrfac-out"></div>';
    const $ = (id) => document.getElementById(id);
    let current = null, usedStudies = null;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (v, d) => (v === null || v === undefined) ? 'NA' : (Number.isFinite(v) ? v.toFixed(d === undefined ? 4 : d) : String(v));
    // A p-value that underflows to 0 (Q = 1e5, z = 40) is below 1e-300, not zero: the tail functions are exact down to about 1e-320.
    const fp = (v) => (Number.isFinite(v) ? (v < 1e-4 ? (v === 0 ? '< 1e-300' : v.toExponential(2)) : v.toFixed(4)) : 'NA');
    const pe = (v) => (v === 0 ? 'p < 1e-300' : 'p = ' + fp(v));
    function clear(msg) {
      current = null; usedStudies = null;
      $('mrfac-out').innerHTML = ''; $('mrfac-csv').disabled = true;
      $('mrfac-status').textContent = msg || 'Not fitted for the current input.';
      $('mrfac-status').classList.remove('mrfac-refused');
    }
    function mainDataRows() {
      const el = $('f-data'); let n = 0, first = true;
      String(el ? el.value : '').split(/\r?\n/).forEach((raw) => {
        const t = raw.trim(); if (!t || t.startsWith('#')) return;
        const parts = t.split(/\s*[,\t]\s*/);
        const header = first && parts.length === 4 && parts.every((x, j) => x.toLowerCase() === ['label', 'estimate', 'se', 'moderator'][j]);
        first = false; if (!header) n++;
      });
      return n;
    }
    function run() {
      clear();
      try {
        const studies = typeof window._almLastStudies === 'function' ? window._almLastStudies() : [];
        if (!studies || !studies.length) fail('No studies: enter data above (label, estimate, SE, moderator).');
        const columns = parseColumns($('mrfac-cols').value, studies.length);
        if (columns.length && mainDataRows() !== studies.length) fail('Some rows above were skipped (see Notes), so the moderator rows cannot be matched to studies. Fix those rows first.');
        const useX = $('mrfac-usex').checked;
        const a = { yi: studies.map((s) => s.est), vi: studies.map((s) => s.v), x: useX ? studies.map((s) => s.x) : null, columns,
          method: $('mrfac-method').value, test: $('mrfac-test').value, hypText: $('mrfac-hyp').value,
          perm: $('mrfac-perm').checked ? { exact: $('mrfac-exact').checked, iter: Number($('mrfac-iter').value) } : null };
        const res = analyse(a);
        res.sei = studies.map((s) => s.se); res.x = a.x; res.columns = columns;
        current = res; usedStudies = studies;
        render(res);
        $('mrfac-csv').disabled = false;
        $('mrfac-status').textContent = 'Fitted: k = ' + res.fit.k + ', ' + res.fit.p + ' coefficients, τ² (' + res.fit.method + ') = ' + fmt(res.fit.tau2) + ', test = ' + res.fit.test +
          (res.perm ? '; ' + (res.perm.exact ? 'exact permutation test, ' : 'random permutation test, ') + res.perm.iterations.toLocaleString('en-US') + ' permutations' : '') + '.';
      } catch (e) {
        if (!e.refusal) throw e;
        clear('Not fitted: ' + e.message);
        $('mrfac-status').classList.add('mrfac-refused');
      }
    }
    function render(res) {
      const r = res.fit, stat = r.ddf === null ? 'z' : 't', dfTxt = r.ddf === null ? '' : ' (df = ' + r.ddf + ')', pm = res.perm;
      let h = '<table id="mrfac-coef"><caption>Model results' + esc(dfTxt) + '</caption><thead><tr><th scope="col">Term</th><th scope="col">Estimate</th><th scope="col">SE</th><th scope="col">' + stat +
        '</th><th scope="col">p</th>' + (pm ? '<th scope="col">Permutation p</th>' : '') + '<th scope="col">95% CI</th></tr></thead><tbody>';
      r.coef.forEach((c, j) => { h += '<tr><th scope="row">' + esc(c.name) + '</th><td>' + fmt(c.estimate) + '</td><td>' + fmt(c.se) + '</td><td>' + fmt(c.stat, 3) + '</td><td>' + fp(c.p) + '</td>' +
        (pm ? '<td>' + fp(pm.pval[j]) + '</td>' : '') + '<td>[' + fmt(c.ci_lb) + ', ' + fmt(c.ci_ub) + ']</td></tr>'; });
      h += '</tbody></table>';
      const qmTxt = (QM, df) => (!df || QM === null || Number.isNaN(QM)) ? 'Unavailable' :
        (df[1] === null ? 'QM(df = ' + df[0] + ') = ' + fmt(QM) : 'F(df1 = ' + df[0] + ', df2 = ' + df[1] + ') = ' + fmt(QM));
      h += '<dl id="mrfac-het">' +
        '<dt>τ² (residual)</dt><dd data-mrfac="tau2">' + fmt(r.tau2) + ' (SE = ' + fmt(r.se_tau2) + ')</dd>' +
        '<dt>I² (residual)</dt><dd data-mrfac="I2">' + fmt(r.I2, 2) + '%</dd>' +
        (r.p > 1 ? '<dt>R² (heterogeneity accounted for)</dt><dd data-mrfac="R2">' + (r.R2 === null ? esc(r.r2note) : fmt(r.R2, 2) + '%' + (r.r2note ? ' (' + esc(r.r2note) + ')' : '')) + '</dd>' : '') +
        '<dt>Test for residual heterogeneity</dt><dd data-mrfac="QE">QE(df = ' + r.QEdf + ') = ' + fmt(r.QE) + ', ' + pe(r.QEp) + '</dd>' +
        '<dt>' + (r.p > 1 ? 'Test of moderators (coefficients 2:' + r.p + ')' : 'Test of the average effect') + '</dt><dd data-mrfac="QM">' + qmTxt(r.QM, r.QMdf) + ', ' + pe(r.QMp) +
        (pm ? '; permutation ' + pe(pm.QMp) : '') + '</dd>';
      if (pm) h += '<dt>Permutation test</dt><dd data-mrfac="perm">' + (pm.exact ? 'Exact: all ' + pm.iterations.toLocaleString('en-US') + ' distinct ' + (r.p > 1 ? 'permutations of the moderator rows' : 'sign patterns of the estimates')
        : pm.iterations.toLocaleString('en-US') + ' random ' + (r.p > 1 ? 'permutations' : 'sign patterns') + ' (the observed one included; seed ' + pm.seed + '; an exact test would need ' +
          (Number.isFinite(pm.exactIterations) ? pm.exactIterations.toLocaleString('en-US') : 'more than 10^14') + '). R draws other random permutations, so its p-values differ by simulation error') +
        (pm.failed ? '; ' + pm.failed + ' refit' + (pm.failed > 1 ? 's' : '') + ' failed and ' + (pm.failed > 1 ? 'were' : 'was') + ' left out, as in R' : '') + '.</dd>';
      h += '</dl>';
      for (const t of res.terms) {
        h += '<table class="mrfac-term" data-term="' + esc(t.name) + '"><caption>' + esc(t.name) + ': ' + t.levels.length + ' levels (reference ' + esc(t.levels[0]) + '). All coefficients (' +
          (t.btt.length > 1 ? t.btt[0] + ':' + t.btt[t.btt.length - 1] : t.btt[0]) + ') together: ' + qmTxt(t.QM, t.QMdf) + ', ' + pe(t.QMp) + '. Differences between levels:</caption>' +
          '<thead><tr><th scope="col">Difference</th><th scope="col">Estimate</th><th scope="col">SE</th><th scope="col">' + stat + '</th><th scope="col">p</th><th scope="col">95% CI</th></tr></thead><tbody>';
        for (const p of t.pairs) h += '<tr><th scope="row">' + esc(p.label) + '</th><td>' + fmt(p.estimate) + '</td><td>' + fmt(p.se) + '</td><td>' + fmt(p.stat, 3) + '</td><td>' + fp(p.p) + '</td><td>[' + fmt(p.ci_lb) + ', ' + fmt(p.ci_ub) + ']</td></tr>';
        h += '</tbody></table>';
        if (t.pairs.length > 1) h += '<p class="mrfac-hint">The ' + t.pairs.length + ' p-values are not adjusted for multiple comparisons.</p>';
      }
      for (const sp of (res.splines || [])) {
        const fx = (v) => String(Number(Number(v).toPrecision(6)));
        h += '<table class="mrfac-spline" data-spline="' + esc(sp.name) + '"><caption>' + esc(sp.name) + ': restricted cubic spline, knots at ' + sp.knots.map(fx).join(', ') +
          '. Any association (coefficients ' + sp.btt[0] + ':' + sp.btt[sp.btt.length - 1] + '): ' + qmTxt(sp.QM, sp.QMdf) + ', ' + pe(sp.QMp) +
          '. Departure from a straight line (' + (sp.nonlinear.btt.length > 1 ? sp.nonlinear.btt[0] + ':' + sp.nonlinear.btt[sp.nonlinear.btt.length - 1] : sp.nonlinear.btt[0]) + '): ' + qmTxt(sp.nonlinear.QM, sp.nonlinear.QMdf) + ', ' + pe(sp.nonlinear.QMp) +
          '. Fitted difference from ' + esc(sp.name) + ' = ' + fx(sp.reference) + ' (the median):</caption>' +
          '<thead><tr><th scope="col">' + esc(sp.name) + '</th><th scope="col">Difference</th><th scope="col">SE</th><th scope="col">p</th><th scope="col">95% CI</th></tr></thead><tbody>';
        for (const q of sp.points) h += '<tr><th scope="row">' + fx(q.x) + '</th><td>' + fmt(q.estimate) + '</td><td>' + fmt(q.se) + '</td><td>' + fp(q.p) + '</td><td>[' + fmt(q.ci_lb) + ', ' + fmt(q.ci_ub) + ']</td></tr>';
        h += '</tbody></table>';
        if (sp.knotNote) h += '<p class="mrfac-hint" data-knotnote="' + esc(sp.name) + '">Knots: ' + esc(sp.knotNote) + '.</p>';
        h += splineSvg(sp, esc, fx);
      }
      if (res.vif && res.vif.byTerm.length > 1) {
        h += '<table id="mrfac-vif"><caption>Collinearity between moderators (metafor <code>vif</code>)</caption><thead><tr><th scope="col">Moderator</th><th scope="col">Coefficients</th><th scope="col">Variance inflation factor</th><th scope="col">Interval widened by (factor)</th></tr></thead><tbody>';
        for (const v of res.vif.byTerm) h += '<tr><th scope="row">' + esc(v.name) + '</th><td>' + v.m + '</td><td>' + fmt(v.vif, 3) + (v.m > 1 ? ' (generalised)' : '') + '</td><td>' + fmt(v.sif, 3) + '</td></tr>';
        h += '</tbody></table><p class="mrfac-hint" id="mrfac-vif-note">1 means the moderator is unrelated to the others. The last column is how much wider its confidence interval is than it would be without the overlap (per coefficient, for a moderator with several). ' +
          (res.vif.max > Math.sqrt(10) ? 'At least one moderator overlaps strongly with the others (inflation factor above 10 per coefficient): its coefficients cannot be separated well from theirs with these studies.' : 'No moderator has a factor above 10 per coefficient, a common warning level.') +
          ' Coefficients within one spline or one categorical moderator are always related to each other, so the factor is given per moderator.</p>';
      }
      if (res.means) {
        h += '<table id="mrfac-means"><caption>Estimated average effect in each level</caption><thead><tr><th scope="col">Level</th><th scope="col">Estimate</th><th scope="col">SE</th><th scope="col">95% CI</th><th scope="col">95% PI</th></tr></thead><tbody>';
        for (const m of res.means) h += '<tr><th scope="row">' + esc(m.level) + '</th><td>' + fmt(m.estimate) + '</td><td>' + fmt(m.se) + '</td><td>[' + fmt(m.ci_lb) + ', ' + fmt(m.ci_ub) + ']</td><td>[' + fmt(m.pi_lb) + ', ' + fmt(m.pi_ub) + ']</td></tr>';
        h += '</tbody></table>';
      }
      if (res.hyp) {
        h += '<table id="mrfac-hyptab"><caption>Linear hypotheses' + (res.hyp.QM !== null ? '. All rows together: ' + qmTxt(res.hyp.QM, res.hyp.QMdf) + ', ' + pe(res.hyp.QMp)
          : '. No joint test: the hypothesis rows or their covariance matrix are singular') + '</caption><thead><tr><th scope="col">Hypothesis</th><th scope="col">Estimate</th><th scope="col">SE</th><th scope="col">' + stat + '</th><th scope="col">p</th><th scope="col">95% CI</th></tr></thead><tbody>';
        for (const p of res.hyp.rows) h += '<tr><th scope="row">' + esc(p.hyp) + '</th><td>' + fmt(p.estimate) + '</td><td>' + fmt(p.se) + '</td><td>' + fmt(p.stat, 3) + '</td><td>' + fp(p.p) + '</td><td>[' + fmt(p.ci_lb) + ', ' + fmt(p.ci_ub) + ']</td></tr>';
        h += '</tbody></table>';
      }
      const control = E.rControl ? E.rControl({ yi: res.input.yi, sei: res.sei }) : 'threshold = 1e-12, tol = 1e-12, maxiter = 10000';
      h += '<details><summary>R script</summary><pre id="mrfac-r">' + esc(rScript({ yi: res.input.yi, sei: res.sei, x: res.x, columns: res.columns, terms: res.designTerms, method: r.method, test: r.test,
        L: res.L, rhs: res.rhs, perm: pm ? { exact: pm.exact, iter: pm.requested } : null, control })) + '</pre></details>';
      $('mrfac-out').innerHTML = h;
    }
    // the fitted curve with its confidence band, as differences from the median; knots as ticks; text alternative in the table above
    function splineSvg(sp, esc, fx) {
      const W = 640, H = 300, L = 62, Rg = 14, T = 14, B = 44, xs = sp.curve.map((c) => c.x);
      const lo = Math.min.apply(null, sp.curve.map((c) => c.ci_lb)), hi = Math.max.apply(null, sp.curve.map((c) => c.ci_ub));
      if (!(hi > lo) || !sp.curve.every((c) => Number.isFinite(c.ci_lb) && Number.isFinite(c.ci_ub))) return '';
      const pad = (hi - lo) * 0.06, y0 = lo - pad, y1 = hi + pad, x0 = xs[0], x1 = xs[xs.length - 1];
      const X = (v) => L + (v - x0) / (x1 - x0) * (W - L - Rg), Y = (v) => T + (y1 - v) / (y1 - y0) * (H - T - B);
      const f1 = (v) => v.toFixed(1);
      const band = sp.curve.map((c, i) => (i ? 'L' : 'M') + f1(X(c.x)) + ' ' + f1(Y(c.ci_ub))).join(' ') + ' ' + sp.curve.slice().reverse().map((c) => 'L' + f1(X(c.x)) + ' ' + f1(Y(c.ci_lb))).join(' ') + ' Z';
      const line = sp.curve.map((c, i) => (i ? 'L' : 'M') + f1(X(c.x)) + ' ' + f1(Y(c.estimate))).join(' ');
      let g = '<svg class="mrfac-curve" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Fitted curve for ' + esc(sp.name) + ': difference from the median with 95% confidence band; the numbers are in the table above">' +
        '<path d="' + band + '" fill="currentColor" fill-opacity="0.15" stroke="none"/>';
      if (y0 < 0 && y1 > 0) g += '<line x1="' + L + '" x2="' + (W - Rg) + '" y1="' + f1(Y(0)) + '" y2="' + f1(Y(0)) + '" stroke="currentColor" stroke-opacity="0.5" stroke-dasharray="4 3"/>';
      g += '<path d="' + line + '" fill="none" stroke="currentColor" stroke-width="2"/>' +
        '<line x1="' + L + '" x2="' + (W - Rg) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="currentColor"/><line x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (H - B) + '" stroke="currentColor"/>';
      for (const k of sp.knots) if (k >= x0 && k <= x1) g += '<line x1="' + f1(X(k)) + '" x2="' + f1(X(k)) + '" y1="' + (H - B) + '" y2="' + (H - B + 7) + '" stroke="currentColor"/><text x="' + f1(X(k)) + '" y="' + (H - B + 20) + '" text-anchor="middle" font-size="12" fill="currentColor">' + fx(k) + '</text>';
      [x0, x1].forEach((v, i) => { if (!sp.knots.some((k) => Math.abs(X(k) - X(v)) < 34)) g += '<text x="' + f1(X(v)) + '" y="' + (H - B + 20) + '" text-anchor="' + (i ? 'end' : 'start') + '" font-size="12" fill="currentColor">' + fx(v) + '</text>'; });
      [y0 + pad, (y0 + y1) / 2, y1 - pad].forEach((v) => { g += '<text x="' + (L - 6) + '" y="' + f1(Y(v) + 4) + '" text-anchor="end" font-size="12" fill="currentColor">' + Number(v.toPrecision(3)) + '</text>'; });
      g += '<text x="' + ((L + W - Rg) / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="12" fill="currentColor">' + esc(sp.name) + ' (ticks: knots)</text></svg>';
      return g;
    }
    $('mrfac-run').addEventListener('click', run);
    $('mrfac-csv').addEventListener('click', () => {
      if (!current) return;
      const blob = new Blob([toCSV(current)], { type: 'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'meta-regression-factors.csv';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    for (const type of ['input', 'change']) document.addEventListener(type, (e) => {
      const t = e.target; if (!t || !t.closest) return;
      if (t.id === 'f-data' || (t.closest('#alm-facpanel') && t.id !== 'mrfac-run')) { if (current || $('mrfac-status').classList.contains('mrfac-refused')) clear(); }
    }, true);
    const statsWrap = document.getElementById('stats-wrap');
    if (statsWrap && typeof MutationObserver === 'function') new MutationObserver(() => {
      if (current && window._almLastStudies && window._almLastStudies() !== usedStudies) clear();
    }).observe(statsWrap, { childList: true, subtree: true });
    api.last = () => current;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);
