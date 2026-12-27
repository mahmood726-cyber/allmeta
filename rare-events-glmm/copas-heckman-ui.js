/* rare-events-glmm/copas-heckman-ui.js — panel for copas-heckman.js: how the pooled odds ratio changes if small studies went
 * unpublished. Reads the page's Studies box; changes nothing above it. */
(function (root) {
  'use strict';
  const C = root.AlmRareCopasHeckman, T0 = root.AlmRareProfileBartlett, doc = root.document;
  const MAIN = 'profile', OTHER = 'wald', SVG = 'http://www.w3.org/2000/svg';
  const NAME = { profile: 'profile-likelihood', wald: 'Wald' };
  const or = x => { if (x === Infinity) return '∞'; if (x === -Infinity) return '0'; if (!Number.isFinite(x)) return '—'; const e = Math.exp(x); return e >= 1e4 || e < 1e-3 ? e.toExponential(2) : e < 0.1 ? e.toPrecision(3) : e.toFixed(3); };
  const range = c => Number.isNaN(c.lo) || Number.isNaN(c.hi) ? '—' : or(c.lo) + ' to ' + or(c.hi);
  const pct = x => (100 * x).toFixed(x > 0.995 && x < 1 ? 1 : 0) + '%';
  const cnt = x => x < 10 ? x.toFixed(1) : x.toFixed(0);
  const says = { above: 'OR above 1', below: 'OR below 1', includes: 'interval includes 1' };
  function mount() {
    const src = doc.getElementById('src'), section = doc.createElement('section');
    section.className = 'panel'; section.id = 'chr-panel'; section.setAttribute('data-alm-noautosave', ''); section.setAttribute('aria-label', 'Publication bias sensitivity analysis');
    const el = (tag, text, parent, id) => { const e = doc.createElement(tag); if (text) e.textContent = text; if (id) e.id = id; (parent || details).appendChild(e); return e; };
    const details = doc.createElement('details'); section.appendChild(details);
    el('summary', 'Publication bias: what if small studies went unpublished? (Copas-Heckman sensitivity analysis)');
    el('p', 'Shows how the pooled odds ratio would change if small studies were less likely to be published than large ones, and at what point the conclusion changes. It uses the counts in the Studies box as they are, with no +0.5. It is a what-if analysis: the data cannot tell you how many studies are missing, so you choose the publication chances. The results above are unchanged.');
    const field = (label, node, id) => { const l = el('label', label); l.style.cssText = 'display:block;margin:.4rem 0;font-size:.9rem'; node.id = id; node.style.maxWidth = '100%'; l.appendChild(doc.createElement('br')); l.appendChild(node); return node; };
    const model = field('Model', doc.createElement('select'), 'chr-model');
    [['HN', 'Exact: hypergeometric-normal (CM.EL)'], ['CBN', 'Approximate: binomial-normal (CM.AL), for rare events only']].forEach(o => { const e = el('option', o[1], model); e.value = o[0]; });
    const text = v => { const e = doc.createElement('input'); e.type = 'text'; e.inputMode = 'decimal'; e.value = v; e.size = 7; return e; };
    const pmax = field('Chance that the largest study was published (0.5 to below 1)', text('0.999'), 'chr-pmax');
    const floor = field('Lowest chance to try for the smallest study (0.01 or more)', text('0.1'), 'chr-floor');
    const run = el('button', 'Run sensitivity analysis', null, 'chr-run'); run.type = 'button';
    const status = el('p', '', null, 'chr-status'); status.setAttribute('role', 'status');
    const out = el('div', '', null, 'chr-out');
    let last = null, job = 0; root.__almLastRareCopasHeckman = () => last;
    const clear = () => { const had = last || out.firstChild || run.disabled; job++; last = null; run.disabled = false; out.replaceChildren(); if (had) status.textContent = 'Inputs changed: press Run sensitivity analysis.'; };
    [src, model, pmax, floor].forEach(e => { if (e) { e.addEventListener('input', clear); e.addEventListener('change', clear); } });
    const num = e => /^\s*\d*\.?\d+\s*$/.test(e.value) ? Number(e.value) : NaN;
    run.addEventListener('click', () => {
      const me = ++job; last = null; out.replaceChildren(); run.disabled = true; status.textContent = 'Computing…';
      let gen;
      const fail = e => { run.disabled = false; status.textContent = 'Not computed: ' + e.message + '.'; };
      const next = () => {
        if (me !== job) return;
        let s; try { gen = gen || C.steps(T0.parse(src.value), { model: model.value, pmax: num(pmax), floor: num(floor) }); s = gen.next(); } catch (e) { return fail(e); }
        if (!s.done) { status.textContent = 'Computing… ' + s.value.done + ' of ' + s.value.of; return setTimeout(next, 0); }
        run.disabled = false; status.textContent = ''; try { render(s.value); last = s.value; } catch (e) { out.replaceChildren(); fail(e); }
      };
      setTimeout(next, 20);
    });
    function tipText(t, r, kind) {
      const w = 'With the ' + NAME[kind] + ' interval, ';
      if (t.from === 'none') return w + 'no interval is available without selection, so no change point is given.';
      if (!t.at) return w + 'the conclusion (' + says[t.from] + ') does not change down to a ' + pct(r.floor) + ' publication chance for the smallest study.';
      return w + 'the conclusion changes from “' + says[t.from] + '” to “' + says[t.to] + '” once the smallest study has a publication chance of about ' + pct(t.at.pmin) +
        ' or less, that is about ' + cnt(t.at.M) + ' unpublished studies beside the ' + r.N + ' published (' + pct(t.at.share) + ' of all studies published).';
    }
    function render(r) {
      const head = el('p', tipText(r.tips[MAIN], r, MAIN), out, 'chr-tip'); head.style.fontWeight = '600';
      if (r.k < 10) el('p', 'Only ' + r.k + ' studies carry information here. Three parameters are estimated from them, and the paper tested the method with about 10 or more published studies: read this table as rough.', out, 'chr-few');
      chart(r);
      const wrap = el('div', '', out); wrap.style.overflowX = 'auto'; wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', 'Sensitivity table, scrolls sideways');
      const t = el('table', '', wrap), hr = el('tr', '', el('thead', '', t)), body = el('tbody', '', t); t.style.cssText = 'border-collapse:collapse;font-size:.85rem';
      const css = 'text-align:left;padding:.3rem .5rem;border-bottom:1px solid var(--border);font-variant-numeric:tabular-nums';
      ['Chance smallest study published', 'OR', '95% CI, ' + NAME[MAIN], 'Unpublished studies implied', 'Share of all studies published', '95% CI, ' + NAME[OTHER] + ' (as in the paper)', 'τ', 'ρ'].forEach(h => { const e = el('th', h, hr); e.scope = 'col'; e.style.cssText = css; });
      const add = (key, cells) => { const tr = el('tr', '', body); tr.dataset.p = key; cells.forEach((c, i) => { const e = el(i ? 'td' : 'th', c, tr); if (!i) { e.scope = 'row'; e.style.cssText = css + ';font-weight:normal'; } else e.style.cssText = css + ';white-space:nowrap'; }); };
      add('1', ['No selection (page model ' + (r.model === 'HN' ? 'CM.EL' : 'CM.AL') + ')', or(r.base.theta), range(r.base[MAIN]), '0', '100%', range(r.base[OTHER]), r.base.tau.toFixed(3), '—']);
      let bound = false;
      r.rows.forEach(q => {
        const M = cnt(q.M), share = pct(q.share);
        if (!q.ok) return add(q.pmin, [String(q.pmin), 'not found', '—', M, share, '—', '—', '—']);
        bound = bound || q.rhoBound;
        add(q.pmin, [String(q.pmin), or(q.theta), range(q[MAIN]), M, share, range(q[OTHER]) + (q.rhoBound ? ' †' : ''), q.tau.toFixed(3), q.rho.toFixed(3) + (q.rhoBound ? ' †' : '')]);
      });
      el('p', tipText(r.tips[OTHER], r, OTHER), out, 'chr-tip2');
      if (bound) el('p', '† The estimate of ρ is at its limit (±' + r.rhoMax + '), which is common. The Wald interval then treats ρ as known, which makes it too narrow; the profile-likelihood interval does not.', out, 'chr-bound');
      el('p', 'ρ is the correlation between a study’s true log odds ratio and its tendency to be published: with ρ above 0 studies with a higher OR are more likely to appear, with ρ below 0 those with a lower OR. Study size ranges from ' + r.nmin + ' to ' + r.nmax + ' participants; the largest is given a chance of ' + r.pmax + '.' +
        (r.dropped.length ? ' Studies with no events (or only events) in both arms count as published studies but do not change the estimates: ' + r.dropped.join(', ') + '.' : ''), out);
      const lim = el('p', 'Limits. Publication is modelled by study size, not by p-value; if studies were hidden because they were not significant, this method does not remove that bias. A small change in the table does not prove that there is no publication bias, and a small-study effect with another cause is read as selection. In our simulations, with the right publication chances entered, the method removed most of the bias, but its estimates varied more, so they were on average no closer to the truth than the unadjusted ones: use it to test a conclusion, not to replace the pooled odds ratio. Method: ', out, 'chr-limits');
      const a = el('a', 'Zhou et al. 2026, Statistics in Medicine, doi:10.1002/sim.70595', lim); a.href = 'https://doi.org/10.1002/sim.70595'; a.rel = 'noopener';
      lim.appendChild(doc.createTextNode('. The authors’ R code is at github.com/meta2020/remetasa-r. The profile-likelihood interval and the change point are additions of this page.'));
    }
    function chart(r) {
      const W = 520, H = 210, L = 48, B = 36, T = 10, R = 10, ok = r.rows.filter(q => q.ok), all = [r.base].concat(ok), v = [0];
      all.forEach(q => { v.push(q.theta); [q[MAIN].lo, q[MAIN].hi].forEach(x => { if (Number.isFinite(x)) v.push(x); }); });
      const lo = Math.max(-7, Math.min(...v)), hi = Math.min(7, Math.max(...v)), X = i => L + (W - L - R) * (all.length < 2 ? 0.5 : (i + 0.5) / all.length), Y = x => T + (H - T - B) * (hi - Math.max(lo, Math.min(hi, x))) / (hi - lo || 1);
      const mk = (n, at, tx) => { const e = doc.createElementNS(SVG, n); for (const k in at) e.setAttribute(k, at[k]); if (tx) e.textContent = tx; s.appendChild(e); return e; };
      const s = doc.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Pooled odds ratio with 95% ' + NAME[MAIN] + ' interval against the publication chance of the smallest study; the numbers are in the table below'); s.style.cssText = 'width:100%;max-width:' + W + 'px;height:auto;display:block';
      const t = { fill: 'currentColor', 'font-size': 11 };
      mk('line', { x1: L, x2: W - R, y1: Y(0), y2: Y(0), stroke: 'currentColor', 'stroke-dasharray': '4 3', opacity: 0.6 });
      [lo, 0, hi].filter((x, i, a) => i === a.findIndex(y => Math.abs(Y(y) - Y(x)) < 12)).forEach(x => mk('text', Object.assign({ x: L - 5, y: Y(x) + 4, 'text-anchor': 'end' }, t), or(x)));
      all.forEach((q, i) => {
        if (!Number.isNaN(q[MAIN].lo) && !Number.isNaN(q[MAIN].hi)) mk('line', { x1: X(i), x2: X(i), y1: Y(q[MAIN].hi), y2: Y(q[MAIN].lo), stroke: 'var(--accent)', 'stroke-width': 2 });
        mk('circle', { cx: X(i), cy: Y(q.theta), r: 4, fill: 'var(--accent)' });
        mk('text', Object.assign({ x: X(i), y: H - B + 16, 'text-anchor': 'middle' }, t), i ? String(q.pmin) : 'none');
      });
      mk('text', Object.assign({ x: L + (W - L - R) / 2, y: H - 4, 'text-anchor': 'middle' }, t), 'Publication chance of the smallest study (none = no selection); OR, log scale');
      out.appendChild(s);
    }
    doc.body.appendChild(section);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount); else mount();
})(window);
