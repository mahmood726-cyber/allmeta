/* SPDX-License-Identifier: GPL-2.0-or-later
 * Ported in part or in full from: netmeta 3.4-0 (GPL (>= 2)).
 * Not covered by Ahmadmeta's MIT licence. Details: NOTICE.
 */
/* nma-inconsistency: impact of single studies (netmeta::netimpact) and pairwise meta-analyses of every direct
 * comparison (netmeta::netpairwise). Additive panel, mounted below <main>: it never writes to the validated regions
 * of the page and leaves the text of <main> (pinned by the page's validation replay) as it is.
 *
 * Pure part (also used by the unit test in node):
 *   impact(E, rows, tau2)      port of netimpact(): for every study, the network is refitted with that study's standard
 *                              errors replaced by seTE.ignore = 1000 * max(SE) and the heterogeneity held at tau2
 *                              (netimpact passes tau.preset = x$tau); impact on a comparison = 1 - (SE / SE without)^2,
 *                              values below sqrt(machine epsilon) in size are set to 0. tau2 = 0 gives impact.common,
 *                              the network tau2 gives impact.random. E.fitNMA is the page's own network fit
 *                              (graph-theoretical weights for multi-arm studies), so the refits are the page's fits.
 *   pairwise(rows, opts)       port of netpairwise(): one inverse-variance meta-analysis per direct comparison on the
 *                              contrasts as entered (meta::metagen with subgroups): common effect, random effects with
 *                              tau2 by DerSimonian-Laird, REML or ML per comparison, Q, I2 with the Higgins-Thompson
 *                              interval, normal-quantile confidence limits. A comparison with one study has no tau2.
 *   rCode(state), csv(state)   the R call that reproduces the panel, and the numbers as CSV.
 * Checked against netmeta 3.4-0 / meta 8.3-0 (validate/netimpact-reference.R -> .json; hub/shared/tests/unit/
 * nma-inconsistency-netimpact.test.mjs).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    root.AlmNetImpact = factory();
    if (root.document) {
      const go = () => root.AlmNetImpact.mount(root.document, root);
      if (root.document.readyState !== 'loading') go(); else root.document.addEventListener('DOMContentLoaded', go);
    }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const Z975 = 1.959963984540054;
  const SQRT_EPS = Math.sqrt(Number.EPSILON);
  const fin = (x) => typeof x === 'number' && Number.isFinite(x);
  const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  // Standard errors of all pairwise network estimates, as a map "a\u0000b" (a < b in code-unit order) -> SE.
  function seAll(E, rows, tau2) {
    const f = E.fitNMA(rows, undefined, tau2);
    const out = new Map();
    const v = (t) => (f.idx[t] === 0 ? null : f.idx[t] - 1);
    const trts = [...f.trts].sort(byCode);
    for (let i = 0; i < trts.length; i++) for (let j = i + 1; j < trts.length; j++) {
      const a = v(trts[i]), b = v(trts[j]);
      let s = 0;
      if (a !== null) s += f.cov[a][a];
      if (b !== null) s += f.cov[b][b];
      if (a !== null && b !== null) s -= 2 * f.cov[a][b];
      if (!(s > 0) || !fin(s)) throw new Error('singular');
      out.set(trts[i] + '\u0000' + trts[j], Math.sqrt(s));
    }
    return { se: out, trts };
  }

  function impact(E, rows, tau2) {
    const t2 = tau2 || 0;
    const base = seAll(E, rows, t2);
    const seIgnore = 1000 * Math.max(...rows.map((r) => r.se));
    const studies = [...new Set(rows.map((r) => r.study))];
    const comparisons = [...base.se.keys()].map((k) => k.split('\u0000'));
    const matrix = studies.map((id) => {
      const mod = rows.map((r) => (r.study === id ? Object.assign({}, r, { se: seIgnore }) : r));
      const without = seAll(E, mod, t2).se;
      return [...base.se.entries()].map(([key, se]) => {
        const x = 1 - (se / without.get(key)) ** 2;
        if (!fin(x)) throw new Error('singular');
        return Math.abs(x) < SQRT_EPS ? 0 : x;
      });
    });
    return { tau2: t2, seIgnore, studies, comparisons, matrix };
  }

  // Univariate tau2 by (restricted) maximum likelihood. The likelihood of a few studies with very unequal precision
  // can have two maxima (tau2 = 0 and an interior one), so every root of the score on a fine logarithmic grid is
  // refined by bisection and the candidate with the highest (restricted) log-likelihood is returned.
  function tau2Lik(y, v, restricted) {
    const stat = (t) => {
      let sw = 0, swy = 0, sw2 = 0, slog = 0;
      for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t); sw += w; swy += w * y[i]; sw2 += w * w; slog += Math.log(v[i] + t); }
      const mu = swy / sw;
      let s = 0, rss = 0;
      for (let i = 0; i < y.length; i++) { const w = 1 / (v[i] + t), e = y[i] - mu; s += w * w * e * e; rss += w * e * e; }
      return { score: 0.5 * (s - sw + (restricted ? sw2 / sw : 0)), ll: -0.5 * (slog + rss + (restricted ? Math.log(sw) : 0)) };
    };
    const m = y.reduce((a, b) => a + b, 0) / y.length;
    const scale = Math.max(...y.map((x) => (x - m) ** 2), ...v);
    const grid = [0];
    for (let e = -10; e <= 4.0001; e += 0.05) grid.push(scale * 10 ** e);
    const cands = [0];
    let prev = stat(0).score;
    for (let g = 1; g < grid.length; g++) {
      const cur = stat(grid[g]).score;
      if (prev > 0 && cur <= 0) {
        let lo = grid[g - 1], hi = grid[g];
        for (let it = 0; it < 200; it++) {
          const mid = 0.5 * (lo + hi);
          if (mid === lo || mid === hi) break;
          if (stat(mid).score > 0) lo = mid; else hi = mid;
        }
        cands.push(0.5 * (lo + hi));
      }
      prev = cur;
    }
    let best = 0, bestLl = -Infinity;
    for (const t of cands) { const ll = stat(t).ll; if (ll > bestLl) { bestLl = ll; best = t; } }
    return best;
  }

  // One comparison, as meta::metagen: y and v of its studies.
  function pool(y, v, method, chiSqSF) {
    const k = y.length;
    const iv = (t) => {
      let sw = 0, swy = 0;
      for (let i = 0; i < k; i++) { const w = 1 / (v[i] + t); sw += w; swy += w * y[i]; }
      const est = swy / sw, se = Math.sqrt(1 / sw), z = est / se;
      return { est, se, lower: est - Z975 * se, upper: est + Z975 * se, z, p: chiSqSF(z * z, 1) };
    };
    const common = iv(0);
    if (k === 1) return { k, common, random: common, tau2: null, Q: 0, df: 0, pQ: null, I2: null, lowerI2: null, upperI2: null };
    let Q = 0, sw = 0, sw2 = 0;
    for (let i = 0; i < k; i++) { const w = 1 / v[i]; Q += w * (y[i] - common.est) ** 2; sw += w; sw2 += w * w; }
    const df = k - 1;
    let tau2;
    if (method === 'REML') tau2 = tau2Lik(y, v, true);
    else if (method === 'ML') tau2 = tau2Lik(y, v, false);
    else tau2 = Math.max(0, (function (dlScale) { return (v.map(function (x) { return 1 / x; })).length < 2 || !(dlScale > 0) ? 0 : (Q - df) / dlScale; })(/* dl-scale:52d37a5a5e */ (function (weights, total) { var cross = 0, prefix = 0; for (var i = 0; i < weights.length; i++) { cross += weights[i] * (prefix / total); prefix += weights[i]; } return 2 * cross; })(v.map(function (x) { return 1 / x; }), sw)));
    // I2 and its interval (Higgins and Thompson 2002), as meta: H = max(1, sqrt(Q / df)); the first standard-error
    // formula holds when Q > k (also for two studies), the second needs more than two studies.
    const H = Math.max(1, Math.sqrt(Q / df));
    const I2 = Math.max(0, (Q - df) / Q) || 0;
    let lowerI2 = null, upperI2 = null;
    if (Q > k || k > 2) {
      const seLogH = Q > k ? 0.5 * (Math.log(Q) - Math.log(k - 1)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3))
        : Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) ** 2)));
      const lo = Math.max(1, Math.exp(Math.log(H) - Z975 * seLogH)), up = Math.max(1, Math.exp(Math.log(H) + Z975 * seLogH));
      lowerI2 = Math.max(0, (lo * lo - 1) / (lo * lo)); upperI2 = Math.max(0, (up * up - 1) / (up * up));
    }
    return { k, common, random: iv(tau2), tau2, Q, df, pQ: chiSqSF(Q, df), I2, lowerI2, upperI2 };
  }

  // Every direct comparison, oriented first treatment < second in code-unit order.
  function pairwise(rows, opts) {
    const o = opts || {};
    const method = o.method === 'REML' || o.method === 'ML' ? o.method : 'DL';
    const groups = new Map();
    for (const r of rows) {
      const flip = byCode(r.A, r.B) > 0;
      const a = flip ? r.B : r.A, b = flip ? r.A : r.B, key = a + '\u0000' + b;
      if (!groups.has(key)) groups.set(key, { a, b, y: [], v: [], studies: [] });
      const g = groups.get(key);
      g.y.push(flip ? -r.te : r.te); g.v.push(r.se * r.se); g.studies.push(r.study);
    }
    const list = [...groups.values()].sort((p, q) => byCode(p.a, q.a) || byCode(p.b, q.b));
    return { method, comparisons: list.map((g) => Object.assign({ a: g.a, b: g.b, studies: g.studies }, pool(g.y, g.v, method, o.chiSqSF))) };
  }

  const rStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  function rCode(state) {
    const rows = state.rows;
    const c = (xs, f) => 'c(' + xs.map(f).join(', ') + ')';
    const random = state.model !== 'FE';
    const lines = [
      '# Impact of single studies and pairwise meta-analyses, as shown on the Ahmadmeta nma-inconsistency page',
      'library(netmeta)',
      'd <- data.frame(',
      '  studlab = ' + c(rows, (r) => rStr(r.study)) + ',',
      '  treat1 = ' + c(rows, (r) => rStr(r.A)) + ',',
      '  treat2 = ' + c(rows, (r) => rStr(r.B)) + ',',
      '  TE = ' + c(rows, (r) => String(r.te)) + ',',
      '  seTE = ' + c(rows, (r) => String(r.se)) + ')',
      random
        ? `net <- netmeta(TE, seTE, treat1, treat2, studlab, data = d, tau.preset = ${Math.sqrt(state.tau2)})  # tau of the page's ${state.model} model`
        : 'net <- netmeta(TE, seTE, treat1, treat2, studlab, data = d)',
      'ni <- netimpact(net)',
      random ? 'round(ni$impact.random, 4)   # rows: study removed; columns: comparison' : 'round(ni$impact.common, 4)   # rows: study removed; columns: comparison',
      '# Keep full treatment labels for matching, regardless of settings.meta(nchar.trts).',
      `np <- netpairwise(net, method.tau = "${state.pairwise.method}", common = TRUE, random = TRUE, nchar.trts = max(nchar(c(d$treat1, d$treat2))))`,
      '# netpairwise labels and signs each comparison by netmeta\'s own internal order (e.g. "B:A" for rows entered A,B or B,A).',
      '# The page shows first minus second with the two names in code-unit order ("A vs B"); the next lines turn the R table into that.',
      'page_treatments <- ' + c([...new Set(rows.flatMap((r) => [r.A, r.B]))].sort(byCode), rStr),
      'lev <- strsplit(np$subgroup.levels, net$sep.trts, fixed = TRUE)',
      'flip <- sapply(lev, function(x) match(x[1], page_treatments) > match(x[2], page_treatments))',
      'sgn <- ifelse(flip, -1, 1)',
      'comparison <- sapply(seq_along(lev), function(i) paste(if (flip[i]) lev[[i]][2:1] else lev[[i]], collapse = " vs "))',
      'data.frame(comparison = comparison, k = np$k.w, common = sgn * np$TE.common.w, se.common = np$seTE.common.w,',
      '           random = sgn * np$TE.random.w, se.random = np$seTE.random.w, tau2 = np$tau2.w, Q = np$Q.w, I2 = np$I2.w, row.names = NULL)',
    ];
    return lines.join('\n') + '\n';
  }

  function csv(state) {
    const f = (x) => (x === null || x === undefined || !fin(x) ? 'NA' : String(x));
    const q = (s) => { s = String(s); if (/^[=+@\t\r]/.test(s) || (s.charAt(0) === '-' && isNaN(Number(s)))) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = ['table,study_removed,treatment_1,treatment_2,k,impact,common,se_common,random,se_random,tau2,Q,df,p_Q,I2'];
    state.impact.studies.forEach((s, i) => state.impact.comparisons.forEach((cp, j) => {
      lines.push(['impact', q(s), q(cp[0]), q(cp[1]), '', f(state.impact.matrix[i][j]), '', '', '', '', '', '', '', '', ''].join(','));
    }));
    for (const p of state.pairwise.comparisons) {
      lines.push(['pairwise', '', q(p.a), q(p.b), p.k, '', f(p.common.est), f(p.common.se), f(p.random.est), f(p.random.se), f(p.tau2), f(p.Q), p.df, f(p.pQ), f(p.I2)].join(','));
    }
    return lines.join('\n') + '\n';
  }

  // ---- panel (browser only) ----
  function mount(doc, win) {
    if (doc.getElementById('alm-netimpact')) return;
    // Mounted below </main>: the page's pinned validation replay reads the text of <main>, which must stay as archived.
    const anchor = doc.querySelector('main');
    if (!anchor || typeof win.fitNMA !== 'function') return;
    const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
    const sec = doc.createElement('section');
    sec.id = 'alm-netimpact'; sec.className = 'panel'; sec.setAttribute('aria-labelledby', 'alm-netimpact-h');
    sec.setAttribute('data-alm-noautosave', '');
    sec.style.cssText = 'min-width:0;max-width:100%;box-sizing:border-box';
    const wrap = doc.createElement('div');
    wrap.id = 'alm-netimpact-wrap';
    wrap.style.cssText = 'width:min(1280px,calc(100% - 48px));margin:0 auto 24px;min-width:0;box-sizing:border-box';
    wrap.appendChild(sec);
    sec.innerHTML = [
      '<h2 id="alm-netimpact-h">Impact of single studies and pairwise meta-analyses</h2>',
      '<p class="plus-sub">Two further views of the contrasts entered above, as <code>netmeta::netimpact</code> and <code>netmeta::netpairwise</code> give them. ',
      '<strong>Impact</strong> is the share of the precision of a network estimate that one study provides: 1 &minus; (SE with the study / SE without it)&sup2;, with the heterogeneity held at the value of the model chosen above. ',
      '<strong>Pairwise meta-analyses</strong> pool, for each direct comparison, only the studies that compared those two treatments. The results above are not changed.</p>',
      '<p><button type="button" class="plus-btn" id="ni-run">Compute impact and pairwise meta-analyses</button> ',
      '<button type="button" class="plus-btn" id="ni-csv" disabled>Download CSV</button> ',
      '<button type="button" class="plus-btn" id="ni-r" disabled>Download R code</button></p>',
      '<p id="ni-status" role="status" aria-live="polite">Not calculated.</p>',
      '<div id="ni-out" hidden>',
      '<h3 id="ni-top-h">Largest impact of each study</h3>',
      '<div class="ni-wrap" tabindex="0" role="region" aria-labelledby="ni-top-h"><table class="plus-table" id="ni-top"><thead><tr><th scope="col">Study removed</th><th scope="col">Its comparisons</th><th scope="col">Largest impact</th><th scope="col">On comparison</th><th scope="col">Comparisons with impact &ge; 10%</th></tr></thead><tbody id="ni-top-body"></tbody></table></div>',
      '<h3 id="ni-mat-h">Impact of every study on every comparison (%)</h3>',
      '<div class="ni-wrap" tabindex="0" role="region" aria-labelledby="ni-mat-h"><table class="plus-table" id="ni-mat"><thead id="ni-mat-head"></thead><tbody id="ni-mat-body"></tbody></table></div>',
      '<h3 id="ni-pw-h">Pairwise meta-analysis of each direct comparison</h3>',
      '<p class="plus-sub" id="ni-pw-note"></p>',
      '<div class="ni-wrap" tabindex="0" role="region" aria-labelledby="ni-pw-h"><table class="plus-table" id="ni-pw"><thead><tr><th scope="col">Comparison</th><th scope="col">Studies</th><th scope="col">Common effect [95% CI]</th><th scope="col">Random effects [95% CI]</th><th scope="col">&tau;&sup2;</th><th scope="col">Q (df), p</th><th scope="col">I&sup2; [95% CI]</th></tr></thead><tbody id="ni-pw-body"></tbody></table></div>',
      '</div>',
      '<style>#alm-netimpact .ni-wrap{overflow-x:auto;max-width:100%;contain:inline-size;margin:0 0 0.8rem}#alm-netimpact table{font-size:0.82rem}#alm-netimpact td.ni-hi{font-weight:700}#alm-netimpact th,#alm-netimpact td{white-space:nowrap}#alm-netimpact tbody th{text-transform:none;letter-spacing:0;font-weight:600;text-align:left}</style>',
    ].join('');
    anchor.insertAdjacentElement('afterend', wrap);
    const $ = (id) => doc.getElementById(id);
    let last = null;
    const fmt = (x, d) => (fin(x) ? (Math.abs(x) < 0.5 * 10 ** -d ? 0 : x).toFixed(d) : '—');
    const fmtP = (p) => (!fin(p) ? '—' : p < 0.001 ? '< 0.001' : p.toFixed(3));
    const lab = (a, b) => `${esc(a)} vs ${esc(b)}`;
    function clear(msg) {
      last = null; $('ni-out').hidden = true; $('ni-csv').disabled = true; $('ni-r').disabled = true;
      $('ni-status').textContent = msg || 'Not calculated for the current input.';
    }
    function run() {
      try {
        const rows = win.parse($('src').value);
        const issue = !rows.length ? 'No usable contrast rows.' : win.inputIssue(rows);
        if (issue) return clear('Not calculated: ' + String(issue).replace(/<[^>]*>/g, ''));
        const model = $('f-model').value;
        const tau2 = model === 'FE' ? 0 : win.estimateTau2(rows, model);
        const E = { fitNMA: win.fitNMA };
        const imp = impact(E, rows, tau2);
        const method = model === 'REML' || model === 'ML' ? model : 'DL';
        const pw = pairwise(rows, { method, chiSqSF: win.chiSqSF });
        last = { rows, model, tau2, impact: imp, pairwise: pw };
        const own = (s) => [...new Set(rows.filter((r) => r.study === s).map((r) => (byCode(r.A, r.B) > 0 ? lab(r.B, r.A) : lab(r.A, r.B))))];
        $('ni-top-body').innerHTML = imp.studies.map((s, i) => {
          let m = 0;
          imp.matrix[i].forEach((x, j) => { if (x > imp.matrix[i][m]) m = j; });
          const big = imp.matrix[i].filter((x) => x >= 0.1).length;
          return `<tr><th scope="row">${esc(s)}</th><td>${own(s).join('; ')}</td><td>${fmt(100 * imp.matrix[i][m], 1)}%</td><td>${lab(...imp.comparisons[m])}</td><td>${big} of ${imp.comparisons.length}</td></tr>`;
        }).join('');
        $('ni-mat-head').innerHTML = '<tr><th scope="col">Study removed</th>' + imp.comparisons.map((cp) => `<th scope="col">${lab(...cp)}</th>`).join('') + '</tr>';
        $('ni-mat-body').innerHTML = imp.studies.map((s, i) => `<tr><th scope="row">${esc(s)}</th>` +
          imp.matrix[i].map((x) => `<td${x >= 0.1 ? ' class="ni-hi"' : ''}>${fmt(100 * x, 1)}</td>`).join('') + '</tr>').join('');
        const est = (m) => `${fmt(m.est, 3)} [${fmt(m.lower, 3)}, ${fmt(m.upper, 3)}]`;
        $('ni-pw-body').innerHTML = pw.comparisons.map((p) => `<tr><th scope="row">${lab(p.a, p.b)}</th><td>${p.k}</td><td>${est(p.common)}</td><td>${p.k > 1 ? est(p.random) : '—'}</td>` +
          `<td>${p.k > 1 ? fmt(p.tau2, 4) : '—'}</td><td>${p.k > 1 ? `${fmt(p.Q, 2)} (${p.df}), ${fmtP(p.pQ)}` : '—'}</td>` +
          `<td>${p.k > 1 ? fmt(100 * p.I2, 1) + '%' + (p.lowerI2 !== null ? ` [${fmt(100 * p.lowerI2, 1)}%, ${fmt(100 * p.upperI2, 1)}%]` : '') : '—'}</td></tr>`).join('');
        const tauName = { DL: 'DerSimonian-Laird', REML: 'REML', ML: 'maximum-likelihood' }[method];
        $('ni-pw-note').textContent = `Each comparison is the first treatment minus the second, with the two names in code-unit order (A vs B), not the order of entry; the R download turns netpairwise's own labels and signs (for example B:A) into this. τ² is estimated separately for each comparison (${tauName}` +
          (model === 'PM' || model === 'FE' ? '; netpairwise offers DL, REML and ML, so DerSimonian-Laird is used here' : '') +
          '). A comparison with one study has no τ². Contrasts of a multi-arm study enter as they were entered, as in netpairwise.';
        $('ni-out').hidden = false; $('ni-csv').disabled = false; $('ni-r').disabled = false;
        $('ni-status').textContent = `Impact of ${imp.studies.length} studies on ${imp.comparisons.length} comparisons, ` +
          (model === 'FE' ? 'common-effect model (τ² = 0)' : `random-effects model with τ² = ${fmt(tau2, 4)} (${model}) held fixed when a study is removed`) +
          `; ${pw.comparisons.length} direct comparisons pooled.`;
      } catch (e) {
        clear('Not calculated: the network cannot be fitted' + (e && e.message && e.message !== 'singular' ? ' (' + e.message + ')' : '') + '.');
      }
    }
    function download(name, text, type) {
      const url = URL.createObjectURL(new Blob([text], { type }));
      const a = doc.createElement('a'); a.href = url; a.download = name;
      doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    $('ni-run').addEventListener('click', run);
    $('ni-csv').addEventListener('click', () => { if (last) download('netimpact-netpairwise.csv', csv(last), 'text/csv'); });
    $('ni-r').addEventListener('click', () => { if (last) download('netimpact-netpairwise.R', rCode(last), 'text/plain'); });
    for (const id of ['src', 'f-model']) {
      const el = $(id);
      if (el) { el.addEventListener('input', () => clear()); el.addEventListener('change', () => clear()); }
    }
    win.AlmNetImpact.last = () => last;
  }

  return { impact, pairwise, tau2Lik, rCode, csv, mount };
});
