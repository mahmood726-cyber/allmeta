'use strict';
// A1 adapters (in-scope, primary univariate RE pooled mean). See audit.cjs for the contract.
const Z = 1.959963984540054;
module.exports = function (ctx) {
  const { fx, lines, BIN, PROP } = ctx;
  const est = (f) => lines(f, (y, s, v, i) => `S${i + 1}, ${y}, ${s}`);
  // Wrap a page global so the adapter can read the argument the page itself passes (no recomputation).
  const spy = (obj, name, sink) => { const orig = obj[name]; obj[name] = function () { const r = orig.apply(this, arguments); sink.push({ args: [...arguments], r }); return r; }; return () => { obj[name] = orig; }; };
  const logit = (p) => Math.log(p / (1 - p));
  return {
    'forest-plot': { kind: 'A1', input: 'label, est, se', method: null, via: 'f-data input event (render), window._almLastRE()',
      note: 'PM tau2 with HKSJ SE (floored); the PI uses t_{k-1} with the HKSJ SE (metafor test="adhoc" predict)',
      run(n, p) { const f = fx(n); p.set({ 'f-data': est(f), 'f-measure': 'MD' }); p.fire('f-data', 'input'); const r = p.g._almLastRE();
        if (!r) return { notRun: 'page refuses k=' + f.k };
        return { mu: r.mu, se: r.se, seAlt: r.seBase, tau2: r.tau2, piLo: r.piLo, piHi: r.piHi }; } },

    'cumulative-subgroup': { kind: 'A1', input: 'label, est, se, year, group (two groups alternating)', method: 'PM',
      via: 'window.__almCumSubValidationRun(text, "subgroup"), window._almLastCumSub() overall_*; SE from the page\'s z CI',
      note: 'the cumulative view shows the final step PI in a summary card; the overall pooled estimate (subgroup view) carries the PI audited here',
      run(n, p) { const f = fx(n); p.g.__almCumSubValidationRun(lines(f, (y, s, v, i) => `S${i + 1}, ${y}, ${s}, ${2000 + i}, G${i % 2}`), 'subgroup');
        const r = p.g._almLastCumSub(); if (!r || r.k !== f.k || r.overall_mu == null) return { notRun: 'page refuses k=' + f.k };
        return { mu: r.overall_mu, se: (r.overall_hi - r.overall_lo) / (2 * Z), tau2: r.overall_tau2, piLo: r.overall_pi_lo, piHi: r.overall_pi_hi }; } },

    'cross-design': { kind: 'A1', input: 'label, yi, vi, rct (all RCT; naive pool)', method: 'DL', via: 'src + btn-run click, window.__almLastCrossDesign().fits.naive',
      run(n, p) { const f = fx(n); p.set({ src: lines(f, (y, s, v, i) => `S${i + 1}, ${y}, ${v}, rct`), 'f-alpha': '0.5' }); p.g.__almLastCrossDesign = undefined; p.fire('btn-run', 'click');
        if (!p.g.__almLastCrossDesign) return { notRun: 'page refuses k=' + f.k }; const r = p.g.__almLastCrossDesign().fits.naive;
        return { mu: r.mu, se: r.sePost, tau2: r.tau2, piLo: r.pi_lo ?? r.piLo ?? null, piHi: r.pi_hi ?? r.piHi ?? null }; } },

    'cross-network': { kind: 'A1', input: 'A-B, yi, vi, rct (one contrast, RCT anchor)', method: 'DL', via: 'src + btn-run click, window.__almLastCrossNetwork().contrasts["A-B"]',
      run(n, p) { const f = fx(n); p.set({ src: lines(f, (y, s, v) => `A-B, ${y}, ${v}, rct`) }); p.g.__almLastCrossNetwork = undefined; p.fire('btn-run', 'click');
        if (!p.g.__almLastCrossNetwork) return { notRun: 'page refuses k=' + f.k }; const r = p.g.__almLastCrossNetwork().contrasts['A-B'];
        return { mu: r.mu_anchor, se: r.se_anchor, tau2: r.tau2_rct, piLo: r.pi_lo ?? null, piHi: r.pi_hi ?? null }; } },

    'inspect-sr': { kind: 'A1', input: 'trials {est, se} (all usable)', method: 'PM', via: 'page function poolSet(trials) (the re-pool shown in the summary)',
      run(n, p) { const f = fx(n); const r = p.g.poolSet(f.yi.map((y, i) => ({ name: 'S' + (i + 1), est: y, se: Math.sqrt(f.vi[i]) })));
        if (!r) return { notRun: 'null' }; return { mu: r.mu, se: r.se, tau2: r.tau2, piLo: r.piLo ?? null, piHi: r.piHi ?? null }; } },

    'living-rob-pool': { kind: 'A1', input: 'yi, vi, published 2020-01-0x, 2020-01-01|low; one snapshot 2021-01-01', method: 'PM',
      via: 'src + f-snaps + btn-run click, window.__almLastLivingRoB().series[last]',
      run(n, p) { const f = fx(n); p.set({ src: lines(f, (y, s, v, i) => `${y}, ${v}, 2020-01-0${(i % 9) + 1}, 2020-01-01|low`), 'f-snaps': '2021-01-01' });
        p.g.__almLastLivingRoB = undefined; p.fire('btn-run', 'click'); if (!p.g.__almLastLivingRoB) return { notRun: 'page refuses k=' + f.k };
        const s = p.g.__almLastLivingRoB().series; const r = s[s.length - 1];
        return { mu: r.mu, se: r.se, tau2: r.tau2, piLo: r.pi_lo ?? r.piLo ?? null, piHi: r.pi_hi ?? r.piHi ?? null }; } },

    'multiplicative-ma': { kind: 'A1', input: 'est, se; tau2method PM, retest z, re-details at the page default', method: 'PM',
      via: 'data + btn-run click; the page\'s own result object captured from its AlmRCheck.set(...) call (re = RE.extend)',
      note: 'at 2161cd4b the PI was shown only when the "Q-test p-value, H² and prediction interval" box was ticked (off by default); the box is ticked by default since new/pi-fixes, so the adapter no longer ticks it',
      run(n, p) { const f = fx(n);
        // The DOM stub does not parse markup attributes: read the box's default from the page source and apply it.
        const src = require('fs').readFileSync(require('path').join(ctx.H.ROOT, 'multiplicative-ma', 'index.html'), 'utf8');
        const onByDefault = /<input[^>]*id="re-details"[^>]*\bchecked\b/.test(src);
        p.set({ data: lines(f, (y, s) => `${y}, ${s}`), scale: 'linear', tau2method: 'PM', retest: 'z', 're-details': onByDefault });
        const sink = []; const undo = spy(p.g.AlmRCheck, 'set', sink); try { p.fire('btn-run', 'click'); } finally { undo(); }
        const c = sink.map((x) => x.args[0]).filter(Boolean).pop(); if (!c) return { notRun: 'page refuses k=' + f.k };
        // piByDefault: the detail block that displays the PI is on without user action (c.opts.details from the page).
        return { mu: c.re.mu, se: c.re.se, tau2: c.page.pm.tau2, piLo: c.re.piLo, piHi: c.re.piHi, piByDefault: !!(c.opts && c.opts.details) }; } },

    // new/pi-fixes: input changed from two alternating subgroups to one study per subgroup. The overall pool is an RE
    // pool of the G subgroup estimates (its PI uses t_{G-1}), so with G = 2 a correct PI could not be classified
    // against the fixture's k; with one study per subgroup G = k and the overall pool is the fixture's PM pool.
    // At 2161cd4b the class was MISSING under either input (no PI in fit.overall).
    'personalised-te': { kind: 'A1', input: 'study, subgroup, yi, vi (one study per subgroup, so G = k)', method: 'PM',
      via: 'src + btn-run click, window.__almLastPersonalised().fit.overall', note: 'overall pooled mean of the subgroup-level fit',
      run(n, p) { const f = fx(n); p.set({ src: lines(f, (y, s, v, i) => `S${i + 1}, G${i}, ${y}, ${v}`), 'f-predict': 'G0' }); p.g.__almLastPersonalised = undefined; p.fire('btn-run', 'click');
        if (!p.g.__almLastPersonalised) return { notRun: 'page refuses k=' + f.k }; const r = p.g.__almLastPersonalised().fit.overall;
        return { mu: r.mu, se: r.se, tau2: r.tau2, piLo: r.pi_lo ?? r.piLo ?? null, piHi: r.pi_hi ?? r.piHi ?? null }; } },

    'proportion-ma': { kind: 'A1', input: 'events, total, label (BCG vaccinated arms; homogeneous 10 x 20/100); logit, PM', method: null,
      via: 'src + btn-run click, window._almLastPropMA(); PI read back on the logit scale',
      run(n, p) { const rows = PROP[n]; p.set({ src: rows.map((r, i) => `${r[0]}, ${r[1]}, S${i + 1}`).join('\n'), trans: 'logit', 'tau-est': 'PM' });
        const before = p.g._almLastPropMA(); try { p.fire('btn-run', 'click'); } catch (e) { return { notRun: 'threw: ' + e.message }; }
        const r = p.g._almLastPropMA(); if (!r || r === before || r.k !== rows.length) return { notRun: 'page refuses k=' + rows.length };
        return { mu: r.mu_re, se: r.seRE, tau2: r.tau2, piLo: r.poolPiLo == null ? null : logit(r.poolPiLo), piHi: r.poolPiHi == null ? null : logit(r.poolPiHi) }; } },

    'quantile-ma': { kind: 'A1', input: 'label, est, se, est, se at quantiles 0.25, 0.75 (same fixture at both)', method: 'DL',
      via: 'f-quantiles + f-data, window.__almQuantileMA.run(), window.__lastQMA.profile[0]',
      run(n, p) { const f = fx(n); p.set({ 'f-quantiles': '0.25, 0.75', 'f-data': lines(f, (y, s, v, i) => `S${i + 1}, ${y}, ${s}, ${y}, ${s}`) });
        p.g.__almQuantileMA.run(); const r = p.g.__lastQMA; if (!r) return { notRun: 'page refuses k=' + f.k }; const q = r.profile[0];
        return { mu: q.est, se: q.se, tau2: q.tau2, piLo: q.piLo ?? null, piHi: q.piHi ?? null }; } },

    'registry-pubbias': { kind: 'A1', input: 'label, effect, SE (published only, no ghosts)', method: 'PM',
      via: 'f-pub + f-ghost, window.__almRegistryPubbias.run(), window.__lastRPB.published',
      run(n, p) { const f = fx(n); p.set({ 'f-pub': est(f), 'f-ghost': '' }); p.g.__almRegistryPubbias.run(); const r = p.g.__lastRPB;
        if (!r) return { notRun: 'page refuses k=' + f.k }; const s = r.published;
        return { mu: s.mu, se: s.se, tau2: s.tau2, piLo: s.piLo ?? null, piHi: s.piHi ?? null }; } },

    'rare-events-glmm': { kind: 'A1', input: '2x2 counts (dat.bcg rows; homogeneous: 10 x [20/100 vs 30/100]); UM.FS',
      method: null, via: 'src + btn-run click; GLMM fit from window.__almLastRareEventsGLMM().glmm; PI from the page\'s optional P30 panel (AlmRareParity.outputs, prediction = "yes")',
      note: 'the PI exists only in an optional panel that is OFF by default; the IV + CC comparator row shows no PI',
      run(n, p) { const rows = BIN[n]; p.set({ src: rows.map((r, i) => `S${i + 1}, ${r[0]}, ${r[0] + r[1]}, ${r[2]}, ${r[2] + r[3]}`).join('\n'), 'f-model': 'UM.FS' });
        p.g.__almLastRareEventsGLMM = null; p.fire('btn-run', 'click'); const L = p.g.__almLastRareEventsGLMM && p.g.__almLastRareEventsGLMM();
        if (!L || !L.glmm || !L.glmm.ok) return { notRun: 'page refuses k=' + rows.length + (L && L.glmm && L.glmm.error ? ': ' + L.glmm.error : '') };
        const g = L.glmm, P = p.g.AlmRareParity; let pi = null;
        for (const fn of P.outputs) { let o = null; try { o = fn(g, null, { prediction: 'yes', level: '95' }); } catch (e) { o = null; } if (o && o.prediction) pi = o.prediction; }
        // new/pi-fixes: the main summary shows the PI by default (L.pi); it must equal the optional panel's PI.
        if (L.pi && pi && (Math.abs(L.pi.lo - pi.lo) > 1e-9 || Math.abs(L.pi.hi - pi.hi) > 1e-9)) return { notRun: 'default PI differs from the panel PI' };
        const shown = L.pi || pi;
        return { mu: g.theta, se: P.standardError(g), seAlt: g.se_theta, tau2: g.tau2, piLo: shown && shown.lo, piHi: shown && shown.hi, piByDefault: !!L.pi }; } },

    'review-project': { kind: 'A1', input: 'studies {est, se}, scale "diff", synthOpts as the page defaults', method: null,
      via: 'page function livePool(studies, scale) (the live pooled panel); SE from the page\'s CI',
      run(n, p) { const f = fx(n); const so = p.g.synthOpts; const r = p.g.livePool(f.yi.map((y, i) => ({ est: y, se: Math.sqrt(f.vi[i]) })), 'diff');
        if (!r) return { notRun: 'page refuses k=' + f.k };
        const crit = so && so.knha ? null : Z; if (crit === null) return { notRun: 'page default uses HKSJ; SE not exposed' };
        return { mu: r.pointEstimate, se: (r.ciHi - r.ciLo) / (2 * crit), tau2: r.tau2, piLo: r.piLo, piHi: r.piHi }; } },

    'webr-validator': { kind: 'A1', input: 'studies {est, v}; method REML, test z', method: 'REML', via: 'window.__almValidatorFit = browserFit(studies, method, test)',
      run(n, p) { const f = fx(n); const r = p.g.__almValidatorFit(f.yi.map((y, i) => ({ est: y, v: f.vi[i] })), 'REML', 'z');
        if (!r) return { notRun: 'null' }; return { mu: r.estimate, se: r.se, tau2: r.tau2, piLo: r.pi_lb ?? null, piHi: r.pi_ub ?? null }; } },
  };
};
