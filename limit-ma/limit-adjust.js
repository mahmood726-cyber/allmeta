/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: metasens 1.5-3 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* Limit meta-analysis under every metasens::limitmeta adjustment and a choice of tau^2 estimator.
 *
 * The main results table (and its frozen R-replay contract, _almLastLimit()) is the beta0 adjustment with a
 * DerSimonian-Laird tau^2. metasens::limitmeta(x, method.adjust = "beta0" | "betalim" | "mulim") also offers
 * two other adjusted estimates, and it takes tau from the meta object, whose default since meta 6 is REML
 * (metagen(method.tau = "REML")). This panel computes all three adjustments for the tau^2 estimator chosen
 * (DL, REML, PM, ML, HE, SJ via the audited shared/ma-core.js), so a limitmeta(metagen(...)) analysis with
 * R's defaults can be reproduced. Port of metasens 1.5-3 limitmeta() / radialregression():
 *   seTE.tau = sqrt(seTE^2 + tau^2); radial regression of TE/seTE.tau on 1/seTE.tau -> alpha.r, beta.r
 *   TE.limit = beta.r + sqrt(tau^2 / seTE.tau^2) (TE - beta.r)
 *   beta0:   beta.r + tau alpha.r, SE from the radial regression's coefficient (co)variances
 *   betalim: slope of the radial regression of TE.limit on seTE, with its SE
 *   mulim:   common-effect (inverse-variance) mean of TE.limit with the original seTE
 * CIs and p-values are normal (ci(), level 0.95), as limitmeta's defaults.
 * Validated against metasens 1.5-3 (hub/shared/tests/unit/b3-limit-adjust.test.mjs). */
(function (g) {
  'use strict';
  const Z = 1.959963984540054, METHODS = ['DL', 'REML', 'PM', 'ML', 'HE', 'SJ'], ADJUST = ['beta0', 'betalim', 'mulim'];
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const varS = (a) => { const m = mean(a); return a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1); };
  // Upper tail of N(0, 1): erfc by Numerical Recipes erfccheb (relative error ~1e-16), as shared/gsdesign.js.
  const COF = [-1.3026537197817094, 6.4196979235649026e-1, 1.9476473204185836e-2,
    -9.561514786808631e-3, -9.46595344482036e-4, 3.66839497852761e-4,
    4.2523324806907e-5, -2.0278578112534e-5, -1.624290004647e-6, 1.303655835580e-6,
    1.5626441722e-8, -8.5238095915e-8, 6.529054439e-9, 5.059343495e-9,
    -9.91364156e-10, -2.27365122e-10, 9.6467911e-11, 2.394038e-12, -6.886027e-12,
    8.94487e-13, 3.13092e-13, -1.12708e-13, 3.81e-16, 7.106e-15, -1.523e-15,
    -9.4e-17, 1.21e-16, -2.8e-17];
  function erfccheb(z) {
    let d = 0, dd = 0, tmp; const t = 2 / (2 + z), ty = 4 * t - 2;
    for (let j = COF.length - 1; j > 0; j--) { tmp = d; d = ty * d - dd + COF[j]; dd = tmp; }
    return t * Math.exp(-z * z + 0.5 * (COF[0] + ty * d) - dd);
  }
  const pnormUpper = (x) => (x >= 0 ? 0.5 * erfccheb(x / Math.SQRT2) : 1 - 0.5 * erfccheb(-x / Math.SQRT2));
  // metasens:::radialregression: lm(TE/seTE ~ I(1/seTE)).
  function radial(te, se) {
    const k = te.length, x = se.map((s) => 1 / s), y = te.map((t, i) => t / se[i]), xb = mean(x), yb = mean(y);
    let Sxx = 0, Sxy = 0, sumX2 = 0;
    for (let i = 0; i < k; i++) { Sxx += (x[i] - xb) ** 2; Sxy += (x[i] - xb) * (y[i] - yb); sumX2 += x[i] * x[i]; }
    if (!(Math.sqrt(Sxx / sumX2) >= 1e-7)) throw Error('The radial design is numerically rank deficient: study precisions are too similar.');
    const slope = Sxy / Sxx, intercept = yb - slope * xb;
    let sse = 0, sst = 0;
    for (let i = 0; i < k; i++) { sse += (y[i] - intercept - slope * x[i]) ** 2; sst += (y[i] - yb) ** 2; }
    // metasens se.slope = 1 / sd(1 / seTE) / sqrt(k - 1): the slope SE with residual variance fixed at 1
    // (the radial model's known-variance scale), not lm()'s residual-scaled SE.
    const seSlope = 1 / Math.sqrt(varS(x)) / Math.sqrt(k - 1);
    return { intercept, slope, seSlope, xMean: xb, Sxx, rsq: sst === 0 ? null : 1 - sse / sst };
  }
  function fit(rows, opts) {
    opts = opts || {};
    const method = opts.method || 'DL';
    if (!METHODS.includes(method)) throw Error('Unknown tau^2 estimator ' + method + '.');
    if (!Array.isArray(rows) || rows.length < 3) throw Error('At least three valid studies are required.');
    const te = rows.map((r) => r.te), se = rows.map((r) => r.se), k = rows.length;
    if (!te.every(Number.isFinite) || !se.every((s) => Number.isFinite(s) && s > 0)) throw Error('Finite effects and positive finite SEs are required.');
    if (se.every((s) => s === se[0])) throw Error('Limit meta-analysis requires variation in study SEs.');
    // opts.tau2 fixes tau^2 (as metagen(tau.preset = sqrt(tau2))); otherwise it is estimated by `method`.
    const vi = se.map((s) => s * s);
    const tau2 = opts.tau2 !== undefined ? opts.tau2 : g.AlmMaCore.pool(te, vi, { method }).tau2, tau = Math.sqrt(tau2);
    if (!(tau2 >= 0) || !Number.isFinite(tau2)) throw Error('tau^2 must be a finite number of at least 0.');
    const seTau = se.map((s) => Math.sqrt(s * s + tau2));
    const r = radial(te, seTau), alpha = r.intercept, beta = r.slope;
    const teLimit = te.map((t, i) => beta + Math.sqrt(tau2 / (seTau[i] * seTau[i])) * (t - beta));
    const out = { method, k, tau2, alpha_r: alpha, beta_r: beta, te_limit: teLimit, adjust: {} };
    // beta0: centred form of var.beta + tau^2 var.alpha + 2 tau cov (metasens), as the main table computes it.
    const c = 1 - tau * r.xMean, b0 = beta + tau * alpha, v0 = c * c / r.Sxx + tau2 / k;
    out.adjust.beta0 = { est: b0, se: Math.sqrt(v0) };
    const rl = radial(teLimit, se);
    out.adjust.betalim = { est: rl.slope, se: rl.seSlope };
    const w = se.map((s) => 1 / (s * s)), sw = w.reduce((a, b) => a + b, 0);
    out.adjust.mulim = { est: teLimit.reduce((a, t, i) => a + w[i] * t, 0) / sw, se: Math.sqrt(1 / sw) };
    for (const a of ADJUST) {
      const x = out.adjust[a];
      if (!Number.isFinite(x.est) || !(x.se > 0) || !Number.isFinite(x.se)) throw Error('The ' + a + ' adjustment is numerically undefined for these studies.');
      x.lower = x.est - Z * x.se; x.upper = x.est + Z * x.se; x.z = x.est / x.se; x.p = 2 * pnormUpper(Math.abs(x.z));
    }
    return out;
  }

  // ---- panel ----
  const el = (id) => document.getElementById(id);
  const fmt = (v) => (Number.isFinite(v) ? Number(v).toPrecision(6) : '—');
  const fmtP = (p) => (p < 1e-4 ? '< 0.0001' : p.toFixed(4));
  const LABEL = { beta0: 'beta0', betalim: 'betalim: slope of the shrunken radial regression', mulim: 'mulim: common-effect mean of the shrunken estimates' };
  let last = null, source = null;
  function run() {
    last = null;
    const body = el('ladj-body'), status = el('ladj-status');
    body.innerHTML = '';
    el('ladj-csv').disabled = true;
    try {
      const rows = g.AlmLimitEngine.parse(el('src').value), method = el('ladj-tau').value, r = fit(rows, { method });
      body.innerHTML = ADJUST.map((a) => { const x = r.adjust[a]; return '<tr><th scope="row">' + LABEL[a] + (a === 'beta0' && method === 'DL' ? ' (as the main table)' : '') + '</th><td>' + fmt(x.est) + '</td><td>' + fmt(x.se) +
        '</td><td>' + fmt(x.lower) + '</td><td>' + fmt(x.upper) + '</td><td>' + fmtP(x.p) + '</td></tr>'; }).join('');
      status.textContent = 'k = ' + r.k + ', tau² (' + method + ') = ' + fmt(r.tau2) + '. R: metasens::limitmeta(metagen(TE, seTE, method.tau = "' + method + '"), method.adjust = ...).';
      last = r; source = el('src').value; el('ladj-csv').disabled = false;
    } catch (e) { status.textContent = 'Not calculated: ' + e.message; }
  }
  function csv() {
    sync();
    if (!last) return;
    const lines = ['method.tau,tau2,method.adjust,estimate,se,lower,upper,z,p'].concat(ADJUST.map((a) => { const x = last.adjust[a];
      return [last.method, last.tau2, a, x.est, x.se, x.lower, x.upper, x.z, x.p].map(String).join(','); }));
    const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' }), url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = 'limit-adjustments.csv'; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
  }
  function clear() { last = null; el('ladj-body').innerHTML = ''; el('ladj-csv').disabled = true; el('ladj-status').textContent = 'Not calculated for the current input.'; }
  // CSV upload, Undo and Reset replace the input without an input event: the page's run() and the download call this.
  function sync() { if (last && source !== el('src').value) clear(); }
  function attach() {
    if (!el('ladj-run')) return;
    el('ladj-run').addEventListener('click', run);
    el('ladj-csv').addEventListener('click', csv);
    // Results are for the input they were calculated from: clear them when the input or estimator changes.
    for (const id of ['src', 'ladj-tau']) el(id).addEventListener(id === 'src' ? 'input' : 'change', clear);
  }
  g.AlmLimitAdjust = { fit, METHODS, ADJUST, run, sync, last: () => last };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach(); }
  if (typeof module !== 'undefined') module.exports = g.AlmLimitAdjust;
})(typeof window !== 'undefined' ? window : globalThis);
