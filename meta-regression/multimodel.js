/* meta-regression/multimodel.js -- multimodel inference over the moderators of a meta-regression.
 *
 * Every subset of the moderators is fitted as a mixed-effects meta-regression (metafor rma(), ML or REML,
 * z tests), the models are ranked by an information criterion, and Akaike weights, the sum of weights of
 * each moderator and model-averaged coefficients are reported: what MuMIn::dredge() + model.avg() + sw()
 * and glmulti's coef() give for rma objects (metafor write-up "Model Selection using the glmulti and MuMIn
 * Packages"). Checked against R in validate/multimodel-reference.R.
 *
 * Global: AlmMultimodel { fit, allSubsets, parse, rCode, toCSV, pnorm, qnorm }.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AlmMultimodel = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
  'use strict';
  const MAX_MODS = 10;
  function refuse(msg) { const e = new Error(msg); e.refusal = true; throw e; }

  // ---- normal distribution ---------------------------------------------------------------------------------
  function pnormUpper(x) {            // P(Z > x), x >= 0
    if (x < 3) {                      // series for the central part
      let term = x, s = x; for (let n = 1; n < 400; n++) { term *= x * x / (2 * n + 1); s += term; if (term < s * 1e-17) break; }
      return 0.5 - s * Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
    }
    let f = 0; for (let n = 200; n >= 1; n--) f = n / (x + f);      // continued fraction for the tail
    return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI) / (x + f);
  }
  function pnorm(x) { return x >= 0 ? 1 - pnormUpper(x) : pnormUpper(-x); }
  function qnorm(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    let x, q, r;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - 0.02425) { q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { q = p - 0.5; r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    for (let i = 0; i < 3; i++) {     // Halley steps to full precision
      const e = (x >= 0 ? -(pnormUpper(x) - (1 - p)) : pnormUpper(-x) - p), u = e * Math.sqrt(2 * Math.PI) * Math.exp(0.5 * x * x);
      x = x - u / (1 + x * u / 2);
    }
    return x;
  }

  // ---- linear algebra (small symmetric positive definite systems) ---------------------------------------------
  function chol(A) {                  // lower triangle; null when not positive definite
    const n = A.length, L = Array.from({ length: n }, () => new Float64Array(n));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = A[i][j]; for (let l = 0; l < j; l++) s -= L[i][l] * L[j][l];
      if (i === j) { if (!(s > 1e-12 * Math.abs(A[i][i]) && s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return L;
  }
  function cholInv(L) {               // inverse of L L'
    const n = L.length, Li = Array.from({ length: n }, () => new Float64Array(n)), inv = Array.from({ length: n }, () => new Float64Array(n));
    for (let j = 0; j < n; j++) { Li[j][j] = 1 / L[j][j]; for (let i = j + 1; i < n; i++) { let s = 0; for (let l = j; l < i; l++) s -= L[i][l] * Li[l][j]; Li[i][j] = s / L[i][i]; } }
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = 0; for (let l = i; l < n; l++) s += Li[l][i] * Li[l][j]; inv[i][j] = inv[j][i] = s; }
    return inv;
  }
  const logdet = (L) => { let s = 0; for (let i = 0; i < L.length; i++) s += Math.log(L[i][i]); return 2 * s; };

  // ---- one mixed-effects meta-regression ----------------------------------------------------------------------
  // y, v: effects and sampling variances; Z: k rows of standardised design (first column 1); method 'ML' | 'REML'.
  // Works in the standardised design; allSubsets() transforms back. Returns the exact maximum of the (restricted)
  // likelihood over tau2 >= 0: Fisher scoring with step halving, to a relative change below 1e-15.
  function fitZ(y, v, Z, method) {
    const k = y.length, p = Z[0].length, reml = method === 'REML';
    const ybar = y.reduce((a, b) => a + b, 0) / k, yc = y.map((t) => t - ybar);       // centred y: better conditioned
    function parts(t2, need) {
      const A = Array.from({ length: p }, () => new Float64Array(p)), A2 = need ? Array.from({ length: p }, () => new Float64Array(p)) : null,
        A3 = need && reml ? Array.from({ length: p }, () => new Float64Array(p)) : null, g = new Float64Array(p), w = new Float64Array(k);
      let sw = 0, sw2 = 0, slog = 0;
      for (let i = 0; i < k; i++) {
        const wi = 1 / (v[i] + t2), zi = Z[i]; w[i] = wi; sw += wi; sw2 += wi * wi; slog += Math.log(v[i] + t2);
        for (let a = 0; a < p; a++) { const za = zi[a] * wi; g[a] += za * yc[i];
          for (let b = 0; b <= a; b++) { const q = za * zi[b]; A[a][b] += q; if (need) { A2[a][b] += q * wi; if (A3) A3[a][b] += q * wi * wi; } } }
      }
      for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) { A[b][a] = A[a][b]; if (need) { A2[b][a] = A2[a][b]; if (A3) A3[b][a] = A3[a][b]; } }
      const L = chol(A); if (!L) refuse('The moderators of a model are linearly dependent.');
      const Ai = cholInv(L), c = new Float64Array(p);
      for (let a = 0; a < p; a++) { let s = 0; for (let b = 0; b < p; b++) s += Ai[a][b] * g[b]; c[a] = s; }
      let rss = 0, s2 = 0;
      for (let i = 0; i < k; i++) { let f = 0; for (let a = 0; a < p; a++) f += Z[i][a] * c[a]; const e = yc[i] - f; rss += w[i] * e * e; s2 += w[i] * w[i] * e * e; }
      let ll = -0.5 * (slog + rss), sc, info;
      if (reml) ll += -0.5 * logdet(L);
      if (need) {
        if (!reml) { sc = -0.5 * sw + 0.5 * s2; info = 0.5 * sw2; }
        else {
          let t1 = 0, t3 = 0, t22 = 0; const M = Array.from({ length: p }, () => new Float64Array(p));
          for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) { let s = 0; for (let l = 0; l < p; l++) s += Ai[a][l] * A2[l][b]; M[a][b] = s; }
          for (let a = 0; a < p; a++) { t1 += M[a][a]; for (let b = 0; b < p; b++) { t3 += Ai[a][b] * A3[b][a]; t22 += M[a][b] * M[b][a]; } }
          sc = -0.5 * (sw - t1) + 0.5 * s2; info = 0.5 * (sw2 - 2 * t3 + t22);
        }
      }
      return { ll, sc, info, c, Ai, L };
    }
    // start: Hedges-type moment value from the unweighted fit, as a sensible positive start
    let t2 = 0; { const vbar = v.reduce((a, b) => a + b, 0) / k; const q0 = parts(1e300 * 0 + vbar * 1e6, false); let rss = 0;
      for (let i = 0; i < k; i++) { let f = 0; for (let a = 0; a < p; a++) f += Z[i][a] * q0.c[a]; rss += (yc[i] - f) ** 2; }
      t2 = Math.max(0, rss / Math.max(1, k - p) - vbar); }
    let cur = parts(t2, true), iter = 0, converged = false;
    for (; iter < 2000; iter++) {
      if (t2 === 0 && cur.sc <= 0) { converged = true; break; }
      let step = cur.sc / cur.info, nt = Math.max(0, t2 + step), nx = parts(nt, true), h = 0;
      while (!(nx.ll >= cur.ll - 1e-14 * Math.abs(cur.ll)) && h < 60) { step /= 2; nt = Math.max(0, t2 + step); nx = parts(nt, true); h++; }
      const change = Math.abs(nt - t2); t2 = nt; cur = nx;
      if (change <= 1e-15 * Math.max(t2, 1e-300) || change === 0) { converged = true; break; }
    }
    if (!converged) {                   // Fisher scoring crawled: finish by bisection on the score
      let lo = 0, hi = Math.max(t2, 1e-300) * 2; while (parts(hi, true).sc > 0 && hi < 1e300) hi *= 2;
      if (parts(lo, true).sc <= 0) t2 = 0; else { for (let i = 0; i < 200; i++) { const mid = 0.5 * (lo + hi); if (parts(mid, true).sc > 0) lo = mid; else hi = mid; } t2 = 0.5 * (lo + hi); }
      cur = parts(t2, true);
    }
    return { tau2: t2, c: cur.c, Vc: cur.Ai, llCore: cur.ll, ybar, iterations: iter };
  }

  // Public single fit on raw columns: X = array of k rows [x1, x2, ...] WITHOUT the intercept (may be empty rows).
  function fit(y, v, X, method) {
    const k = y.length, m = X.length && X[0] ? X[0].length : 0;
    const cols = Array.from({ length: m }, (_, j) => X.map((r) => r[j]));
    const st = standardise(cols, k);
    return finish(y, v, st, st.cols.map((_, j) => j), method || 'ML');
  }
  function standardise(cols, k) {
    const out = { cols: [], mean: [], sd: [] };
    cols.forEach((x) => { const mu = x.reduce((a, b) => a + b, 0) / k; let s = 0; for (const t of x) s += (t - mu) ** 2; const sd = Math.sqrt(s / k);
      out.mean.push(mu); out.sd.push(sd); out.cols.push(x.map((t) => (sd > 0 ? (t - mu) / sd : 0))); });
    return out;
  }
  function finish(y, v, st, idx, method) {
    const k = y.length, p = idx.length + 1, reml = method === 'REML';
    const Z = Array.from({ length: k }, (_, i) => { const r = new Float64Array(p); r[0] = 1; for (let a = 1; a < p; a++) r[a] = st.cols[idx[a - 1]][i]; return r; });
    const f = fitZ(y, v, Z, method);
    // back to the raw scale: b_j = c_j / sd_j, b_0 = c_0 + ybar - sum c_j mean_j / sd_j
    const b = new Array(p), T = Array.from({ length: p }, () => new Float64Array(p)); T[0][0] = 1;
    for (let a = 1; a < p; a++) { const j = idx[a - 1]; T[a][a] = 1 / st.sd[j]; T[0][a] = -st.mean[j] / st.sd[j]; }
    const V = Array.from({ length: p }, () => new Float64Array(p));
    for (let a = 0; a < p; a++) for (let c = 0; c < p; c++) { let s = 0; for (let l = 0; l < p; l++) for (let q = 0; q < p; q++) if (T[a][l] !== 0 && T[c][q] !== 0) s += T[a][l] * f.Vc[l][q] * T[c][q]; V[a][c] = s; }
    for (let a = 0; a < p; a++) { let s = 0; for (let l = 0; l < p; l++) s += T[a][l] * f.c[l]; b[a] = s; } b[0] += f.ybar;
    let ll;
    if (!reml) ll = f.llCore - 0.5 * k * Math.log(2 * Math.PI);
    else {                            // metafor: + 1/2 log det(X'X); the scale factors of the standardisation cancel
      const G = Array.from({ length: p }, () => new Float64Array(p));
      for (let i = 0; i < k; i++) for (let a = 0; a < p; a++) for (let c = 0; c <= a; c++) G[a][c] += Z[i][a] * Z[i][c];
      for (let a = 0; a < p; a++) for (let c = 0; c < a; c++) G[c][a] = G[a][c];
      ll = f.llCore - 0.5 * (k - p) * Math.log(2 * Math.PI) + 0.5 * logdet(chol(G));
    }
    const df = p + 1, n = reml ? k - p : k;
    return { tau2: f.tau2, b, se: b.map((_, a) => Math.sqrt(V[a][a])), vcov: V.map((r) => Array.from(r)), ll, df, nobs: n, k, p,
      AIC: -2 * ll + 2 * df, BIC: -2 * ll + df * Math.log(n), AICc: n - df - 1 > 0 ? -2 * ll + 2 * df * n / (n - df - 1) : NaN, iterations: f.iterations };
  }

  // ---- averaging ----------------------------------------------------------------------------------------------
  // est: sum w b; SE revised (Burnham & Anderson 2004; MuMIn default; glmulti "Johnson"): sqrt(sum w (se^2 + (b-est)^2));
  // Buckland (Burnham & Anderson 2002 eq. 4.7; glmulti default; MuMIn revised.var = FALSE): sum w sqrt(se^2 + (b-est)^2).
  function average(w, b, se) {
    let est = 0; for (let i = 0; i < w.length; i++) est += w[i] * b[i];
    let rv = 0, bk = 0; for (let i = 0; i < w.length; i++) { const q = se[i] * se[i] + (b[i] - est) ** 2; rv += w[i] * q; bk += w[i] * Math.sqrt(q); }
    return { est, seRevised: Math.sqrt(rv), seBuckland: bk };
  }

  // data: { y, v, names: [..], cols: [[..k], ..] }; opts: { method: 'ML'|'REML', crit: 'AICc'|'AIC'|'BIC', variance: 'revised'|'buckland', level }
  function allSubsets(data, opts) {
    const o = Object.assign({ method: 'ML', crit: 'AICc', variance: 'revised', level: 0.95 }, opts || {});
    const y = data.y, v = data.v, names = data.names, k = y.length, m = names.length;
    if (!['ML', 'REML'].includes(o.method)) refuse('Estimator must be ML or REML.');
    if (!['AICc', 'AIC', 'BIC'].includes(o.crit)) refuse('Criterion must be AICc, AIC or BIC.');
    if (!['revised', 'buckland'].includes(o.variance)) refuse('Variance formula must be revised or buckland.');
    if (!(o.level > 0 && o.level < 1)) refuse('The confidence level must be between 0 and 1 (for example 0.95).');
    if (m < 1) refuse('At least one moderator column is needed.');
    if (m > MAX_MODS) refuse('At most ' + MAX_MODS + ' moderators (' + (1 << MAX_MODS) + ' models) are fitted; ' + m + ' were given.');
    if (new Set(names).size !== m) refuse('Two moderator columns have the same name.');
    for (let i = 0; i < k; i++) { if (!Number.isFinite(y[i])) refuse('Effect ' + (i + 1) + ' is not a number.'); if (!(v[i] > 0) || !Number.isFinite(v[i])) refuse('Sampling variance ' + (i + 1) + ' must be a positive number.'); }
    data.cols.forEach((x, j) => { if (x.length !== k || x.some((t) => !Number.isFinite(t))) refuse('Moderator "' + names[j] + '" has a missing or non-numeric value.'); });
    const st = standardise(data.cols, k);
    st.sd.forEach((s, j) => { if (!(s > 0)) refuse('Moderator "' + names[j] + '" has the same value in every study.'); });
    const pFull = m + 1, nFull = o.method === 'REML' ? k - pFull : k;
    if (k < pFull + 2) refuse('The largest model has ' + pFull + ' coefficients and a heterogeneity variance; at least ' + (pFull + 2) + ' studies are needed, ' + k + ' were given.');
    if (o.crit === 'AICc' && !(nFull - (pFull + 1) - 1 > 0)) refuse('AICc is not defined for the largest model with ' + k + ' studies (it needs more than ' + ((o.method === 'REML' ? 2 * pFull : pFull) + 2) + '). Use fewer moderators, or AIC or BIC.');
    { // rank of the full standardised design, naming the first dependent column
      const G = Array.from({ length: m }, (_, a) => Array.from({ length: m }, (_, b) => { let s = 0; for (let i = 0; i < k; i++) s += st.cols[a][i] * st.cols[b][i]; return s / k; }));
      for (let j = 1; j <= m; j++) { const sub = G.slice(0, j).map((r) => r.slice(0, j)); const L = chol(sub);
        if (!L || L[j - 1][j - 1] ** 2 < 1e-9) refuse('Moderator "' + names[j - 1] + '" is a linear combination of the moderators before it; remove one of them.'); }
    }
    const models = [];
    for (let mask = 0; mask < (1 << m); mask++) {
      const idx = []; for (let j = 0; j < m; j++) if (mask & (1 << j)) idx.push(j);
      const f = finish(y, v, st, idx, o.method);
      const b = new Array(m + 1).fill(null), se = new Array(m + 1).fill(null); b[0] = f.b[0]; se[0] = f.se[0];
      idx.forEach((j, a) => { b[j + 1] = f.b[a + 1]; se[j + 1] = f.se[a + 1]; });
      models.push({ mask: names.map((_, j) => (mask & (1 << j) ? 1 : 0)), terms: idx.map((j) => names[j]), tau2: f.tau2, ll: f.ll, df: f.df, nobs: f.nobs,
        b, se, AIC: f.AIC, BIC: f.BIC, AICc: f.AICc, ic: f[o.crit] });
    }
    const best = Math.min(...models.map((q) => q.ic)); let tot = 0;
    models.forEach((q) => { q.delta = q.ic - best; q.weight = Math.exp(-q.delta / 2); tot += q.weight; });
    models.forEach((q) => { q.weight /= tot; });
    models.sort((a, b) => a.ic - b.ic || a.df - b.df);
    let cum = 0; models.forEach((q, i) => { cum += q.weight; q.cumWeight = cum; q.rank = i + 1; q.evidenceRatio = models[0].weight / q.weight; });
    const z = qnorm(1 - (1 - o.level) / 2);
    const row = (name, a, n) => { const se = o.variance === 'revised' ? a.seRevised : a.seBuckland, zv = a.est / se;
      return { name, est: a.est, se, seRevised: a.seRevised, seBuckland: a.seBuckland, z: zv, p: 2 * pnormUpper(Math.abs(zv)), lower: a.est - z * se, upper: a.est + z * se, nModels: n }; };
    const full = [], subset = [], importance = [];
    for (let j = 0; j <= m; j++) {
      const inm = models.filter((q) => q.b[j] !== null), ws = inm.reduce((s, q) => s + q.weight, 0);
      full.push(row(j ? names[j - 1] : 'intrcpt', average(models.map((q) => q.weight), models.map((q) => q.b[j] === null ? 0 : q.b[j]), models.map((q) => q.se[j] === null ? 0 : q.se[j])), inm.length));
      subset.push(row(j ? names[j - 1] : 'intrcpt', average(inm.map((q) => q.weight / ws), inm.map((q) => q.b[j]), inm.map((q) => q.se[j])), inm.length));
      if (j) importance.push({ name: names[j - 1], importance: ws, nModels: inm.length });
    }
    const set95 = models.findIndex((q) => q.cumWeight >= 0.95) + 1;
    return { options: o, k, names: names.slice(), models, importance, full, subset, nModels: models.length, confidenceSet95: set95, zCrit: z };
  }

  // ---- parser ---------------------------------------------------------------------------------------------------
  // Header line required. Columns yi and vi (or sei / se instead of vi); an optional study / label column;
  // every other column is a numeric moderator. Comma separated; with semicolons or tabs, decimal commas are read.
  function parse(text) {
    const lines = String(text || '').split(/\r?\n/).map((s, i) => ({ s: s.trim(), n: i + 1 })).filter((l) => l.s && l.s[0] !== '#');
    if (lines.length < 2) refuse('Enter a header line and one line per study.');
    const sep = lines[0].s.includes('\t') ? '\t' : lines[0].s.includes(';') ? ';' : ',';
    const split = (s) => s.split(sep).map((t) => t.trim().replace(/^"(.*)"$/, '$1'));
    const head = split(lines[0].s), low = head.map((h) => h.toLowerCase());
    const iy = low.indexOf('yi'), iv = low.indexOf('vi'), ise = low.findIndex((h) => h === 'sei' || h === 'se'), il = low.findIndex((h) => h === 'study' || h === 'label' || h === 'author');
    { const seen = {}; head.forEach((h, j) => { const key = low[j]; if (!key) return; if (seen[key] !== undefined) refuse('Column name "' + h + '" appears more than once in the header line (columns ' + (seen[key] + 1) + ' and ' + (j + 1) + '). Rename or remove one.'); seen[key] = j; }); }
    if (low.includes('se') && low.includes('sei')) refuse('Give either se or sei, not both.');
    if (iy < 0) refuse('The header line needs a column named yi (the effect of each study).');
    if (iv < 0 && ise < 0) refuse('The header line needs a column named vi (sampling variance) or sei (standard error).');
    if (iv >= 0 && ise >= 0) refuse('Give either vi or sei, not both.');
    const modIdx = head.map((_, j) => j).filter((j) => j !== iy && j !== iv && j !== ise && j !== il);
    modIdx.forEach((j) => { if (!head[j]) refuse('Column ' + (j + 1) + ' of the header line has no name.'); if (!/^[A-Za-z.][A-Za-z0-9._]*$/.test(head[j])) refuse('Moderator name "' + head[j] + '" must start with a letter and use only letters, digits, dots and underscores.'); });
    const num = (t, n, what) => { let u = t; if (sep !== ',') u = u.replace(',', '.'); if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(u)) refuse('Line ' + n + ': ' + what + ' "' + t + '" is not a number.'); return Number(u); };
    const y = [], v = [], labels = [], cols = modIdx.map(() => []);
    lines.slice(1).forEach((l) => {
      const f = split(l.s); if (f.length !== head.length) refuse('Line ' + l.n + ' has ' + f.length + ' values; the header line has ' + head.length + ' columns.');
      y.push(num(f[iy], l.n, 'effect'));
      if (iv >= 0) { const q = num(f[iv], l.n, 'sampling variance'); if (!(q > 0)) refuse('Line ' + l.n + ': the sampling variance must be positive.'); v.push(q); }
      else { const q = num(f[ise], l.n, 'standard error'); if (!(q > 0)) refuse('Line ' + l.n + ': the standard error must be positive.'); v.push(q * q); }
      labels.push(il >= 0 ? f[il] : 'Study ' + (y.length));
      modIdx.forEach((j, a) => cols[a].push(num(f[j], l.n, 'moderator ' + head[j])));
    });
    return { y, v, labels, names: modIdx.map((j) => head[j]), cols };
  }

  // ---- R code and CSV ---------------------------------------------------------------------------------------------
  const r17 = (x) => (Number.isFinite(x) ? String(x) : 'NA');
  function rCode(data, opts) {
    const o = Object.assign({ method: 'ML', crit: 'AICc', variance: 'revised', level: 0.95 }, opts || {});
    const L = ['library(metafor); library(MuMIn)', 'dat <- data.frame(', '  yi = c(' + data.y.map(r17).join(', ') + '),', '  vi = c(' + data.v.map(r17).join(', ') + '),'];
    data.names.forEach((nm, j) => L.push('  ' + nm + ' = c(' + data.cols[j].map(r17).join(', ') + ')' + (j < data.names.length - 1 ? ',' : ')')));
    L.push('eval(metafor:::.MuMIn)            # lets MuMIn work with rma objects', 'options(na.action = "na.fail")',
      'full <- rma(yi, vi, mods = ~ ' + data.names.join(' + ') + ', data = dat, method = "' + o.method + '",',
      '            control = list(threshold = 1e-12 * max(1, var(dat$yi)), stepadj = 0.5, maxiter = 10000))',
      'res <- dredge(full, rank = "' + o.crit + '", trace = 2)   # all ' + (1 << data.names.length) + ' models',
      'res                                # models, criterion, differences, Akaike weights',
      'sw(res)                            # sum of weights of each moderator',
      'avg <- model.avg(res' + (o.variance === 'buckland' ? ', revised.var = FALSE' : '') + ')',
      'summary(avg)                       # full and conditional averages',
      ...(o.variance === 'buckland' ? [
        '# MuMIn\'s confint() always uses the revised standard errors (par.avg default), so with Buckland errors the interval is built here:',
        'cm <- summary(avg)$coefmat.full   # full average, Buckland standard errors',
        'zc <- qnorm(1 - (1 - ' + r17(o.level) + ') / 2)',
        'cbind(lower = cm[, 1] - zc * cm[, 2], upper = cm[, 1] + zc * cm[, 2])']
        : ['confint(avg, full = TRUE' + (o.level !== 0.95 ? ', level = ' + r17(o.level) : '') + ')']));
    if (o.method === 'REML') L.push('# REML: restricted likelihoods of models with different moderators are not comparable. MuMIn also uses the',
      '# number of studies in AICc where metafor (and the page) use studies minus coefficients, so AICc rankings differ.');
    L.push('# With metafor\'s default control the weights can differ from the page in the 5th or 6th decimal place.');
    return L.join('\n');
  }
  function toCSV(res) {
    const q = (s) => { s = String(s); return '"' + (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s))) ? "'" : '') + s.replace(/"/g, '""') + '"'; }, n = (x) => (x === null || x === undefined ? '' : Number.isFinite(x) ? String(x) : 'NA'), L = [];
    L.push('# multimodel inference; estimator ' + res.options.method + '; criterion ' + res.options.crit + '; variance ' + res.options.variance + '; level ' + res.options.level + '; studies ' + res.k);
    L.push(['rank', 'moderators', 'df', 'logLik', 'tau2', 'AICc', 'AIC', 'BIC', 'delta', 'weight', 'cumulative_weight', 'b_intrcpt', 'se_intrcpt']
      .concat(res.names.map((s) => 'b_' + s), res.names.map((s) => 'se_' + s)).join(','));
    res.models.forEach((m) => L.push([m.rank, q(m.terms.length ? m.terms.join(' + ') : '(intercept only)'), m.df, n(m.ll), n(m.tau2), n(m.AICc), n(m.AIC), n(m.BIC), n(m.delta), n(m.weight), n(m.cumWeight), n(m.b[0]), n(m.se[0])]
      .concat(res.names.map((_, j) => n(m.b[j + 1])), res.names.map((_, j) => n(m.se[j + 1]))).join(',')));
    L.push('', 'moderator,sum_of_weights,models_containing');
    res.importance.forEach((r) => L.push([q(r.name), n(r.importance), r.nModels].join(',')));
    for (const [nm, tab] of [['full', res.full], ['conditional', res.subset]]) {
      L.push('', 'average,coefficient,estimate,se,se_revised,se_buckland,z,p,lower,upper');
      tab.forEach((r) => L.push([nm, q(r.name), n(r.est), n(r.se), n(r.seRevised), n(r.seBuckland), n(r.z), n(r.p), n(r.lower), n(r.upper)].join(',')));
    }
    return L.join('\n') + '\n';
  }

  return { fit, allSubsets, parse, rCode, toCSV, pnorm, qnorm, average, MAX_MODS };
});
