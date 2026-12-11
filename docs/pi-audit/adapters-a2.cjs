'use strict';
// A2 adapters: pages that fit a univariate random-effects model as a component and show the
// pooled RE mean beside a diagnostic, adjustment or sensitivity result. Each adapter drives the
// page's own code (hooks, button listeners) on a pre-registered fixture and returns the RE fit the
// page computed. A null PI means the page's result object carries no prediction interval.
module.exports = function (ctx) {
  const { fx, lines, BIN } = ctx;
  const teSe = (n) => lines(fx(n), (y, s, v, i) => `${y}, ${s}, S${i + 1}`);
  // Spy on AlmMaCore.pool for one page action; returns the calls made (results objects).
  const spyPool = (p, action) => {
    const mc = p.g.AlmMaCore, orig = mc.pool, calls = [];
    mc.pool = function () { const r = orig.apply(this, arguments); calls.push({ args: [].slice.call(arguments), r }); return r; };
    try { action(); } finally { mc.pool = orig; }
    return calls;
  };
  // These pages base64-encode URL state; kept as a fallback if the harness lacks btoa/atob.
  const b64 = (p) => { if (!p.g.btoa) { p.g.btoa = (s) => Buffer.from(String(s), 'binary').toString('base64'); p.g.atob = (s) => Buffer.from(String(s), 'base64').toString('binary'); } };
  return {
    // Amendment A7: copas's REML start stops where metafor's default Fisher scoring stops (as metasens starts
    // from it), so tau2 differs from the tight-convergence reference by up to ~4e-7 and the PI by up to ~2e-6.
    'copas': { kind: 'A2', input: 'effect, SE, label', method: 'REML', rPiTol: 1e-5,
      via: 'src + opt-* defaults, window.__almCopasFull({ ngrid: 5 }) (page fitCopas; its unadjusted RE = startValues, shown as "Unadjusted random-effects estimate")',
      run(n, p) {
        p.set({ src: teSe(n), 'opt-ngrid': '5', 'opt-tau': 'REML', 'opt-signrsb': '0.1', 'opt-level': '0.95' });
        const fit = p.g.__almCopasFull({ ngrid: 5 });
        if (!fit || fit.refused) return { notRun: 'page refuses: ' + (fit && fit.refused) };
        return { mu: fit.TE_random, se: fit.seTE_random, tau2: fit.tau * fit.tau, piLo: fit.piLo ?? null, piHi: fit.piHi ?? null };
      } },

    'fragility': { kind: 'A2', input: 'e1, n1, e0, n0, label from dat.bcg 2x2 (tpos, tpos+tneg, cpos, cpos+cneg); measure RR', method: 'DL', rOnly: ['F5_bcg_k13'],
      via: 'data + measure=RR, btn-run click; RE fit = first AlmMaCore.pool call inside AlmFragility.fragility (page shows "Pooled RR (DL)" est and CI)',
      run(n, p) {
        p.set({ data: BIN[n].map((r, i) => `${r[0]}, ${r[0] + r[1]}, ${r[2]}, ${r[2] + r[3]}, S${i + 1}`).join('\n'), measure: 'RR' });
        const calls = spyPool(p, () => p.fire('btn-run', 'click'));
        const st = p.g.__almFragilityRState();
        if (!calls.length || !st) return { notRun: 'page shows no pooled estimate for k=' + BIN[n].length };
        const r = calls[0].r;
        if (Math.abs(Math.exp(r.mu) - st.page.est) > 1e-12 * Math.abs(st.page.est)) return { notRun: 'spied pool does not match displayed estimate' };
        return { mu: r.mu, se: r.se, tau2: r.tau2, piLo: r.piLo ?? null, piHi: r.piHi ?? null };
      } },

    'gosh': { kind: 'A2', input: 'effect, SE, label; model DL', method: 'DL',
      via: 'window.__almGoshValidationRun(text, "DL") (page run with its pool() observed); RE fit = the all-studies subset point',
      run(n, p) {
        const k = fx(n).k;
        b64(p);
        const out = p.g.__almGoshValidationRun(teSe(n), 'DL');
        const full = out && out.points.find((q) => q.members.length === k);
        if (!out || !out.summary || !full) return { notRun: 'page refuses k=' + k };
        return { mu: full.mu, se: full.se, tau2: full.tau2, piLo: full.piLo ?? null, piHi: full.piHi ?? null };
      } },

    'influence': { kind: 'A2', input: 'effect, SE, label', method: 'REML',
      via: 'src, btn-run click, window._almLastInfluence() (full-data REML pool shown with the diagnostics)',
      run(n, p) {
        p.set({ src: teSe(n) });
        p.fire('btn-run', 'click');
        const r = p.g._almLastInfluence();
        if (!r || r.k !== fx(n).k) return { notRun: 'page refuses k=' + fx(n).k };
        return { mu: r.mu, se: r.seMu, tau2: r.tau2, piLo: r.piLo ?? null, piHi: r.piHi ?? null };
      } },

    'limit-ma': { kind: 'A2', input: 'effect, SE, label', method: 'DL',
      via: 'window.__almLimitValidationRun(text), window._almLastLimit() (re_est/re_se/tau2_dl shown beside the limit estimate)',
      run(n, p) {
        p.g.__almLimitValidationRun(teSe(n));
        const r = p.g._almLastLimit();
        if (!r || r.k !== fx(n).k) return { notRun: 'page refuses k=' + fx(n).k };
        // The PI is kept outside _almLastLimit() (frozen metasens contract): window._almLastLimitPi(), shown in #re-pi.
        const pi = p.g._almLastLimitPi ? p.g._almLastLimitPi() : null;
        return { mu: r.re_est, se: r.re_se, tau2: r.tau2_dl, piLo: pi ? pi.re_pi_lo : null, piHi: pi ? pi.re_pi_hi : null };
      } },

    'mh-peto': { kind: 'A2', input: 'label, e1, n1, e2, n2 from dat.bcg 2x2; measure OR', method: null,
      via: 'src + measure=OR, btn-run click; RE fit = first AlmMaCore.pool call inside AlmFragility.fragility(convention "mh-peto-v1"); the page shows only the DL fragility index from it, not the DL pooled mean',
      run(n, p) {
        b64(p);
        p.set({ src: BIN[n].map((r, i) => `S${i + 1}, ${r[0]}, ${r[0] + r[1]}, ${r[2]}, ${r[2] + r[3]}`).join('\n'), measure: 'OR' });
        const calls = spyPool(p, () => p.fire('btn-run', 'click'));
        const res = p.g._almLastMhPeto();
        if (!res || res.k !== BIN[n].length) return { notRun: 'page refuses k=' + BIN[n].length };
        if (!calls.length) return { notRun: 'no RE pool for k=' + BIN[n].length + ' (fragility engine pools only k >= 2)' };
        const r = calls[0].r;
        return { mu: r.mu, se: r.se, tau2: r.tau2, piLo: r.piLo ?? null, piHi: r.piHi ?? null };
      } },

    'pubbias-tests': { kind: 'A2', input: 'effect, SE (format te-se)', method: null,
      via: 'format=te-se + src, btn-run click, window._almLastPubbias() (tf_est/tf_se = REML trim-and-fill pool shown); tau2 from the page engine window.__almPubBiasEngine.trimFill on the same parsed rows, checked equal to tf_est',
      run(n, p) {
        const text = lines(fx(n), (y, s) => `${y}, ${s}`);
        p.set({ format: 'te-se', src: text });
        p.fire('btn-run', 'click');
        const r = p.g._almLastPubbias();
        if (!r || r.k !== fx(n).k) return { notRun: 'page refuses k=' + fx(n).k };
        const E = p.g.__almPubBiasEngine, parsed = E.parseTESE(text);
        const rows = Array.isArray(parsed) ? parsed : parsed.rows;
        const tf = E.trimFill(rows);
        if (Math.abs(tf.est - r.tf_est) > 1e-12) return { notRun: 'engine trimFill does not reproduce displayed tf_est' };
        // Amendment A6: the trim-and-fill fit has k + k0 studies (observed + imputed); k0 is the page's displayed count.
        const kFit = fx(n).k + r.tf_k0;
        // The PI comes from the page's trimFillPi(tf, k) (shown in #tf-pi); trimFill()'s own return is the frozen paper contract.
        const pi = E.trimFillPi ? E.trimFillPi(tf, rows.length) : { kFit: null, piLo: null, piHi: null };
        if (pi.kFit != null && pi.kFit !== kFit) return { notRun: 'engine kFit ' + pi.kFit + ' != k + displayed k0 ' + kFit };
        return { mu: r.tf_est, se: r.tf_se, tau2: tf.tau2, piLo: pi.piLo, piHi: pi.piHi, k0: r.tf_k0, kFit };
      } },

    'spec-collapse': { kind: 'A2', input: 'effect, SE, label', method: 'REML',
      via: 'data, btn-run click, window.__lastSpec.result.specs: the REML / z / no-outlier / no-trim-fill specification row (a plain RE fit of all studies, shown in the spec table). The "Naive IV-RE pool" card pools the 36 specification estimates, not the studies, and carries no tau2',
      run(n, p) {
        p.set({ data: teSe(n), scheme: p.document.getElementById('scheme').value || 'default' });
        p.fire('btn-run', 'click');
        const s = p.g.__lastSpec;
        if (!s || s.input.studies.length !== fx(n).k) return { notRun: 'page refuses k=' + fx(n).k };
        const r = s.result.specs.find((x) => x.estimator === 'REML' && x.ci_method === 'z' && x.outlier === 'none' && !x.trimfill);
        if (!r) return { notRun: 'no REML/z/none spec row; estimators: ' + [...new Set(s.result.specs.map((x) => x.estimator + '/' + x.outlier))].join(' ') };
        return { mu: r.theta, se: Math.sqrt(r.var), tau2: r.tau2, piLo: r.piLo ?? null, piHi: r.piHi ?? null };
      } },  };
};
