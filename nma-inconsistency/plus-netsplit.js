/* nma-inconsistency: further netsplit / decomp.design output (additive, display only).
 *
 * Adds, below the validated results and without changing any of them:
 *   - per split comparison: number of studies with direct evidence (k), proportion of
 *     direct evidence, network estimate, and numeric 95% confidence intervals for the
 *     network, direct, indirect and difference estimates (netsplit(ci = TRUE));
 *   - pooled heterogeneity: generalised Q, df, p, I² with 95% CI (Higgins & Thompson
 *     2002 test-based interval), and the selected model's τ² and τ;
 *   - Q decomposition at common-effect weights: total, within designs, between designs
 *     (decomp.design Q.decomp);
 *   - per design: within-design Q (Q.het.design) and the design's contribution to the
 *     between-designs Q (Q.inc.design; with a random-effects model also at the model τ²,
 *     the Q.inc.random.preset convention used by the main test).
 *
 * Every number is computed from the page's own engine functions (fitNMA, nodeSplit, dbt,
 * maStudies, maConsistency, maGLS, chiSqSF) at the τ² of the displayed analysis. The
 * module re-derives the displayed node-splits and refuses to show anything if they do not
 * match the validated result exactly, or if the design contributions do not add up to
 * the displayed between-designs Q. It never writes to the validated regions (#ns-body,
 * #dbt, #ns-plot) or to the exported state.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const fin = x => typeof x === 'number' && Number.isFinite(x);
  const f = (x, d) => fin(x) ? x.toFixed(d) : '—';
  const fp = p => !fin(p) ? '—' : p < 0.001 ? '< 0.001' : p.toFixed(3);

  function ci(mean, se, z) { return { mean, se, lower: mean - z * se, upper: mean + z * se }; }

  // Higgins & Thompson (2002, Stat Med 21:1539) test-based interval for H, as I² = (H² − 1)/H².
  function i2(Q, df, z) {
    if (!(df >= 1) || !fin(Q)) return { I2: null, lower: null, upper: null };
    const k = df + 1, H = Math.sqrt(Q / df);
    let se = null;
    // Q > k: large-Q formula for any k >= 2 (so df = 1 too); Q <= k: small-Q formula, which needs k > 2
    // (at k = 2 there is no interval, as in netmeta/meta).
    if (Q > k) se = 0.5 * (Math.log(Q) - Math.log(k - 1)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3));
    else if (k > 2) se = Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) ** 2)));
    const toI2 = h => Math.max(0, (h * h - 1) / (h * h));
    const I2 = toI2(Math.max(1, H));
    if (se === null || !fin(se)) return { I2, lower: null, upper: null };
    // The interval is centred on log(max(1, H)): with Q <= df, H < 1 is truncated before the interval is formed.
    const logH = Math.log(Math.max(1, H));
    return { I2, lower: toI2(Math.max(1, Math.exp(logH - z * se))), upper: toI2(Math.max(1, Math.exp(logH + z * se))) };
  }

  function contrastOf(fit, a, b) {
    const ia = fit.idx[a], ib = fit.idx[b];
    const ga = ia > 0 ? fit.beta[ia - 1] : 0, gb = ib > 0 ? fit.beta[ib - 1] : 0;
    const vaa = ia > 0 ? fit.cov[ia - 1][ia - 1] : 0, vbb = ib > 0 ? fit.cov[ib - 1][ib - 1] : 0;
    const vab = ia > 0 && ib > 0 ? fit.cov[ia - 1][ib - 1] : 0;
    return { mean: ga - gb, v: vaa + vbb - 2 * vab };
  }

  // Q of each design's own fit, and each design's share of the nested between-designs Q.
  function designTable(rows, t2) {
    const studies = maStudies(rows);
    const key = s => JSON.stringify(s.trts);
    const designs = [], colStart = new Map(), byDesign = new Map();
    let nCols = 0;
    for (const s of studies) {
      const k = key(s);
      if (!colStart.has(k)) { colStart.set(k, nCols); designs.push(k); byDesign.set(k, []); nCols += s.trts.length - 1; }
      byDesign.get(k).push(s);
    }
    const cons = maConsistency(studies, null, t2);
    const full = maGLS(studies, nCols, (s, j) => [[colStart.get(key(s)) + j, 1]], 1, t2);
    const contrib = new Map(designs.map(k => [k, 0]));
    full.blocks.forEach((b, i) => {
      const c = cons.blocks[i], d = b.fit.map((v, a) => v - c.fit[a]);
      const q = d.reduce((acc, da, a) => acc + da * b.Vi[a].reduce((u, w, e) => u + w * d[e], 0), 0);
      const k = key(b.s); contrib.set(k, contrib.get(k) + q);
    });
    return designs.map(k => {
      const ss = byDesign.get(k), n = ss[0].trts.length - 1;
      const own = maGLS(ss, n, (s, j) => [[j, 1]], 1, 0);
      const df = (ss.length - 1) * n;
      return { design: JSON.parse(k), studies: ss.length, Q: df > 0 ? own.Q : 0, df, p: df > 0 ? chiSqSF(own.Q, df) : null, contribution: contrib.get(k) };
    });
  }

  function sameNumber(a, b) { return a === b || (Number.isNaN(a) && Number.isNaN(b)); }
  function sameSplits(mine, shown) {
    if (!Array.isArray(shown) || mine.length !== shown.length) return false;
    return mine.every((r, i) => { const s = shown[i]; return s.comparison === r.comparison && sameNumber(s.direct.mean, r.direct.mean) && sameNumber(s.direct.se, r.direct.se) &&
      sameNumber(s.indirect.mean, r.indirect.mean) && sameNumber(s.indirect.se, r.indirect.se) && sameNumber(s.diff, r.diff) && sameNumber(s.seDiff, r.seDiff) && sameNumber(s.p, r.p); });
  }

  // Pure computation from rows + the displayed analysis (model, τ², node-splits, global test).
  function compute(rows, shown) {
    if (!shown || shown.status === 'refused' || !Array.isArray(shown.nodeSplit)) return { status: 'unavailable', reason: shown && shown.reason ? shown.reason : 'no accepted analysis' };
    const t2 = shown.tau2, z = Z975;
    let ns, fit, agg, fit0, g0, gT, designs;
    try {
      ns = nodeSplit(rows, undefined, t2);
      if (!sameSplits(ns, shown.nodeSplit)) return { status: 'unavailable', reason: 'the input no longer matches the displayed analysis; run the tests again' };
      fit = fitNMA(rows, undefined, t2);
      agg = maConsistency(maStudies(rows), fit.refTrt, t2);
      fit0 = fitNMA(rows, undefined, 0);
      g0 = dbt(rows, 0);
      gT = dbt(rows, t2);
      designs = designTable(rows, 0);
      if (shown.model !== 'FE') { const r = designTable(rows, t2); designs.forEach((d, i) => { d.contributionModel = r[i].contribution; }); }
    } catch (e) { return { status: 'unavailable', reason: 'not computable for this network (' + (e && e.message ? e.message : 'numerical problem') + ')' }; }
    const between = g0.df > 0 ? g0.Q : 0;
    const sum = (k) => designs.reduce((a, d) => a + d[k], 0);
    const tolOk = (a, b) => Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b));
    if (!tolOk(sum('contribution'), between) || (shown.model !== 'FE' && !tolOk(sum('contributionModel'), gT.df > 0 ? gT.Q : 0)))
      return { status: 'unavailable', reason: 'design contributions do not add up to the between-designs Q' };
    const within = sum('Q'), dfWithin = sum('df');
    // Recover each split's ordered pair from its label (pairs are code-unit sorted, as in nodeSplit).
    const pairOf = new Map();
    for (const a of fit.trts) for (const b of fit.trts) if (a < b) {
      const label = comparisonLabel(a, b);   // the engine's label (index.html), one label per pair
      pairOf.set(label, pairOf.has(label) ? null : [a, b]);
    }
    if (ns.some(r => !pairOf.get(r.comparison))) return { status: 'unavailable', reason: 'treatment labels make a comparison ambiguous' };
    const splits = ns.map(r => {
      const [a, b] = pairOf.get(r.comparison);
      const net = contrastOf(fit, a, b), pa = contrastOf(agg, a, b);
      return {
        comparison: r.comparison, k: r.kDirect,
        prop: pa.v / (r.direct.se * r.direct.se),
        network: ci(net.mean, Math.sqrt(net.v), z),
        direct: ci(r.direct.mean, r.direct.se, z), indirect: ci(r.indirect.mean, r.indirect.se, z),
        diff: ci(r.diff, r.seDiff, z), z: r.z, p: r.p,
      };
    });
    const het = Object.assign({ Q: fit0.Q, df: fit0.df, p: fit0.df > 0 ? chiSqSF(fit0.Q, fit0.df) : null, tau2: t2, tau: Math.sqrt(t2) }, i2(fit0.Q, fit0.df, z));
    return {
      status: 'ok', model: shown.model, tau2: t2, het, splits, nTrts: fit.trts.length,
      decomp: {
        total: { Q: fit0.Q, df: fit0.df, p: fit0.df > 0 ? chiSqSF(fit0.Q, fit0.df) : null },
        within: { Q: within, df: dfWithin, p: dfWithin > 0 ? chiSqSF(within, dfWithin) : null },
        // Two treatments: one design, so there is nothing between designs (netmeta: Q.inconsistency NA).
        between: { Q: fit.trts.length === 2 ? null : between, df: g0.df, p: g0.df > 0 ? g0.p : null },
      },
      designs,
    };
  }

  // Designs that carry most of the between-designs Q (common effect): largest shares, until 80% of Q is named
  // (at most three). decomp.design() returns these contributions only as an unsorted per-contrast vector.
  function driversText(R) {
    const b = R.decomp.between;
    if (!(b.df > 0) || !(b.Q > 0)) return '';
    const sorted = R.designs.map(d => ({ name: d.design.join(':'), c: d.contribution })).sort((x, y) => y.c - x.c);
    const named = []; let cum = 0;
    for (const d of sorted) { if (named.length >= 3 || (named.length > 0 && cum >= 0.8 * b.Q)) break; cum += d.c; named.push(d); }
    const list = named.map(d => `${d.name} ${(100 * d.c / b.Q).toFixed(1)}%`).join(', ');
    const head = b.p < 0.05 ? `The design-by-treatment test is significant at 0.05 (common effect, p = ${fp(b.p)}); the designs where direct evidence departs most from the rest of the network are` : 'Largest contributions to the between-designs Q (common effect):';
    return `${head} ${list} of Q = ${f(b.Q, 2)}.`;
  }
  const cell = c => c ? `${f(c.mean, 3)} [${f(c.lower, 3)}; ${f(c.upper, 3)}]` : '—';
  const pct = x => fin(x) ? (100 * x).toFixed(1) + '%' : '—';
  let current = { status: 'unavailable', reason: 'no accepted analysis' };

  function render() {
    const box = $('plus-ns-more'); if (!box) return;
    const R = current;
    if (R.status !== 'ok') { box.innerHTML = `<p class="plus-sub">Not available: ${esc(R.reason)}.</p>`; return; }
    const re = R.model !== 'FE', h = R.het;
    const splitRows = R.splits.map(s => `<tr><th scope="row">${esc(s.comparison)}</th><td>${esc(s.k)}</td><td>${f(s.prop, 3)}</td><td>${cell(s.network)}</td><td>${cell(s.direct)}</td><td>${cell(s.indirect)}</td><td>${cell(s.diff)}</td></tr>`).join('');
    const d = R.decomp;
    const qRow = (label, q) => `<tr><th scope="row">${label}</th><td>${q.Q === null ? 'not applicable' : f(q.Q, 2)}</td><td>${esc(q.df)}</td><td>${fp(q.p)}</td></tr>`;
    const decompNote = R.nTrts === 2 ? ' Two treatments: there is one design, so the between-designs part is not applicable.'
      : d.between.df === 0 ? ' The between-designs part has 0 df, so it is not testable.' : '';
    const drivers = driversText(R);
    const desRows = R.designs.map(x => `<tr><th scope="row">${esc(x.design.join(':'))}</th><td>${esc(x.studies)}</td><td>${x.df > 0 ? f(x.Q, 2) : '—'}</td><td>${esc(x.df)}</td><td>${fp(x.p)}</td><td>${f(x.contribution, 2)}</td>${re ? `<td>${f(x.contributionModel, 2)}</td>` : ''}</tr>`).join('');
    box.innerHTML = `
      <p id="plus-ns-het">Heterogeneity (common-effect weights): Q = ${f(h.Q, 2)}, df = ${esc(h.df)}, p ${fin(h.p) && h.p < 0.001 ? '' : '= '}${fp(h.p)}; I² = ${pct(h.I2)}${h.lower !== null ? ` [95% CI ${pct(h.lower)}; ${pct(h.upper)}]` : ''}. ${re ? `Model τ² = ${f(h.tau2, 4)}, τ = ${f(h.tau, 4)} (${esc(R.model)}).` : 'Model: fixed effect (τ² = 0).'}</p>
      <div class="plus-table-wrap"><table class="plus-table" id="plus-ns-table"><caption>Per split comparison: studies with direct evidence (k), proportion of direct evidence, and estimates with 95% confidence intervals [lower; upper]; difference is direct minus indirect. ${re ? 'Random-effects weights at the model τ².' : 'Fixed-effect weights.'}</caption>
        <thead><tr><th scope="col">Comparison</th><th scope="col">k</th><th scope="col">Direct proportion</th><th scope="col">Network</th><th scope="col">Direct</th><th scope="col">Indirect</th><th scope="col">Difference</th></tr></thead>
        <tbody>${splitRows || '<tr><td colspan="7">No comparison can be split.</td></tr>'}</tbody></table></div>
      <div class="plus-table-wrap"><table class="plus-table" id="plus-ns-decomp"><caption>Decomposition of Q at common-effect weights (as decomp.design).${decompNote}</caption>
        <thead><tr><th scope="col">Source</th><th scope="col">Q</th><th scope="col">df</th><th scope="col">p</th></tr></thead>
        <tbody>${qRow('Total', d.total)}${qRow('Within designs', d.within)}${qRow('Between designs', d.between)}</tbody></table></div>
      ${drivers ? `<p id="plus-ns-drivers">${esc(drivers)}</p>` : ''}
      <div class="plus-table-wrap"><table class="plus-table" id="plus-ns-designs"><caption>Per design: within-design Q (common effect) and the design's contribution to the between-designs Q${re ? ', at common-effect weights and at the model τ²' : ''}. A dash means the design has one study.</caption>
        <thead><tr><th scope="col">Design</th><th scope="col">Studies</th><th scope="col">Within-design Q</th><th scope="col">df</th><th scope="col">p</th><th scope="col">Contribution (common)</th>${re ? '<th scope="col">Contribution (model τ²)</th>' : ''}</tr></thead>
        <tbody>${desRows}</tbody></table></div>`;
  }

  function refresh() {
    const shown = typeof window._almLastInco === 'function' ? window._almLastInco() : null;
    const src = $('src');
    const rows = shown && shown.status !== 'refused' && src ? window.parse(src.value) : [];
    current = compute(rows, shown);
    render();
    return current;
  }

  window.AlmIncoNetsplit = { compute, refresh, state: () => current, i2 };
  const dbtEl = $('dbt');
  if (dbtEl && typeof MutationObserver === 'function') new MutationObserver(refresh).observe(dbtEl, { childList: true, subtree: true, characterData: true });
  refresh();
})();
