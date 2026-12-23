/* influence/replicability.js -- replicability analysis of a meta-analysis (Jaljuli, Benjamini, Shenhav, Panagiotou &
 * Heller 2023, Statistics in Biosciences 15:372-396), as R's metarep::metarep() and find_umax().
 *
 * A significant pooled effect can rest on a single study. The replicability claim "at least u of the n studies have an
 * effect in the same direction" is tested by combining the n - u + 1 LARGEST one-sided p-values of the studies:
 *
 *   p_i (decreased) = Phi(z_i),  p_i (increased) = 1 - Phi(z_i),  z_i = estimate / SE
 *   r(u) = combination of the n - u + 1 largest p-values, by
 *            Pearson / Fisher            (t = 1):  P(chi-square(2L) > -2 sum ln p)
 *            truncated Pearson, Zaykin   (t < 1):  sum_k dbinom(k; L, t) P(Gamma(k) > -ln(w / t^k)),  w = product of the p <= t
 *          and r(u) = 1 when fewer than u studies have p <= t.
 *   two-sided r-value = min(1, 2 min(r decreased, r increased)).
 *   u_max = the largest u whose claim holds at level alpha (alpha/2 per direction for two-sided): a lower confidence
 *           bound on the number of studies with a decreased (u^L) and with an increased (u^R) effect.
 *   Common-effect variant: r(u) = the largest one-sided p-value of the common-effect (inverse-variance) meta-analysis
 *           over all subsets of n - u + 1 studies.
 *
 * Where the page goes beyond what R prints (each said on screen when it changes a number):
 *   - Tied z-values. metarep picks the studies with rank(p) >= u, and R's rank() gives tied values their average rank,
 *     so with ties it can combine fewer than n - u + 1 p-values and print an r-value that is too large. The page always
 *     takes the n - u + 1 largest.
 *   - Very small p-values. The truncated test multiplies the p-values, which underflows to 0 (R then prints an r-value of
 *     exactly 0, or NaN); the untruncated test replaces every p below 1e-40 by 1e-39. The page works with logarithms.
 *   - Common-effect model: metarep refits the meta-analysis for every subset (slow beyond about 15 studies); the page
 *     enumerates up to 3 million subsets directly and refuses beyond that instead of running for hours.
 *   rValueR() emulates metarep's statistic (ranks with ties, plain products, the 1e-39 floor). It does not run R or
 *   check REML refit convergence; metarep can fail without returning this statistic.
 *
 * Pure numerics are exported for Node (module.exports) and the browser (window.AlmReplicability); the DOM panel mounts
 * only in a browser page that has #repl-panel.
 */
(function (g) {
  'use strict';
  function fail(msg) { const e = new Error(msg); e.refusal = true; throw e; }
  // ---------- normal distribution (port of R's nmath pnorm_both) ----------
  const PA = [2.2352520354606839287, 161.02823106855587881, 1067.6894854603709582, 18154.981253343561249, 0.065682337918207449113];
  const PB = [47.20258190468824187, 976.09855173777669322, 10260.932208618978205, 45507.789335026729956];
  const PC = [0.39894151208813466764, 8.8831497943883759412, 93.506656132177855979, 597.27027639480026226, 2494.5375852903726711,
    6848.1904505362823326, 11602.651437647350124, 9842.7148383839780218, 1.0765576773720192317e-8];
  const PD = [22.266688044328115691, 235.38790178262499861, 1519.377599407554805, 6485.558298266760755, 18615.571640885098091,
    34900.952721145977266, 38912.003286093271411, 19685.429676859990727];
  const PP = [0.21589853405795699, 0.1274011611602473639, 0.022235277870649807, 0.001421619193227893466, 2.9112874951168792e-5, 0.02307344176494017303];
  const PQ = [1.28426009614491121, 0.468238212480865118, 0.0659881378689285515, 0.00378239633202758244, 7.29751555083966205e-5];
  const M_SQRT_32 = 5.656854249492380195206754896838, M_1_SQRT_2PI = 0.398942280401432677939946059934;
  // Returns [lower, upper] tail probabilities of the standard normal at x.
  function pnormBoth(x) {
    if (Number.isNaN(x)) return [NaN, NaN];
    const y = Math.abs(x);
    let cum, ccum, xnum, xden, temp, xsq, del;
    if (y <= 0.67448975) {
      if (y > 1.1102230246251565e-16) { xsq = x * x; xnum = PA[4] * xsq; xden = xsq; for (let i = 0; i < 3; i++) { xnum = (xnum + PA[i]) * xsq; xden = (xden + PB[i]) * xsq; } } else { xnum = xden = 0; }
      temp = x * (xnum + PA[3]) / (xden + PB[3]);
      return [0.5 + temp, 0.5 - temp];
    }
    if (y <= M_SQRT_32) {
      xnum = PC[8] * y; xden = y;
      for (let i = 0; i < 7; i++) { xnum = (xnum + PC[i]) * y; xden = (xden + PD[i]) * y; }
      temp = (xnum + PC[7]) / (xden + PD[7]);
      xsq = Math.trunc(y * 16) / 16; del = (y - xsq) * (y + xsq);
      cum = Math.exp(-xsq * xsq * 0.5) * Math.exp(-del * 0.5) * temp; ccum = 1 - cum;
    } else if (y < 38.4674) {
      xsq = 1 / (x * x); xnum = PP[5] * xsq; xden = xsq;
      for (let i = 0; i < 4; i++) { xnum = (xnum + PP[i]) * xsq; xden = (xden + PQ[i]) * xsq; }
      temp = xsq * (xnum + PP[4]) / (xden + PQ[4]); temp = (M_1_SQRT_2PI - temp) / y;
      xsq = Math.trunc(x * 16) / 16; del = (x - xsq) * (x + xsq);
      cum = Math.exp(-xsq * xsq * 0.5) * Math.exp(-del * 0.5) * temp; ccum = 1 - cum;
    } else { cum = 0; ccum = 1; }
    return x > 0 ? [ccum, cum] : [cum, ccum];
  }
  // ln of the lower and upper tail; beyond |z| = 38 (where the tail underflows) by the asymptotic series
  function logPnormBoth(z) {
    const b = pnormBoth(z), out = [Math.log(b[0]), Math.log(b[1])];
    const tail = (y) => { const s = 1 / (y * y); return -0.5 * y * y - Math.log(y) - 0.9189385332046727 + Math.log1p(-s + 3 * s * s - 15 * s * s * s + 105 * s * s * s * s); };
    if (z > 37) out[1] = tail(z); if (z < -37) out[0] = tail(-z);
    return out;
  }
  // ---------- pieces of the combination tests, in logarithms ----------
  function logSumExp(a) { let m = -Infinity; for (const v of a) if (v > m) m = v; if (m === -Infinity) return -Infinity; let s = 0; for (const v of a) s += Math.exp(v - m); return m + Math.log(s); }
  const LF = [0]; function lfact(n) { while (LF.length <= n) LF.push(LF[LF.length - 1] + Math.log(LF.length)); return LF[n]; }
  // ln P(Gamma(shape k, rate 1) > x) for whole k: exp(-x) sum_{j<k} x^j / j!
  function logGammaUpperInt(k, x) {
    if (!(x > 0)) return 0;
    if (x === Infinity) return -Infinity;
    const terms = [], lx = Math.log(x); for (let j = 0; j < k; j++) terms.push(j * lx - lfact(j));
    return Math.min(0, -x + logSumExp(terms));
  }
  function logDbinom(k, n, p) { return lfact(n) - lfact(k) - lfact(n - k) + k * Math.log(p) + (n - k) * Math.log1p(-p); }
  // ln of the combined p-value of the given ln p-values; t = truncation threshold (1 = Pearson/Fisher)
  function logCombine(logp, t) {
    const L = logp.length;
    if (L === 1) return logp[0];
    if (t >= 1) { let s = 0; for (const v of logp) s += v; return logGammaUpperInt(L, -s); }
    const lt = Math.log(t); let lw = 0, c = 0; for (const v of logp) if (v <= lt) { lw += v; c++; }
    if (c === 0) return 0;
    const terms = []; for (let k = 1; k <= L; k++) terms.push(logDbinom(k, L, t) + logGammaUpperInt(k, k * lt - lw));
    return Math.min(0, logSumExp(terms));
  }
  function check(rows) {
    if (!Array.isArray(rows) || rows.length < 2) fail('At least 2 studies are needed.');
    rows.forEach((r, i) => { if (!Number.isFinite(r.te) || !(r.se > 0) || !Number.isFinite(r.se)) fail('Study ' + (i + 1) + ': the estimate must be a number and the SE a positive number.'); });
  }
  function checkOpts(n, u, t) {
    if (!(Number.isInteger(u) && u >= 1 && u <= n)) fail('u must be a whole number from 1 to the number of studies (' + n + ').');
    if (!(t > 0 && t <= 1)) fail('The truncation threshold t must be above 0 and at most 1.');
  }
  const sideIndex = (side) => { if (side !== 'less' && side !== 'greater') fail('The direction must be "less" or "greater".'); return side === 'less' ? 0 : 1; };
  /* One-sided r-value for "at least u studies with an effect in this direction", no assumption on the study effects. */
  function rValue(rows, u, side, t) {
    check(rows); t = t === undefined ? 0.05 : t; checkOpts(rows.length, u, t);
    const s = sideIndex(side), n = rows.length, lp = rows.map((r, i) => ({ i, logp: logPnormBoth(r.te / r.se)[s] })), lt = Math.log(t);
    lp.sort((a, b) => a.logp - b.logp || a.i - b.i);
    const below = lp.filter((v) => v.logp <= lt).length;
    if (u > 1 && u > below) return { r: 1, logR: 0, used: lp.slice(u - 1).map((v) => v.i).sort((a, b) => a - b), u, side, t, belowThreshold: below, reason: 'fewer than u studies have p at or below t' };
    const sel = u === 1 ? lp : lp.slice(u - 1), logR = logCombine(sel.map((v) => v.logp), t);
    return { r: Math.exp(logR), logR, used: sel.map((v) => v.i).sort((a, b) => a - b), u, side, t, belowThreshold: below };
  }
  /* Emulated metarep statistic, without its REML refits: plain p-values/products, average ties, the 1e-39 floor. */
  function rValueR(rows, u, side, t) {
    check(rows); t = t === undefined ? 0.05 : t; checkOpts(rows.length, u, t);
    const s = sideIndex(side), n = rows.length, p = rows.map((r) => pnormBoth(r.te / r.se)[s]);
    const tp = (q) => {
      if (t < 1) {
        const L = q.length; let w = 1, any = false; for (const v of q) if (v <= t) { w *= v; any = true; }
        if (!any) return 1;
        let sum = 0; for (let k = 1; k <= L; k++) { const x = -Math.log(w / Math.pow(t, k)); sum += Math.exp(logDbinom(k, L, t)) * (x !== x ? NaN : Math.exp(logGammaUpperInt(k, x))); }
        return sum;
      }
      let x = 0; for (const v of q) x += Math.log(v < 1e-40 ? 1e-39 : v);
      return Math.exp(logGammaUpperInt(q.length, -x));
    };
    if (u === 1) return tp(p);
    if (u > p.filter((v) => v <= t).length) return 1;
    const rank = p.map((v) => { let less = 0, eq = 0; for (const o of p) { if (o < v) less++; else if (o === v) eq++; } return less + (eq + 1) / 2; });
    const wsf = p.filter((v, i) => rank[i] >= u);
    return wsf.length === 0 ? 1 : wsf.length === 1 ? wsf[0] : tp(wsf);
  }
  /* True when metarep stops with "No studies to combine in meta-analysis": ties leave no study with a rank of u or more. */
  function rStops(rows, u, side, t) {
    t = t === undefined ? 0.05 : t;
    const s = sideIndex(side), p = rows.map((r) => pnormBoth(r.te / r.se)[s]);
    if (u === 1 || u > p.filter((v) => v <= t).length) return false;
    const rank = p.map((v) => { let less = 0, eq = 0; for (const o of p) { if (o < v) less++; else if (o === v) eq++; } return less + (eq + 1) / 2; });
    return p.filter((v, i) => rank[i] >= u).length === 0;
  }
  function nSubsets(n, m) { let c = 1; for (let i = 1; i <= Math.min(m, n - m); i++) c = c * (n - Math.min(m, n - m) + i) / i; return Math.round(c); }
  const MAX_SUBSETS = 3e6;
  /* Common-effect variant: the largest one-sided p-value of the inverse-variance pooled estimate over all subsets of n - u + 1 studies. */
  function rValueCommon(rows, u, side) {
    check(rows); checkOpts(rows.length, u, 1);
    const s = sideIndex(side), n = rows.length, m = n - u + 1, count = nSubsets(n, m);
    if (count > MAX_SUBSETS) fail('The common-effect version needs ' + count.toLocaleString('en-GB') + ' subsets of ' + m + ' studies for u = ' + u + '; the page stops at ' + MAX_SUBSETS.toLocaleString('en-GB') + '.');
    const w = rows.map((r) => 1 / (r.se * r.se)), a = rows.map((r, i) => w[i] * r.te), sign = s === 0 ? 1 : -1;
    let best = -Infinity, bestSet = null; const pick = [];
    (function rec(start, left, sa, sw) {
      if (left === 0) { const z = sign * sa / Math.sqrt(sw); if (z > best) { best = z; bestSet = pick.slice(); } return; }
      for (let i = start; i <= n - left; i++) { pick.push(i); rec(i + 1, left - 1, sa + a[i], sw + w[i]); pick.pop(); }
    })(0, m, 0, 0);
    const logR = logPnormBoth(best)[0];                    // P(Z < best) for "less"; by symmetry the same expression for "greater"
    return { r: Math.exp(logR), logR, used: bestSet, u, side, subsets: count };
  }
  /* Everything metarep reports: r-value of the claim, u_max per direction, and r(u) for every u. */
  function analyse(rows, o) {
    check(rows);
    o = Object.assign({ u: 2, t: 0.05, alternative: 'two-sided', confidence: 0.95, common: false }, o || {});
    const n = rows.length; checkOpts(n, o.u, o.common ? 1 : o.t);
    if (!['two-sided', 'less', 'greater'].includes(o.alternative)) fail('The alternative must be two-sided, less or greater.');
    if (!(o.confidence > 0 && o.confidence < 1)) fail('The confidence level must be between 0 and 1.');
    const two = o.alternative === 'two-sided', alphaSide = (1 - o.confidence) / (two ? 2 : 1), notes = [];
    const one = (u, side) => (o.common ? rValueCommon(rows, u, side) : rValue(rows, u, side, o.t));
    const sides = two ? ['less', 'greater'] : [o.alternative], claim = {}, curve = {}, umax = {};
    for (const side of sides) {
      claim[side] = one(o.u, side);
      const arr = []; let um = 0, open = true, stopped = null;
      for (let u = 1; u <= n; u++) {
        let v; try { v = one(u, side); } catch (e) { if (!e.refusal) throw e; stopped = e.message; break; }
        arr.push(v);
        if (open && v.r <= alphaSide) um = u; else open = false;
      }
      if (stopped) notes.push('Direction "' + side + '": ' + stopped + ' The table and the bound stop before that u.');
      curve[side] = arr; umax[side] = { u: um, r: um > 0 ? arr[um - 1].r : arr[0].r, logR: um > 0 ? arr[um - 1].logR : arr[0].logR, used: um > 0 ? arr[um - 1].used : arr[0].used, complete: !stopped || !open };
    }
    let r, side, used;
    let logR;
    if (two) { side = claim.less.logR < claim.greater.logR ? 'less' : 'greater'; r = Math.min(1, 2 * claim[side].r); logR = Math.min(0, Math.LN2 + claim[side].logR); used = claim[side].used; }
    else { side = o.alternative; r = claim[side].r; logR = claim[side].logR; used = claim[side].used; }
    // Emulated statistic only: R execution and its subset refits are not performed here.
    let rR = null;
    if (!o.common) {
      notes.push('The metarep comparison is a JavaScript emulation of its statistic. R was not run; REML refit convergence is not checked. metarep may fail without returning an r-value.');
      const q = {}; for (const s2 of sides) q[s2] = rValueR(rows, o.u, s2, o.t);
      rR = two ? Math.min(1, 2 * Math.min(q.less, q.greater)) : q[o.alternative];
      const stops = sides.some((s2) => rStops(rows, o.u, s2, o.t));
      if (stops) { rR = null; notes.push('metarep stops with the error "No studies to combine in meta-analysis" for this claim: identical z-values leave no study with a rank of ' + o.u + ' or more, so it prints no r-value. The value shown here follows the definition.'); }
      const differs = rR !== null && !(rR === r || Math.abs(rR - r) <= 1e-9 * Math.max(r, 1e-300));
      if (differs) notes.push('For these data the emulated metarep statistic is ' + (rR !== rR ? 'NaN' : fmtP(rR)) + ' for this claim. ' + (hasTies(rows) ? 'Some studies have identical z-values, and metarep then combines a different number of p-values than the n − u + 1 the definition asks for.' : 'Some p-values are so small that their product underflows (or is replaced by 1e-39) in R.') + ' The value shown here follows the definition.');
    }
    if (!o.common && o.t < 1) { const few = sides.filter((s2) => claim[s2].reason); if (few.length === sides.length) notes.push('Fewer than ' + o.u + ' studies have a one-sided p-value at or below t = ' + o.t + ' in ' + (two ? 'either direction' : 'this direction') + ', so the r-value is 1 by the rule of the truncated test.'); }
    return { n, options: o, alphaPerSide: alphaSide, r, logR, side, used, claim, curve, umax, rR, notes,
      method: o.common ? 'Common-effect' : o.t < 1 ? 'Truncated Pearson (t = ' + o.t + ')' : 'Pearson (Fisher), no truncation' };
  }
  function hasTies(rows) { const z = rows.map((r) => r.te / r.se).sort((a, b) => a - b); for (let i = 1; i < z.length; i++) if (z[i] === z[i - 1]) return true; return false; }
  function fmtP(p, logP) {
    if (p !== p) return 'NA';
    if (p === 0) {                          // below the smallest double: the logarithm is still known, show it as mantissa and power of ten
      if (typeof logP === 'number' && isFinite(logP)) { const l10 = logP / Math.LN10; let e = Math.floor(l10), m = Math.pow(10, l10 - e); if (m >= 9.995) { m = 1; e += 1; } return m.toFixed(2) + 'e' + e; }
      return '0';
    }
    return p < 1e-4 ? p.toExponential(2) : p.toFixed(4);
  }
  const r17 = (x) => String(Number(x.toPrecision(17)));
  function rCode(rows, o) {
    o = Object.assign({ u: 2, t: 0.05, alternative: 'two-sided', confidence: 0.95, common: false }, o || {});
    return ['library(meta); library(metarep)', 'TE <- c(' + rows.map((r) => r17(r.te)).join(', ') + ')', 'seTE <- c(' + rows.map((r) => r17(r.se)).join(', ') + ')',
      'm <- metagen(TE, seTE)', 'res <- metarep(m, u = ' + o.u + (o.common ? ', common.effect = TRUE' : ', t = ' + o.t) + ", alternative = '" + o.alternative + "', report.u.max = TRUE, confidence = " + o.confidence + ')',
      'res$r.value; res$u_L; res$u_R; res$worst.case.studies', '# metarep 1.2.1 prints another r-value, or stops, when two studies have identical z-values or a one-sided p-value is below 1e-40;', '# REML refits can also fail without returning an r-value; the JavaScript emulation does not check their convergence.', '# it labels the truncated test "Pearson" and the untruncated one "Truncated-Pearson"; with common.effect = TRUE the bound is always stored in u_R'].join('\n');
  }
  function csv(res, rows) {
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"', L = ['row,direction,u,r_value,studies_combined,log_r_value'];
    const probability = (v) => v.r === 0 ? fmtP(v.r, v.logR) : v.r;
    L.push(['claim', res.side, res.options.u, probability(res), q(res.used.map((i) => rows[i].label || 'Study ' + (i + 1)).join('; ')), res.logR].join(','));
    for (const side of Object.keys(res.umax)) { const v = res.umax[side]; L.push(['lower_bound_' + (side === 'less' ? 'decreased' : 'increased'), side, v.u, probability(v), '', v.logR].join(',')); }
    for (const side of Object.keys(res.curve)) res.curve[side].forEach((v) => L.push(['curve', side, v.u, probability(v), q(v.used.map((i) => rows[i].label || 'Study ' + (i + 1)).join('; ')), v.logR].join(',')));
    L.push(['method', q(res.method), '', '', '', ''].join(',')); L.push(['confidence', res.options.confidence, '', '', '', ''].join(',')); L.push(['alternative', res.options.alternative, '', '', '', ''].join(','));
    if (res.rR !== null) L.push(['emulated_metarep_r_value', res.side, res.options.u, res.rR !== res.rR ? 'NaN' : res.rR, '', ''].join(','));
    res.notes.forEach((nt) => L.push(['note', q(nt), '', '', '', ''].join(',')));
    return L.join('\n') + '\n';
  }
  const api = { rValue, rValueR, rStops, rValueCommon, analyse, rCode, csv, MAX_SUBSETS, _logCombine: logCombine, _pnormBoth: pnormBoth, _logPnormBoth: logPnormBoth, _logGammaUpperInt: logGammaUpperInt, _nSubsets: nSubsets, _fmtP: fmtP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlmReplicability = api;
  if (typeof document === 'undefined' || !document.getElementById) return;

  // ---------- panel ----------
  const el = (id) => document.getElementById(id);
  function attach() {
    const host = el('repl-panel'); if (!host || host.dataset.ready) return; host.dataset.ready = '1';
    const mk = (tag, attrs, text) => { const e = document.createElement(tag); Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k])); if (text !== undefined) e.textContent = text; return e; };
    host.append(mk('h2', { id: 'repl-h', style: 'margin-top:0.6rem' }, 'Replicability: is the pooled effect carried by more than one study?'));
    host.append(mk('p', { class: 'hint', id: 'repl-note' }, 'Optional. Tests the claim that at least u studies have an effect in the same direction, by combining the one-sided p-values of all but the u − 1 most favourable studies (Jaljuli and colleagues 2023; R: metarep). The r-value is the p-value of that claim; the lower bounds say how many studies with a decreased and with an increased effect the data support. Uses the studies in the input box.'));
    const row = mk('div', { style: 'display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center' });
    const field = (id, label, node) => { const l = mk('label', { for: id }, label); node.id = id; node.setAttribute('aria-describedby', 'repl-note'); row.append(l, node); return node; };
    const u = field('repl-u', 'Claim: at least u studies, u =', mk('input', { type: 'text', inputmode: 'numeric', value: '2', style: 'width:4rem' }));
    const model = field('repl-model', 'Assumption', mk('select', { style: 'max-width:100%;min-width:0' }));
    [['t0.05', 'None on the study effects; truncated Pearson, t = 0.05 (metarep default)'], ['t1', 'None on the study effects; Pearson (Fisher), no truncation'], ['custom', 'None on the study effects; truncated Pearson, t entered'], ['common', 'Common effect (all subsets)']].forEach((o) => model.append(mk('option', { value: o[0] }, o[1])));
    const t = field('repl-t', 'Threshold t', mk('input', { type: 'text', inputmode: 'decimal', value: '0.05', style: 'width:5rem' })); t.disabled = true;
    const alt = field('repl-alt', 'Direction', mk('select', { style: 'max-width:100%;min-width:0' }));
    [['two-sided', 'Either (two-sided)'], ['less', 'Decreased (estimates below 0)'], ['greater', 'Increased (estimates above 0)']].forEach((o) => alt.append(mk('option', { value: o[0] }, o[1])));
    const conf = field('repl-conf', 'Confidence of the bounds', mk('select'));
    [['0.95', '95%'], ['0.9', '90%'], ['0.99', '99%']].forEach((o) => conf.append(mk('option', { value: o[0] }, o[1])));
    const run = mk('button', { type: 'button', id: 'repl-run' }, 'Calculate replicability'), dl = mk('button', { type: 'button', id: 'repl-csv', disabled: '' }, 'Download replicability CSV');
    row.append(run, dl); host.append(row);
    const status = mk('p', { id: 'repl-status', role: 'status', 'aria-live': 'polite' }, 'Not calculated.'), out = mk('div', { id: 'repl-out' });
    host.append(status, out);
    let last = null, key = null;
    const inputs = [u, model, t, alt, conf], currentKey = () => el('src').value + '\u0000' + inputs.map((i) => i.value).join('\u0000');
    function clear(msg) { last = null; key = null; out.replaceChildren(); dl.disabled = true; status.textContent = msg || 'Not calculated for the current input.'; }
    function calculate() {
      let rows, o, res;
      try {
        const p = g.__almInfluenceParse(el('src').value);
        if (p.errors.length) fail(p.errors.length + ' input line(s) could not be read; fix the input first.');
        rows = p.rows;
        const ut = u.value.trim(); if (!/^\d+$/.test(ut)) fail('u must be a whole number.');
        let tv = model.value === 't1' ? 1 : 0.05;
        if (model.value === 'custom') { const tt = t.value.trim(); if (/,/.test(tt)) fail('Write the threshold with a decimal point.'); if (!/^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(tt)) fail('The threshold t is not a number.'); tv = Number(tt); }
        o = { u: Number(ut), t: tv, alternative: alt.value, confidence: Number(conf.value), common: model.value === 'common' };
        res = analyse(rows, o);
      } catch (e) { clear(e.refusal ? 'Not calculated: ' + e.message : 'Not calculated: unexpected error (' + e.message + ').'); return; }
      last = { res, rows }; key = currentKey();
      const name = (i) => rows[i].label || 'Study ' + (i + 1), n = res.n, pct = Math.round(o.confidence * 100);
      const head = mk('p', { id: 'repl-result' });
      head.setAttribute('data-r', String(res.r)); head.setAttribute('data-side', res.side);
      head.textContent = 'r-value for "at least ' + o.u + ' of ' + n + ' studies with ' + (o.alternative === 'two-sided' ? 'an effect in the same direction' : o.alternative === 'less' ? 'a decreased effect' : 'an increased effect') + '": ' + fmtP(res.r, res.logR) +
        (o.alternative === 'two-sided' ? ' (stronger signal: ' + (res.side === 'less' ? 'decreased' : 'increased') + ')' : '') + '. Method: ' + res.method + '. Studies combined (the least favourable ' + res.used.length + '): ' + res.used.map(name).join(', ') + '.';
      const bounds = mk('p', { id: 'repl-bounds' });
      const bt = []; for (const side of Object.keys(res.umax)) { bounds.setAttribute('data-u-' + side, String(res.umax[side].u)); bt.push('at least ' + res.umax[side].u + ' of ' + n + ' studies with ' + (side === 'less' ? 'a decreased' : 'an increased') + ' effect'); }
      bounds.textContent = 'With ' + pct + '% confidence: ' + bt.join(', and ') + '.';
      const table = mk('table', { id: 'repl-table', class: 'diag', 'aria-labelledby': 'repl-h' }), thead = mk('thead'), hr = mk('tr'), tb = mk('tbody', { id: 'repl-body' });
      ['u', ...Object.keys(res.curve).map((s2) => 'r-value, ' + (s2 === 'less' ? 'decreased' : 'increased') + ' effect (one-sided)')].forEach((h) => hr.append(mk('th', { scope: 'col' }, h)));
      thead.append(hr); table.append(thead);
      const len = Math.max(...Object.keys(res.curve).map((s2) => res.curve[s2].length));
      for (let i = 0; i < len; i++) { const tr = mk('tr'); tr.append(mk('th', { scope: 'row' }, String(i + 1)));
        for (const s2 of Object.keys(res.curve)) { const v = res.curve[s2][i], td = mk('td', { 'data-key': s2 + '.' + (i + 1) }, v ? fmtP(v.r, v.logR) + (v.r <= res.alphaPerSide ? ' *' : '') : ''); if (v) td.setAttribute('data-value', String(v.r)); tr.append(td); }
        tb.append(tr); }
      table.append(tb);
      const wrap = mk('div', { class: 'table-wrap' }); wrap.append(table);
      const foot = mk('p', { class: 'hint' }, '* at or below ' + Number(res.alphaPerSide.toPrecision(6)) + (o.alternative === 'two-sided' ? ' (half of ' + Number((1 - o.confidence).toPrecision(6)) + ', one half per direction)' : '') + '. The bound is the last u before the first value above it.');
      const notes = mk('p', { id: 'repl-notes', class: 'hint' }, res.notes.join(' ')); notes.hidden = !res.notes.length;
      const det = mk('details'), pre = mk('pre', { id: 'repl-r', style: 'white-space:pre-wrap' }, rCode(rows, o)); det.append(mk('summary', {}, 'Equivalent R code (metarep)'), pre);
      out.replaceChildren(head, bounds, wrap, foot, notes, det); dl.disabled = false;
      status.textContent = 'Calculated for ' + n + ' studies.';
    }
    run.addEventListener('click', calculate);
    dl.addEventListener('click', () => {
      if (!last || key !== currentKey()) { clear(); return; }
      const blob = new Blob([csv(last.res, last.rows)], { type: 'text/csv' }), url = URL.createObjectURL(blob), a = mk('a', { href: url, download: 'replicability.csv' });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 0);
    });
    model.addEventListener('change', () => { t.disabled = model.value !== 'custom'; });
    inputs.forEach((i) => ['input', 'change'].forEach((ev) => i.addEventListener(ev, () => { if (key !== null) clear(); else if (status.textContent.indexOf('Not calculated:') === 0) clear('Not calculated.'); })));
    el('src').addEventListener('input', () => { if (key !== null) clear(); });
    api.panel = { calculate, last: () => last };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach();
})(typeof window !== 'undefined' ? window : globalThis);
