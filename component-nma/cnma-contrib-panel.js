/* component-nma: the "Where does each component effect come from?" panel (engine: cnma-contrib.js).
 * Reads the contrasts and the inactive component of the multi-arm panel, the interactions of the interaction panel (only
 * when ticked) and the page's model, level and preset tau. Nothing else on the page is changed. */
(function (g) {
  'use strict';
  const fail = (m) => { throw new Error(m); };
  const rStr = (s) => JSON.stringify(String(s));

  function csv(res) {
    const q = (s) => { const t = String(s); const u = /^[=+@\t\r]/.test(t) ? "'" + t : t; return /[",\n]/.test(u) ? '"' + u.replace(/"/g, '""') + '"' : u; };
    const L = ['type,name,contribution,lowest_over_orders,highest_over_orders,flow,estimate,comparisons_in_path'];
    res.comparisons.forEach((c, i) => L.push(['comparison', q(c.label), c.contribution, res.range.lo[i], res.range.hi[i], c.flow, c.est, ''].join(',')));
    res.studies.forEach((s) => L.push(['study', q(s.study), s.contribution, '', '', '', '', ''].join(',')));
    res.paths.forEach((p) => L.push(['path', q(p.parts.map((x) => `${Number(x.b.toPrecision(6))} x (${x.label})`).join(' + ')), '', '', '', p.flow, p.est, p.length].join(',')));
    for (const [k, v] of [['component', res.component], ['model', res.model], ['inactive', res.off], ['component_effect', res.estimate], ['sum_of_flow_x_path_estimate', res.rebuilt], ['flow_in_paths_of_up_to_4', res.assignedShort]]) L.push(['setting', k, q(v), '', '', '', '', ''].join(','));
    return L.join('\n') + '\n';
  }

  // The same decomposition in base R on top of a netmeta fit. netmeta itself has no contributions for this model.
  const R_BODY = `
# --- evidence contributions (Yang et al. 2026, doi:10.1186/s12874-026-02766-8), completed with paths of any length ---
solve_path <- function(E, s, tol = 1e-9) {               # b >= 0 with E b = unit vector of component s, or NULL
  u <- as.numeric(seq_len(nrow(E)) == s); q <- qr(E, tol = tol)
  if (q$rank < ncol(E)) return(NULL)
  b <- qr.coef(q, u); if (max(abs(E %*% b - u)) > 1e-8 || any(b < 1e-9)) NULL else as.numeric(b)
}
cnma_contributions <- function(fit, component, model = "random", kmax = 4, tol = 1e-10) {
  X <- fit$X.matrix; w <- 1 / fit[[paste0("seTE.adj.", model)]]^2; s <- match(component, fit$comps)
  h <- drop(solve(t(X) %*% (w * X))[s, ] %*% t(X)) * w                        # row of the component hat matrix
  keep <- abs(h) > 1e-12 * max(abs(h)); D <- (sign(h) * X)[keep, , drop = FALSE]
  key <- apply(D + 0, 1, paste, collapse = ","); first <- !duplicated(key)
  E <- t(D[first, , drop = FALSE]); id <- match(key, key[first]); f <- as.numeric(tapply(abs(h)[keep], id, sum))
  y <- as.numeric(tapply((h * fit$TE)[keep], id, sum)) / f
  ord <- order(apply(E, 2, function(e) paste(sapply(c(1, -1), function(g) paste(sort(fit$comps[e * g > 0], method = "radix"), collapse = "+")), collapse = "|")), method = "radix")
  E <- E[, ord, drop = FALSE]; f <- f[ord]; y <- y[ord]                       # the page's fixed order of comparisons
  side <- function(e, sg) { v <- fit$comps[e * sg > 0]; if (length(v)) paste(v, collapse = "+") else inactive }
  lab <- apply(E, 2, function(e) paste(side(e, 1), "vs", side(e, -1)))
  left <- f; prop <- numeric(length(f)); paths <- list()
  take <- function(i, b) { phi <- min(left[i] / b); left[i] <<- left[i] - phi * b; left[left <= tol] <<- 0
    prop[i] <<- prop[i] + phi * b / sum(b)
    paths[[length(paths) + 1]] <<- data.frame(path = paste(sprintf("%g x (%s)", signif(b, 6), lab[i]), collapse = " + "), length = length(i), flow = phi, estimate = sum(b * y[i])) }
  P <- E > 0; N <- E < 0
  for (k in seq_len(min(kmax, nrow(E), ncol(E)))) { cb <- combn(ncol(E), k)   # short paths first
    for (j in seq_len(ncol(cb))) { i <- cb[, j]; if (any(left[i] <= 0)) next
      p <- rowSums(P[, i, drop = FALSE]) > 0; n <- rowSums(N[, i, drop = FALSE]) > 0
      if (!p[s] || any((p != n)[-s])) next
      b <- solve_path(E[, i, drop = FALSE], s); if (!is.null(b)) take(i, b) } }
  repeat { i <- which(left > 0); if (!length(i)) break                        # the rest: exact longer paths
    cc <- sum(left[i] * E[s, i]); if (cc <= tol) break
    b <- left[i] / cc
    repeat { q <- qr(E[, i, drop = FALSE], tol = 1e-9); if (q$rank == length(i)) break
      z <- numeric(length(i)); piv <- q$pivot; z[piv[q$rank + 1]] <- 1
      z[piv[seq_len(q$rank)]] <- -qr.coef(qr(E[, i[piv[seq_len(q$rank)]], drop = FALSE]), E[, i[piv[q$rank + 1]]])
      if (sum(z) < -1e-9) z <- -z
      r <- ifelse(z > 1e-12, b / z, Inf); o <- which.min(r); b <- b - r[o] * z; ok <- b > 1e-12; ok[o] <- FALSE; i <- i[ok]; b <- b[ok] }
    b <- solve_path(E[, i, drop = FALSE], s); if (is.null(b)) break
    take(i, b) }
  paths <- do.call(rbind, paths)
  list(comparisons = data.frame(comparison = lab, contribution = prop)[order(-prop), ], paths = paths,
       effect = unname(fit[[paste0("Comp.", model)]][s]), rebuilt = sum(paths$flow * paths$estimate), assigned = sum(paths$flow))
}
`;
  function rCode(rows, res) {
    const c = (f) => 'c(' + rows.map(f).join(', ') + ')';
    const extra = (res.level !== 0.95 ? `, level.ma = ${res.level}` : '') + (res.tauPreset !== null ? `, tau.preset = ${res.tauPreset}` : '');
    const L = ['# Evidence contributions to a component effect, as shown on the allmeta component-nma page',
      '# netmeta fits the model; netmeta::netcontrib() accepts ordinary networks only, so the decomposition is written out below.',
      'library(netmeta)', `inactive <- ${res.off ? rStr(res.off) : '"none"'}`,
      'd <- data.frame(', '  studlab = ' + c((r) => rStr(r.study)) + ',', '  treat1 = ' + c((r) => rStr(r.t1)) + ',', '  treat2 = ' + c((r) => rStr(r.t2)) + ',',
      '  TE = ' + c((r) => String(r.te)) + ',', '  seTE = ' + c((r) => String(r.se)) + ')',
      `fit <- discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = ${res.off ? 'inactive' : 'NULL'}${extra})`];
    if (res.interactions.length) {
      L.push('C <- fit$C.matrix', ...res.interactions.map((ia) => `C <- createC(C, comb.ia = ${rStr(ia.split(' * ').join('+'))})`),
        `fit <- discomb(TE, seTE, treat1, treat2, studlab, data = d, C.matrix = C${extra})`);
    }
    return L.join('\n') + '\n' + R_BODY + `\nres <- cnma_contributions(fit, ${rStr(res.component)}, model = ${rStr(res.model)})\nprint(res, digits = 4)\n`
      + 'stopifnot(abs(res$assigned - 1) < 1e-6, abs(res$rebuilt - res$effect) < 1e-6)\n';
  }

  function analyse(M, K, text, o) {
    const fit = M.fit(text, o), des = fit.design;
    if (!des) fail('The fitted model holds no design.');
    const d = { X: des.X, y: des.y, studies: des.studies, comps: fit.comps, off: fit.inactive, ...des[o.model] };
    const names = o.component ? [o.component] : fit.comps;
    return names.map((c) => {
      const r = K.contributions(d, c);
      r.range = K.orderRange(r.edges, r.s, { orders: 50 });
      return Object.assign(r, { model: o.model, off: fit.inactive, level: fit.level, tauPreset: fit.tauPreset, interactions: fit.interactions, warnings: fit.warnings });
    });
  }

  function mount(doc) {
    const M = g.AlmCnmaMultiarm, K = g.AlmCnmaContrib, anchor = doc.getElementById('cia-panel') || doc.getElementById('cma-panel');
    if (!M || !K || !anchor || doc.getElementById('ccb-panel')) return;
    const $ = (id) => doc.getElementById(id);
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const sec = doc.createElement('section');
    sec.id = 'ccb-panel'; sec.className = 'panel'; sec.setAttribute('data-alm-noautosave', ''); sec.setAttribute('aria-labelledby', 'ccb-title');
    sec.style.cssText = 'grid-column:1/-1;min-width:0;max-width:100%';
    const th = (a) => '<thead><tr>' + a.map((x) => `<th scope="col">${x}</th>`).join('') + '</tr></thead>';
    sec.innerHTML = '<h2 id="ccb-title">Where does each component effect come from?</h2>'
      + '<p id="ccb-note" class="hint">Optional. Shows how much each comparison and each study contributes to one component effect, using the contrasts of the multi-arm panel above and the model chosen at the top. Evidence for a component rarely forms one route through the network: it is built from sets of comparisons in which every other component cancels (pseudo-paths; <a href="https://doi.org/10.1186/s12874-026-02766-8" target="_blank" rel="noopener">Yang et al. 2026</a>).</p>'
      + '<label for="ccb-comp">Component</label> <select id="ccb-comp" aria-describedby="ccb-note" autocomplete="off"></select>'
      + '<label style="display:flex;gap:0.45rem;align-items:center"><input type="checkbox" id="ccb-ia" style="width:auto;margin:0" autocomplete="off"> Include the interactions listed in the interaction panel</label>'
      + '<button type="button" id="ccb-run" class="primary">Show contributions</button> <button type="button" id="ccb-csv" disabled>Download contributions CSV</button> <button type="button" id="ccb-r" disabled>Download R code</button>'
      + '<p id="ccb-status" role="status" aria-live="polite">Not calculated.</p><div id="ccb-out" hidden>'
      + `<div class="ccb-wrap"><table aria-label="Contribution of each comparison">${th(['Comparison', 'Contribution', 'Range over path orders', 'Its estimate'])}<tbody id="ccb-edges"></tbody></table></div>`
      + `<div class="ccb-wrap"><table aria-label="Contribution of each study">${th(['Study', 'Contribution'])}<tbody id="ccb-studies"></tbody></table></div>`
      + `<details><summary>Pseudo-paths</summary><div class="ccb-wrap"><table aria-label="Pseudo-paths and their flow">${th(['Comparisons and coefficients', 'Flow', 'Path estimate'])}<tbody id="ccb-paths"></tbody></table></div></details>`
      + '<p id="ccb-summary" style="font-size:0.85rem"></p></div>'
      + '<style>#ccb-panel .ccb-wrap{overflow-x:auto;max-width:100%;contain:inline-size}#ccb-panel button{margin:0.2rem 0}</style>';
    anchor.insertAdjacentElement('afterend', sec);
    let last = null;
    const pct = (x) => (100 * x).toFixed(1) + '%', num = (x) => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3);
    function clear(msg) {
      last = null; $('ccb-out').hidden = true; $('ccb-csv').disabled = true; $('ccb-r').disabled = true;
      $('ccb-status').textContent = msg || 'Not calculated for the current input.';
    }
    function options() {
      const val = (id) => {
        const el = $(id); if (!el) return '';
        if (el.validity && el.validity.badInput) fail('The ' + el.id + ' field is not a valid number.');
        return String(el.value).trim();
      };
      const level = val('level') === '' ? 0.95 : Number(val('level')), tt = val('tau-preset'), tauPreset = tt === '' ? null : Number(tt);
      if (!(level > 0 && level < 1)) fail('Confidence level must be a number strictly between 0 and 1.');
      if (tauPreset !== null && !(Number.isFinite(tauPreset) && tauPreset >= 0)) fail('Preset τ must be blank or a non-negative number.');
      const ia = $('ccb-ia').checked && g.AlmCnmaInteractions && $('cia-src') ? g.AlmCnmaInteractions.parseList($('cia-src').value) : [];
      if ($('ccb-ia').checked && !ia.length) fail('No interaction is listed in the interaction panel.');
      return { model: val('model') === 'common' ? 'common' : 'random', level, tauPreset, inactive: val('cma-inactive'), interactions: ia, stats: g };
    }
    function refresh() {
      const keep = $('ccb-comp').value;
      try {
        // only the component names are needed: a preset tau skips the heterogeneity search
        const comps = M.fit($('cma-src').value, Object.assign(options(), { tauPreset: 1 })).comps;
        $('ccb-comp').innerHTML = comps.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        if (comps.includes(keep)) $('ccb-comp').value = keep;
      } catch (_) { $('ccb-comp').innerHTML = ''; }
    }
    function run() {
      try {
        const text = $('cma-src').value, o = options();
        if (!$('ccb-comp').value) refresh();
        const res = analyse(M, K, text, Object.assign(o, { component: $('ccb-comp').value }))[0];
        const order = res.comparisons.map((_, i) => i).sort((a, b) => res.comparisons[b].contribution - res.comparisons[a].contribution);
        const bar = (x) => `<span aria-hidden="true" style="display:inline-block;height:0.6em;margin-right:0.4em;background:currentColor;opacity:0.45;width:${(6 * x).toFixed(2)}em"></span>`;
        $('ccb-edges').innerHTML = order.map((i) => { const c = res.comparisons[i]; return `<tr><td><code>${esc(c.label)}</code></td><td>${bar(c.contribution)}${pct(c.contribution)}</td><td>${pct(res.range.lo[i])} to ${pct(res.range.hi[i])}</td><td>${num(c.est)}</td></tr>`; }).join('');
        $('ccb-studies').innerHTML = res.studies.map((s) => `<tr><td>${esc(s.study)}</td><td>${bar(s.contribution)}${pct(s.contribution)}</td></tr>`).join('');
        $('ccb-paths').innerHTML = res.paths.map((p) => `<tr><td>${p.parts.map((x) => `${Number(x.b.toPrecision(4))} &times; (<code>${esc(x.label)}</code>)`).join(' + ')}</td><td>${pct(p.flow)}</td><td>${num(p.est)}</td></tr>`).join('');
        const long = 1 - res.assignedShort;
        $('ccb-summary').textContent = `${o.model === 'common' ? 'Common-effect' : 'Random-effects'} model. The ${res.paths.length} path estimates, weighted by their flow, give ${num(res.rebuilt)}: the model's effect of ${res.component} is ${num(res.estimate)}. `
          + (long > 5e-4 ? `${pct(long)} of the evidence runs through paths of more than four comparisons. ` : 'All of the evidence runs through paths of at most four comparisons. ')
          + 'Paths of equal length can be taken in more than one order; the range shows the lowest and highest contribution over 50 random orders. A contribution says how much a comparison is used, not how trustworthy it is.';
        $('ccb-out').hidden = false; $('ccb-csv').disabled = false; $('ccb-r').disabled = false;
        $('ccb-status').textContent = `Contributions to ${res.component} from ${res.studies.length} studies.` + res.warnings.map((w) => ' Warning: ' + w).join('');
        last = { res, rows: M.parse(text, []) };
      } catch (e) { clear('Not calculated: ' + e.message); }
    }
    function download(name, text, type) {
      const url = URL.createObjectURL(new Blob([text], { type })), a = doc.createElement('a');
      a.href = url; a.download = name; doc.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    }
    $('ccb-run').addEventListener('click', run);
    $('ccb-csv').addEventListener('click', () => { if (last) download('cnma-contributions.csv', csv(last.res), 'text/csv'); });
    $('ccb-r').addEventListener('click', () => { if (last) download('cnma-contributions.R', rCode(last.rows, last.res), 'text/plain'); });
    $('ccb-comp').addEventListener('change', () => clear());
    for (const id of ['cma-src', 'cma-inactive', 'cia-src', 'model', 'level', 'tau-preset', 'ccb-ia']) {
      const el = $(id);
      if (el) for (const ev of ['input', 'change']) el.addEventListener(ev, () => { clear(); if (!['model', 'level', 'tau-preset'].includes(id)) refresh(); });
    }
    refresh();
  }

  const api = { analyse, csv, rCode, mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    g.AlmCnmaContribPanel = api;
    if (g.document) {
      if (g.document.readyState === 'complete') mount(g.document);
      else g.addEventListener('load', () => mount(g.document));
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
