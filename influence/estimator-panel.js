/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metafor 4.8-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* influence/estimator-panel.js -- "Influence under any tau^2 estimator" panel.
 *
 * The page's main table, plots and R script are for the REML intercept-only model and stay unchanged.
 * This module gives metafor's influence() and leave1out() for rma(yi, vi, method = M) with any of
 * EE (equal/fixed effect), DL, HE, HS, SJ, ML, REML, EB and PM, beside the main output.
 *
 * Port of metafor 4.8-0 influence.rma.uni() / leave1out.rma.uni() for an intercept-only model with
 * test = "z" and no user weights. Like metafor, every deletion is a full refit with the same estimator:
 *   tau2.del, QE.del       tau^2 and Q of the fit without study i (Q uses fixed-effect weights)
 *   rstudent = (y_i - mu_(-i)) / sqrt(v_i + tau2.del + se_(-i)^2)   (a residual below 100*eps counts as 0)
 *   hat = w_i / sum(w), weight = 100 * hat, w = 1/(v + tau^2) of the full fit
 *   dffits   = (mu - mu_(-i)) / sqrt(hat_i * (tau2.del + v_i))
 *   dfbetas  = (mu - mu_(-i)) / sqrt(1 / sum_j 1/(v_j + tau2.del))   (all k studies, deleted tau^2)
 *   cook.d   = (mu - mu_(-i))^2 / se^2,  cov.r = se_(-i)^2 / se^2
 *   inf      = |dffits| > 3*sqrt(1/(k-1)) or pchisq(cook.d, 1) > 0.5 or hat > 3/k or |dfbetas| > 1
 * I2/H2 follow rma.uni: for EE, I2 = max(0, 100 (Q - df)/Q) and H2 = Q/df; otherwise
 * I2 = 100 tau^2/(vt + tau^2), H2 = tau^2/vt + 1 with vt = (k-1) sum(w) / (sum(w)^2 - sum(w^2)), w = 1/v.
 * tau^2 comes from the audited shared/ma-core.js (AlmMaCore); EB has the same estimating equation as PM
 * (generalised Q = k - 1), so it uses tau2PM. A deletion whose refit throws gives NA columns, as metafor's
 * try() does; the inf flag then follows R's three-valued "|" (any TRUE criterion flags the study).
 */
(function (g) {
  'use strict';
  const METHODS = ['EE', 'DL', 'HE', 'HS', 'SJ', 'ML', 'REML', 'EB', 'PM'];
  const LABELS = {
    EE: 'Equal (fixed) effect, EE', DL: 'DerSimonian–Laird, DL', HE: 'Hedges, HE', HS: 'Hunter–Schmidt, HS',
    SJ: 'Sidik–Jonkman, SJ', ML: 'Maximum likelihood, ML', REML: 'REML (as the main table)', EB: 'Empirical Bayes, EB', PM: 'Paule–Mandel, PM',
  };
  const CONTROL = 'threshold = 1e-12, tol = 1e-12, maxiter = 10000, tau2.max = 1e8';
  const QCHISQ_HALF_1 = 0.4549364231195727; // qchisq(0.5, 1)
  const EPS100 = 100 * 2.220446049250313e-16;
  const core = () => g.AlmMaCore, extra = () => g.AlmInfluenceExtra;

  function tau2Of(method, yi, vi) {
    const C = core();
    if (method === 'EE') return 0;
    const fn = { DL: C.tau2DL, HE: C.tau2HE, HS: C.tau2HS, SJ: C.tau2SJ, ML: C.tau2ML, REML: C.tau2REML, EB: C.tau2PM, PM: C.tau2PM }[method];
    if (!fn) throw Error('Unknown tau^2 estimator "' + method + '".');
    const t = fn(yi, vi);
    if (!(t >= 0) || !Number.isFinite(t)) throw Error('The ' + method + ' tau^2 estimate is not a finite number.');
    return t;
  }

  // One rma.uni fit (intercept only, z test, 95% level).
  function fitModel(yi, vi, method) {
    const X = extra(), k = yi.length, df = k - 1, tau2 = tau2Of(method, yi, vi);
    let sw = 0, swy = 0, sf = 0, sf2 = 0, sfy = 0;
    for (let i = 0; i < k; i++) {
      const w = 1 / (vi[i] + tau2), f = 1 / vi[i];
      sw += w; swy += w * yi[i]; sf += f; sf2 += f * f; sfy += f * yi[i];
    }
    const estimate = swy / sw, se = Math.sqrt(1 / sw), muFE = sfy / sf;
    let QE = 0;
    for (let i = 0; i < k; i++) QE += (yi[i] - muFE) * (yi[i] - muFE) / vi[i];
    let I2, H2;
    if (method === 'EE') { I2 = QE > 0 ? Math.max(0, 100 * (QE - df) / QE) : 0; H2 = QE / df; }
    else { const vt = df * sf / (sf * sf - sf2); I2 = 100 * tau2 / (vt + tau2); H2 = tau2 / vt + 1; }
    const zval = estimate / se;
    if (!Number.isFinite(estimate) || !(se > 0) || !Number.isFinite(se)) throw Error('The pooled estimate is not finite.');
    return { k, tau2, estimate, se, zval, pval: 2 * X.pnormUpper(Math.abs(zval)), ci_lb: estimate - X.Z975 * se, ci_ub: estimate + X.Z975 * se,
      QE, QEp: df > 0 ? X.pchisqUpper(QE, df) : NaN, I2, H2, sw };
  }

  // rows: [{ te, se, label }]. Returns { method, k, full, studies }.
  function fit(rows, opts) {
    const method = (opts && opts.method) || 'REML';
    if (!METHODS.includes(method)) throw Error('Unknown tau^2 estimator "' + method + '".');
    if (!Array.isArray(rows) || rows.length < 3) throw Error('At least 3 studies are needed for influence diagnostics.');
    const yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se), k = yi.length;
    if (!yi.every(Number.isFinite) || !vi.every((v) => v > 0 && Number.isFinite(v))) throw Error('Every study needs a finite effect and a positive, finite SE.');
    const full = fitModel(yi, vi, method);
    const studies = rows.map((r, i) => {
      const hat = 1 / (vi[i] + full.tau2) / full.sw, s = { label: r.label, yi: yi[i], vi: vi[i], hat, weight: 100 * hat };
      let del = null;
      try { del = fitModel(yi.filter((_, j) => j !== i), vi.filter((_, j) => j !== i), method); } catch (e) { s.error = e.message; }
      if (!del) {
        for (const c of ['rstudent', 'dffits', 'cook_d', 'cov_r', 'tau2_del', 'QE_del', 'dfbetas']) s[c] = NaN;
        s.l1o = null;
      } else {
        let resid = yi[i] - del.estimate;
        if (Math.abs(resid) < EPS100) resid = 0;
        const dfb = full.estimate - del.estimate;
        let swDel = 0;
        for (let j = 0; j < k; j++) swDel += 1 / (vi[j] + del.tau2);
        Object.assign(s, {
          rstudent: resid / Math.sqrt(vi[i] + del.se * del.se + del.tau2),
          dffits: dfb / Math.sqrt(hat * (del.tau2 + vi[i])),
          cook_d: dfb * dfb / (full.se * full.se),
          cov_r: (del.se * del.se) / (full.se * full.se),
          tau2_del: del.tau2, QE_del: del.QE,
          dfbetas: dfb / Math.sqrt(1 / swDel),
          l1o: { estimate: del.estimate, se: del.se, zval: del.zval, pval: del.pval, ci_lb: del.ci_lb, ci_ub: del.ci_ub,
            Q: del.QE, Qp: del.QEp, tau2: del.tau2, I2: del.I2, H2: del.H2 },
        });
      }
      // R: abs(dffits) > 3*sqrt(p/(k-p)) | pchisq(cook.d, 1) > .5 | hat > 3*p/k | abs(dfbetas) > 1; NA counts only if no TRUE.
      s.inf = Math.abs(s.dffits) > 3 * Math.sqrt(1 / (k - 1)) || s.cook_d > QCHISQ_HALF_1 || hat > 3 / k || Math.abs(s.dfbetas) > 1;
      return s;
    });
    delete full.sw;
    return { method, k, full, studies };
  }

  // Column arrays named as in the R reference (influence() and leave1out() with an l1o_ prefix).
  const INF_COLS = ['rstudent', 'dffits', 'cook_d', 'cov_r', 'tau2_del', 'QE_del', 'hat', 'weight', 'dfbetas'];
  const L1O_COLS = ['estimate', 'se', 'zval', 'pval', 'ci_lb', 'ci_ub', 'Q', 'Qp', 'tau2', 'I2', 'H2'];
  function columns(r) {
    const out = { inf: r.studies.map((s) => s.inf) };
    for (const c of INF_COLS) out[c] = r.studies.map((s) => s[c]);
    for (const c of L1O_COLS) out['l1o_' + c] = r.studies.map((s) => (s.l1o ? s.l1o[c] : NaN));
    return out;
  }

  const rStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
  // metafor compares the absolute tau^2 step with threshold, so 1e-12 cannot be met when effects are in large raw
  // units: it stopped, or left NA leave-one-out rows. Scale it by range(yi)^2 or max(vi); unit-scale data keep 1e-12.
  function rControl(rows) {
    const te = rows.map((r) => Number(r.te)), vi = rows.map((r) => r.se * r.se);
    const r2 = (Math.max(...te) - Math.min(...te)) ** 2, S = Math.max(1, r2, ...vi), tmax = 100 * r2;
    if (!(S > 1) || !Number.isFinite(S) || !Number.isFinite(tmax)) return CONTROL;
    const num = (x) => Number(x.toPrecision(3)).toExponential().replace('e+', 'e');
    return 'threshold = ' + num(1e-12 * S) + ', tol = ' + num(1e-12 * S) + ', maxiter = 10000, tau2.max = ' + (tmax > 1e8 ? num(tmax) : '1e8');
  }
  function rCall(rows, method) {
    return 'library(metafor)  # 4.8-0\n' +
      'yi <- c(' + rows.map((r) => String(r.te)).join(', ') + ')\n' +
      'vi <- c(' + rows.map((r) => String(r.se * r.se)).join(', ') + ')\n' +
      'slab <- c(' + rows.map((r) => rStr(r.label)).join(', ') + ')\n' +
      'res <- rma(yi, vi, slab = slab, method = "' + method + '", test = "z",\n' +
      '           control = list(' + rControl(rows) + '))\n' +
      'res\ninfluence(res)\nleave1out(res)\n';
  }

  // One row per study (influence() columns, then leave1out() columns), then the full-data fit in the leave1out columns.
  function csv(r) {
    const head = ['method', 'study', 'yi', 'vi', 'rstudent', 'dffits', 'cook.d', 'cov.r', 'tau2.del', 'QE.del', 'hat', 'weight', 'dfbetas', 'inf',
      ...L1O_COLS.map((c) => 'leave1out.' + c)];
    const cell = (v) => {
      if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NA';
      let s = String(v);
      if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s; // spreadsheet formula guard
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [head.join(',')];
    r.studies.forEach((s) => lines.push([r.method, s.label, s.yi, s.vi, ...INF_COLS.map((c) => s[c]), s.inf ? '*' : '',
      ...L1O_COLS.map((c) => (s.l1o ? s.l1o[c] : NaN))].map(cell).join(',')));
    const f = r.full, fullRow = { estimate: f.estimate, se: f.se, zval: f.zval, pval: f.pval, ci_lb: f.ci_lb, ci_ub: f.ci_ub, Q: f.QE, Qp: f.QEp, tau2: f.tau2, I2: f.I2, H2: f.H2 };
    lines.push([r.method, 'full data (all ' + r.k + ' studies)', '', '', ...INF_COLS.map(() => ''), '', ...L1O_COLS.map((c) => fullRow[c])].map(cell).join(','));
    return lines.join('\r\n') + '\r\n';
  }

  // ---- panel ----
  const el = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmt = (v, d) => (Number.isFinite(v) ? Number(v).toFixed(d === undefined ? 4 : d) : 'NA');
  const fmtP = (p) => (!Number.isFinite(p) ? 'NA' : p < 1e-4 ? '< 0.0001' : p.toFixed(4));
  let last = null, lastInput = null;
  function clear(msg) {
    last = null; lastInput = null;
    if (!el('infest-body')) return;
    g.__almInfluenceWarnings([], 'infest-warn');
    el('infest-body').innerHTML = ''; el('infest-full').textContent = ''; el('infest-r').textContent = '';
    el('infest-csv').disabled = true;
    el('infest-status').textContent = msg || 'Not calculated for the current input.';
  }
  function run() {
    clear('Calculating…');
    const src = el('src').value, method = el('infest-method').value;
    try {
      const p = g.__almInfluenceParse(src);
      g.__almInfluenceWarnings(p.warnings, 'infest-warn');
      if (p.errors.length) throw Error(p.errors.length + ' input line(s) could not be read; fix the input first.');
      const r = fit(p.rows, { method });
      const failed = r.studies.filter((s) => !s.l1o).length;
      el('infest-body').innerHTML = r.studies.map((s) => '<tr' + (s.inf ? ' class="flag"' : '') + '><th scope="row">' + esc(s.label) + '</th><td>' +
        [fmt(s.rstudent), fmt(s.dffits), fmt(s.cook_d), fmt(s.cov_r), fmt(s.tau2_del), fmt(s.QE_del), fmt(s.hat), fmt(s.weight, 2), fmt(s.dfbetas)].join('</td><td>') +
        '</td><td>' + (s.inf ? '*' : '') + '</td><td>' + (s.l1o ? [fmt(s.l1o.estimate), fmt(s.l1o.se), fmt(s.l1o.ci_lb) + ' to ' + fmt(s.l1o.ci_ub), fmt(s.l1o.tau2), fmt(s.l1o.I2, 2)].join('</td><td>') : 'NA</td><td>NA</td><td>NA</td><td>NA</td><td>NA') + '</td></tr>').join('');
      const f = r.full;
      el('infest-full').textContent = 'Full data, ' + LABELS[method] + ': estimate ' + fmt(f.estimate) + ' (SE ' + fmt(f.se) + '), 95% CI ' + fmt(f.ci_lb) + ' to ' + fmt(f.ci_ub) +
        ', z = ' + fmt(f.zval, 2) + ', p ' + (f.pval < 1e-4 ? '< 0.0001' : '= ' + fmtP(f.pval)) + '; tau² = ' + fmt(f.tau2) + ', I² = ' + fmt(f.I2, 2) + '%, H² = ' + fmt(f.H2, 2) +
        ', Q(' + (r.k - 1) + ') = ' + fmt(f.QE, 2) + ', p ' + (f.QEp < 1e-4 ? '< 0.0001' : '= ' + fmtP(f.QEp)) + '.';
      el('infest-r').textContent = rCall(p.rows, method);
      el('infest-status').textContent = 'k = ' + r.k + ', ' + r.studies.filter((s) => s.inf).length + ' influential (*).' +
        (failed ? ' ' + failed + ' deletion fit(s) failed and show NA, as in metafor.' : '');
      last = r; lastInput = src + '\u0000' + method; el('infest-csv').disabled = false;
    } catch (e) { clear('Not calculated: ' + e.message); }
  }
  function download() {
    // Never export results for an input other than the one they were calculated from.
    if (!last || lastInput !== el('src').value + '\u0000' + el('infest-method').value) { clear(); return; }
    const blob = new Blob([csv(last)], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'influence-' + last.method + '.csv'; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  function attach() {
    if (!el('infest-run')) return;
    el('infest-run').addEventListener('click', run);
    el('infest-csv').addEventListener('click', download);
    el('src').addEventListener('input', () => clear());
    el('infest-method').addEventListener('change', () => clear());
  }
  g.AlmInfluenceEstimators = { METHODS, LABELS, CONTROL, fit, columns, rCall, csv, run, clear, last: () => last };
  if (typeof document !== 'undefined' && document.getElementById) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach(); }
  if (typeof module !== 'undefined' && module.exports) module.exports = g.AlmInfluenceEstimators;
})(typeof window !== 'undefined' ? window : globalThis);
