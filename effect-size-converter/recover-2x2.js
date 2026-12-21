/* effect-size-converter/recover-2x2.js -- recover the cell counts of a 2x2 table from what a paper reports.
 *
 * Two routes, both from R, in one panel (#alm-recover2x2) that is separate from the converter above:
 *
 *  1. Known margins (metafor::conv.2x2). Given the total n, the row total n1 = a + b, the column total n2 = a + c and
 *     one statistic of the table (odds ratio; phi coefficient; signed chi-square statistic with or without Yates's
 *     correction; or its p-value with the direction), the count a follows and with it b, c and d (Bonett 2007 for the
 *     odds ratio). Formulas as metafor 4.8-0; the odds-ratio formula is evaluated in the equivalent form
 *     p11 = 2 p1 p2 OR / (x + y), which has no 0/0 at OR = 1 (R returns NaN there) and no cancellation near it.
 *
 *  2. Estimate with its 95% interval and the two group sizes (estimraw::estim_raw, Di Pietrantonj 2006). Given a
 *     risk ratio, odds ratio or risk difference, its 95% CI, the group sizes m1 and m2, the number of decimals
 *     reported and optionally the total number of events e1, the counts are solved for every combination of
 *     unrounded values that would print as the reported ones (a 10 x 10 x 10 grid), as estim_raw 1.0.0 does:
 *     without e1 the point solution with the minimum and maximum of each cell over the grid, with e1 every distinct
 *     table of the grid whose events add up to e1.
 *
 * Beyond R (each said on screen):
 *   - every recovered table is put back through the formula: the statistic, or the estimate and interval, are
 *     recomputed from the whole-number table and compared with what was entered at the reported number of decimals;
 *   - "all tables that fit": every whole-number table with the given margins (route 1) or group sizes (route 2)
 *     whose recomputed values print as the reported ones is listed by direct enumeration, which shows whether the
 *     reconstruction is unique. estim_raw's grid can miss such tables and can list tables that do not fit.
 *
 * Pure numerics are exported for Node (module.exports) and the browser (window.AlmRecover2x2).
 */
(function (global) {
  'use strict';
  const Tail = global.AlmTail || (typeof require === 'function' ? require('../shared/upper-tail.js') : null);
  const refuse = (msg) => { const e = new Error(msg); e.refusal = true; return e; };
  const Z = 1.959963984540054;

  // R's round(x, 0): halves go to the even neighbour
  function rround(x) {
    if (!Number.isFinite(x)) return x;
    const f = Math.floor(x), d = x - f;
    if (d < 0.5) return f;
    if (d > 0.5) return f + 1;
    return f % 2 === 0 ? f : f + 1;
  }
  const decimalsOf = (text) => { const m = /^[+-]?\d*\.?(\d*)(?:[eE]([+-]?\d+))?$/.exec(String(text).trim()); if (!m) return 0; return Math.max(0, m[1].length - (m[2] ? Number(m[2]) : 0)); };
  // does value print as `reported` with `dec` decimals?
  const printsAs = (value, reported, dec) => Number.isFinite(value) && Math.abs(value - reported) <= 0.5 * Math.pow(10, -dec) * (1 + 1e-9) + 1e-12 * Math.abs(reported);

  // ---------------------------------------------------------------- statistics of a whole-number table
  function tableStats(a, b, c, d) {
    const n = a + b + c + d, n1 = a + b, n2 = a + c, den = Math.sqrt(n1 * (n - n1) * n2 * (n - n2));
    const or = b * c === 0 ? (a * d === 0 ? NaN : Infinity) : a * d / (b * c);
    const phi = den > 0 ? (a * d - b * c) / den : NaN;
    const chisq = den > 0 ? n * (a * d - b * c) * (a * d - b * c) / (den * den) : NaN;
    // chisq.test(correct = TRUE): |ad - bc| reduced by min(n/2, |ad - bc|)
    const diff = Math.abs(a * d - b * c), yd = Math.max(0, diff - n / 2);
    const yates = den > 0 ? n * yd * yd / (den * den) : NaN;
    const p = Tail && Number.isFinite(chisq) ? Tail.pchisqUpper(chisq, 1) : NaN, pYates = Tail && Number.isFinite(yates) ? Tail.pchisqUpper(yates, 1) : NaN;
    return { or, phi, chisq, yates, p, pYates, sign: Math.sign(a * d - b * c) };
  }
  // chi-square(1) quantile from an upper-tail p (bisection on the log scale, then Newton)
  function qchisq1Upper(p) {
    if (!(p > 0 && p <= 1)) return NaN;
    if (p === 1) return 0;
    let lo = 0, hi = 1;
    while (Tail.pchisqUpper(hi, 1) > p) { lo = hi; hi *= 2; if (hi > 1e6) return NaN; }
    for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (Tail.pchisqUpper(m, 1) > p) lo = m; else hi = m; if (hi - lo <= 1e-15 * hi) break; }
    return (lo + hi) / 2;
  }

  /* Route 1: metafor::conv.2x2 for one table. o = { n, n1, n2, stat: 'or' | 'phi' | 'chisq' | 'p', value, correct,
   * direction (+1 | -1, for 'p'; for 'chisq' the sign of the value), dec }. */
  function conv2x2(o) {
    const n = rround(Number(o.n)), n1 = rround(Number(o.n1)), n2 = rround(Number(o.n2));
    if (![n, n1, n2].every(Number.isFinite)) throw refuse('the total and both marginal counts are needed.');
    if (n < 1 || n1 < 0 || n2 < 0) throw refuse('the counts cannot be negative, and the total must be at least 1.');
    if (n1 > n || n2 > n) throw refuse('a marginal count is larger than the total.');
    const v = Number(o.value);
    if (!Number.isFinite(v)) throw refuse('enter the reported statistic as a number.');
    const p1 = n1 / n, p2 = n2 / n, out = { n, n1, n2, stat: o.stat, value: v, notes: [] };
    const den = Math.sqrt(n1 * (n - n1) * n2 * (n - n2));
    let p11;
    if (o.stat === 'or') {
      if (v < 0) throw refuse('an odds ratio cannot be negative.');
      const x = v * (p1 + p2) + (1 - p1) - p2, y = Math.sqrt(x * x - 4 * p1 * p2 * v * (v - 1));
      // at OR = 0 the cell a * d is 0: a is as small as the margins allow (conv.2x2 gives max(0, n1 + n2 - n) there, not 0)
      p11 = v === 0 ? Math.max(0, p1 + p2 - 1) : (x + y > 0 ? 2 * p1 * p2 * v / (x + y) : 0);
      if ((n1 === 0 || n1 === n || n2 === 0 || n2 === n) && v !== 1) out.notes.push('A margin is empty or equals the total, so the table has a whole empty row or column and the odds ratio is undefined there (0/0): no table has an odds ratio of ' + v + '. The cells shown are what conv.2x2() returns.');
      if (v === 1) out.notes.push('At an odds ratio of exactly 1, conv.2x2() returns NaN (0/0 in its formula); the limit is the table of independence, shown here.');
    } else {
      let ri;
      if (o.stat === 'phi') { if (Math.abs(v) > 1) throw refuse('a phi coefficient lies between -1 and 1.'); ri = v; }
      else {
        let x2, sign;
        if (o.stat === 'chisq') { x2 = Math.abs(v); sign = Math.sign(v); }
        else if (o.stat === 'p') {
          if (!(v > 0 && v <= 1)) throw refuse('a p-value lies above 0 and at most 1.');
          x2 = qchisq1Upper(v); sign = o.direction < 0 ? -1 : 1; out.chisqFromP = x2;
        } else throw refuse('unknown statistic.');
        if (!(den > 0)) throw refuse('a margin is 0 or equal to the total: the table has no association to recover.');
        ri = o.correct === false ? sign * Math.sqrt(x2 / n) : sign * (Math.sqrt(x2 / n) + n / (2 * den));
        out.correct = o.correct !== false;
        if (sign === 0) ri = 0;
      }
      out.phiUsed = ri;
      p11 = p1 * p2 + ri * Math.sqrt(p1 * (1 - p1) * p2 * (1 - p2));
    }
    out.aExact = n * p11;
    const a = rround(n * p11), b = n1 - a, c = n2 - a, d = n - a - b - c;
    out.negative = a < 0 || b < 0 || c < 0 || d < 0;
    if (out.negative) { out.a = out.b = out.c = out.d = null; out.attempt = { a, b, c, d }; out.notes.push('The statistic is not compatible with these margins: a cell would be negative (' + [a, b, c, d].join(', ') + '). conv.2x2() returns NA with a warning.'); return out; }
    Object.assign(out, { a, b, c, d });
    out.check = tableStats(a, b, c, d);
    return out;
  }
  // every whole-number table with these margins whose statistic prints as the reported one
  function fitting2x2(o) {
    const n = rround(Number(o.n)), n1 = rround(Number(o.n1)), n2 = rround(Number(o.n2)), v = Number(o.value), dec = o.dec, rows = [];
    for (let a = Math.max(0, n1 + n2 - n); a <= Math.min(n1, n2); a++) {
      const b = n1 - a, c = n2 - a, d = n - a - b - c, s = tableStats(a, b, c, d);
      let got, target = v;
      if (o.stat === 'or') got = s.or;
      else if (o.stat === 'phi') got = s.phi;
      else {
        // chi-square (signed, as conv.2x2's x2i) or its p-value: the direction must agree unless the table shows none
        const want = o.stat === 'chisq' ? Math.sign(v) : (o.direction < 0 ? -1 : 1);
        if (s.sign !== 0 && want !== 0 && s.sign !== want) continue;
        if (o.stat === 'chisq') { got = o.correct === false ? s.chisq : s.yates; target = Math.abs(v); }
        else got = o.correct === false ? s.p : s.pYates;
      }
      if (printsAs(got, target, dec)) rows.push({ a, b, c, d, value: got });
    }
    return rows;
  }

  // ---------------------------------------------------------------- route 2: estimraw::estim_raw
  const MEASURES = { rr: 'Risk ratio', or: 'Odds ratio', rd: 'Risk difference' };
  function seq10(v, dec) {                                       // seq(v - 5 * 10^(-dec-1), v + 4 * 10^(-dec-1), by = 10^(-dec-1))
    const by = Math.pow(10, -dec - 1), from = v - 5 * by, to = v + 4 * by, del = to - from;
    if (Math.abs(del) / Math.max(Math.abs(to), Math.abs(from)) < 100 * 2.220446049250313e-16) return [from];
    const m = Math.trunc(del / by + 1e-10), out = [];
    for (let i = 0; i <= m; i++) out.push(Math.min(from + i * by, to));
    return out;
  }
  function solveRaw(measure, es, lb, ub, m1, m2) {
    const r = rround;
    if (measure === 'rr') {
      const se2 = Math.pow((Math.log(ub) - Math.log(lb)) / 3.92, 2);
      const a = r((m2 + es * m1) / (m2 * (se2 + (m2 + m1) / (m1 * m2)))), b = r(m1 - a), c = r(a * m2 / (es * m1)), d = r(m2 - c);
      return [{ a, b, c, d }];
    }
    let al, be, ga, cOf;
    if (measure === 'or') {
      const se2 = Math.pow((Math.log(ub) - Math.log(lb)) / 3.92, 2);
      al = (1 - es) * (1 - es) + es * m2 * se2; be = es * m1 * (2 * (1 - es) - m2 * se2); ga = es * m1 * (es * m1 + m2);
      cOf = (a) => r(a * m2 / (es * m1 + a * (1 - es)));
    } else {
      const se2 = Math.pow((ub - lb) / 3.92, 2);
      al = m1 + m2; be = -m1 * (m1 * (1 + 2 * es) + m2); ga = m1 * m1 * m1 * (es * (1 + es) + se2 * m2);
      cOf = (a) => r(a * (m2 / m1) - es * m2);
    }
    const root = Math.sqrt(be * be - 4 * al * ga);
    return [-1, 1].map((s) => { const a = r((-be + s * root) / (2 * al)), b = r(m1 - a), c = cOf(a), d = r(m2 - c); return { a, b, c, d }; });
  }
  // estimate and 95% interval of a whole-number table (the formulas the method inverts; no continuity correction)
  function effectOf(measure, a, b, c, d) {
    const m1 = a + b, m2 = c + d;
    if (measure === 'rd') { const p1 = a / m1, p2 = c / m2, e = p1 - p2, se = Math.sqrt(p1 * (1 - p1) / m1 + p2 * (1 - p2) / m2); return { es: e, lb: e - Z * se, ub: e + Z * se }; }
    if (measure === 'rr') { const e = (a / m1) / (c / m2), se = Math.sqrt(1 / a - 1 / m1 + 1 / c - 1 / m2); return { es: e, lb: e * Math.exp(-Z * se), ub: e * Math.exp(Z * se) }; }
    const e = (a * d) / (b * c), se = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d);
    return { es: e, lb: e * Math.exp(-Z * se), ub: e * Math.exp(Z * se) };
  }
  function fits(measure, t, o) {
    if (![t.a, t.b, t.c, t.d].every((x) => Number.isFinite(x) && x >= 0)) return false;
    const e = effectOf(measure, t.a, t.b, t.c, t.d);
    return printsAs(e.es, o.es, o.dec) && printsAs(e.lb, o.lb, o.dec) && printsAs(e.ub, o.ub, o.dec);
  }
  function checkRaw(o) {
    const num = (x, name) => { const v = Number(x); if (!Number.isFinite(v)) throw refuse('enter ' + name + ' as a number.'); return v; };
    if (!MEASURES[o.measure]) throw refuse('choose risk ratio, odds ratio or risk difference.');
    const q = { measure: o.measure, es: num(o.es, 'the estimate'), lb: num(o.lb, 'the lower limit'), ub: num(o.ub, 'the upper limit'), m1: num(o.m1, 'the size of group 1'), m2: num(o.m2, 'the size of group 2'),
      dec: o.dec === undefined || o.dec === null || o.dec === '' ? 1 : num(o.dec, 'the number of decimals'), e1: o.e1 === undefined || o.e1 === null || o.e1 === '' ? null : num(o.e1, 'the number of events') };
    if (!(Number.isInteger(q.m1) && Number.isInteger(q.m2) && q.m1 >= 1 && q.m2 >= 1)) throw refuse('the group sizes must be whole numbers of at least 1.');
    if (!(Number.isInteger(q.dec) && q.dec >= 0 && q.dec <= 8)) throw refuse('the number of decimals must be a whole number from 0 to 8.');
    if (q.e1 !== null && !(Number.isInteger(q.e1) && q.e1 >= 0 && q.e1 <= q.m1 + q.m2)) throw refuse('the number of events must be a whole number between 0 and the total sample size.');
    if (!(q.lb < q.ub)) throw refuse('the lower limit must be below the upper limit.');
    if (!(q.lb <= q.es && q.es <= q.ub)) throw refuse('the estimate must lie within its interval.');
    if (q.measure !== 'rd' && !(q.lb > 0)) throw refuse('a ratio and its limits must be above 0.');
    if (q.measure === 'rd' && !(q.lb >= -1 && q.ub <= 1)) throw refuse('a risk difference and its limits lie between -1 and 1 (enter proportions, not percentages).');
    return q;
  }
  /* estim_raw(es, lb, ub, m1, m2, e1, dec, measure). Returns
   *   without e1: { kind: 'range', solutions: [{ point, min, max }] }  (one solution for rr, two for or and rd)
   *   with e1:    { kind: 'tables', tables: [{ a, b, c, d, solution }] } (possibly empty: R prints a message)
   * min / max are NaN when a grid point has no real solution, as in R (minValid / maxValid skip those points). */
  function estimRaw(o) {
    const q = checkRaw(o), es = seq10(q.es, q.dec), lb = seq10(q.lb, q.dec), ub = seq10(q.ub, q.dec), nsol = q.measure === 'rr' ? 1 : 2;
    const grid = [];                                               // expand.grid order: the first factor varies fastest
    for (const u of ub) for (const l of lb) for (const e of es) grid.push(solveRaw(q.measure, e, l, u, q.m1, q.m2));
    const out = Object.assign({}, q, { gridSize: grid.length });
    const key = (t) => [t.a, t.b, t.c, t.d].join(',');
    if (q.e1 === null) {
      const point = solveRaw(q.measure, q.es, q.lb, q.ub, q.m1, q.m2);
      out.kind = 'range';
      out.solutions = [];
      for (let s = 0; s < nsol; s++) {
        const min = {}, max = {}, minValid = {}, maxValid = {};
        for (const cell of ['a', 'b', 'c', 'd']) {
          const vals = grid.map((g) => g[s][cell]), ok = vals.filter((x) => !Number.isNaN(x));
          const anyNaN = ok.length < vals.length;
          min[cell] = anyNaN ? NaN : Math.min.apply(null, vals); max[cell] = anyNaN ? NaN : Math.max.apply(null, vals);
          minValid[cell] = ok.length ? Math.min.apply(null, ok) : NaN; maxValid[cell] = ok.length ? Math.max.apply(null, ok) : NaN;
        }
        out.solutions.push({ point: point[s], min, max, minValid, maxValid, pointFits: fits(q.measure, point[s], q),
          noRealSolution: grid.filter((g) => Number.isNaN(g[s].a)).length });
      }
    } else {
      out.kind = 'tables';
      out.tables = [];
      for (let s = 0; s < nsol; s++) {
        const seen = new Set();
        for (const g of grid) {
          const t = g[s], k = key(t);
          if (seen.has(k)) continue;
          seen.add(k);
          if (t.a + t.c === q.e1) out.tables.push({ a: t.a, b: t.b, c: t.c, d: t.d, solution: s + 1, fits: fits(q.measure, t, q) });
        }
      }
    }
    return out;
  }
  // every whole-number table with these group sizes (and events) whose estimate and interval print as reported
  function fittingRaw(o, cap) {
    const q = checkRaw(o), rows = [];
    const work = q.e1 === null ? (q.m1 + 1) * (q.m2 + 1) : q.m1 + 1;
    if (work > (cap || 4e6)) return { skipped: true, work, rows };
    for (let a = 0; a <= q.m1; a++) {
      const cs = q.e1 === null ? null : q.e1 - a;
      if (cs !== null && (cs < 0 || cs > q.m2)) continue;
      for (let c = cs === null ? 0 : cs; c <= (cs === null ? q.m2 : cs); c++) {
        const t = { a, b: q.m1 - a, c, d: q.m2 - c };
        if (fits(q.measure, t, q)) rows.push(Object.assign(t, effectOf(q.measure, t.a, t.b, t.c, t.d)));
      }
    }
    return { skipped: false, work, rows };
  }

  const r17 = (x) => String(Number(Number(x).toPrecision(17)));
  function rScript1(o, res) {
    const arg = o.stat === 'or' ? 'ori = ' + r17(o.value) : o.stat === 'phi' ? 'ri = ' + r17(o.value)
      : o.stat === 'chisq' ? 'x2i = ' + r17(o.value) : 'x2i = ' + (o.direction < 0 ? '-' : '') + 'qchisq(' + r17(o.value) + ', df = 1, lower.tail = FALSE)';
    return '# Cell counts from known margins, as on the page\nlibrary(metafor)\nconv.2x2(' + arg + ', ni = ' + res.n + ', n1i = ' + res.n1 + ', n2i = ' + res.n2
      + (o.stat === 'chisq' || o.stat === 'p' ? ', correct = ' + (o.correct === false ? 'FALSE' : 'TRUE') : '') + ')\n';
  }
  function rScript2(q) {
    return '# Cell counts from an estimate, its 95% CI and the group sizes, as on the page\nlibrary(estimraw)\nestim_raw(es = ' + r17(q.es) + ', lb = ' + r17(q.lb) + ', ub = ' + r17(q.ub) + ', m1 = ' + q.m1 + ', m2 = ' + q.m2
      + (q.e1 === null ? '' : ', e1 = ' + q.e1) + ', dec = ' + q.dec + ', measure = "' + q.measure + '")\n';
  }

  const api = { conv2x2, fitting2x2, estimRaw, fittingRaw, effectOf, tableStats, rScript1, rScript2, MEASURES, _rround: rround, _seq10: seq10, _decimalsOf: decimalsOf, _printsAs: printsAs, _qchisq1Upper: qchisq1Upper };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmRecover2x2 = api;
  if (typeof document === 'undefined') return;

  // ---------------------------------------------------------------- panel
  function mount() {
    const root = document.getElementById('alm-recover2x2');
    if (!root || root.dataset.ready) return;
    root.dataset.ready = '1';
    root.insertAdjacentHTML('beforeend', '<h2 id="r22-title">Recover the 2×2 table from a reported result</h2>'
      + '<p class="hint" id="r22-hint">Optional, separate from the converter above. When a paper gives a result but not the four counts, they can often be worked back. Two routes from R: known margins with one statistic (metafor <code>conv.2x2</code>), or an estimate with its 95% interval and the group sizes (<code>estimraw</code>, Di Pietrantonj 2006). Reported values are rounded, so the page also lists every whole-number table that fits what was reported (a table whose phi is exactly 0.05 is listed for both 0.0 and 0.1: a value exactly halfway counts as printing as either neighbour, because software rounds such ties differently).</p>'
      + '<fieldset id="r22-f1"><legend>1. Known margins and one statistic</legend><div class="grid-2">'
      + '<label for="r22-n"><span class="lbl">Total sample size</span><input id="r22-n" type="text" inputmode="numeric" autocomplete="off" value="240"></label>'
      + '<label for="r22-n1"><span class="lbl">Row total: group 1 (a + b)</span><input id="r22-n1" type="text" inputmode="numeric" autocomplete="off" value="122"></label>'
      + '<label for="r22-n2"><span class="lbl">Column total: with the outcome (a + c)</span><input id="r22-n2" type="text" inputmode="numeric" autocomplete="off" value="56"></label>'
      + '<label for="r22-stat"><span class="lbl">Reported statistic</span><select id="r22-stat"><option value="or">Odds ratio</option><option value="phi">Phi coefficient</option><option value="chisq">Chi-square statistic</option><option value="p">p-value of the chi-square test</option></select></label>'
      + '<label for="r22-value"><span class="lbl">Its value, as printed</span><input id="r22-value" type="text" inputmode="decimal" autocomplete="off" value="2.05"></label>'
      + '<label for="r22-direction"><span class="lbl">Direction (chi-square and p only)</span><select id="r22-direction"><option value="1">Outcome more common in group 1</option><option value="-1">Outcome less common in group 1</option></select></label>'
      + '<label for="r22-correct" style="align-self:end"><input id="r22-correct" type="checkbox" checked> Chi-square used Yates\'s continuity correction</label></div>'
      + '<p style="margin:0.6rem 0"><button type="button" id="r22-run1" class="primary">Recover counts from margins</button></p>'
      + '<p id="r22-status1" role="status" aria-live="polite">Not calculated.</p><div id="r22-out1"></div></fieldset>'
      + '<fieldset id="r22-f2" style="margin-top:0.8rem"><legend>2. Estimate, 95% interval and group sizes</legend><div class="grid-2">'
      + '<label for="r22-measure"><span class="lbl">Measure</span><select id="r22-measure"><option value="rr">Risk ratio</option><option value="or">Odds ratio</option><option value="rd">Risk difference (as a proportion)</option></select></label>'
      + '<label for="r22-es"><span class="lbl">Estimate, as printed</span><input id="r22-es" type="text" inputmode="decimal" autocomplete="off" value="0.6"></label>'
      + '<label for="r22-lb"><span class="lbl">Lower 95% limit</span><input id="r22-lb" type="text" inputmode="decimal" autocomplete="off" value="0.4"></label>'
      + '<label for="r22-ub"><span class="lbl">Upper 95% limit</span><input id="r22-ub" type="text" inputmode="decimal" autocomplete="off" value="0.9"></label>'
      + '<label for="r22-m1"><span class="lbl">Size of group 1 (treated or exposed)</span><input id="r22-m1" type="text" inputmode="numeric" autocomplete="off" value="352"></label>'
      + '<label for="r22-m2"><span class="lbl">Size of group 2 (control)</span><input id="r22-m2" type="text" inputmode="numeric" autocomplete="off" value="376"></label>'
      + '<label for="r22-e1"><span class="lbl">Total number of events, if known (optional)</span><input id="r22-e1" type="text" inputmode="numeric" autocomplete="off" value=""></label>'
      + '<label for="r22-dec"><span class="lbl">Decimals reported (blank: as typed in the estimate)</span><input id="r22-dec" type="text" inputmode="numeric" autocomplete="off" value=""></label></div>'
      + '<p style="margin:0.6rem 0"><button type="button" id="r22-run2" class="primary">Recover counts from estimate and interval</button> <button type="button" id="r22-csv" disabled>Download recovered tables (CSV)</button></p>'
      + '<p id="r22-status2" role="status" aria-live="polite">Not calculated.</p><div id="r22-out2"></div></fieldset>'
      + '<p style="margin:0.5rem 0 0.2rem">R code for the last calculation:</p><pre id="r22-r" role="region" tabindex="0" aria-label="R code for recovering the table" style="overflow-x:auto"></pre>');
    const el = (id) => document.getElementById(id), NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
    const f = (x, d) => (x === null || x === undefined || Number.isNaN(x) ? 'NA' : !Number.isFinite(x) ? (x > 0 ? 'Inf' : '-Inf') : d === undefined ? String(x) : x.toFixed(d));
    const read = (id, name, opt) => { const t = el(id).value.trim(); if (t === '' && opt) return ''; if (!NUM.test(t)) throw refuse(name + ' must be a plain number with a decimal point' + (t.includes(',') ? ' (not a comma)' : '') + '.'); return t; };
    const whole = (id, name, opt) => { const t = read(id, name, opt); if (t === '') return ''; if (!/^\d+$/.test(t)) throw refuse(name + ' must be a whole number.'); return Number(t); };
    let last = { one: null, two: null };
    const table2 = (t, cap, rowNames, colNames) => '<table class="r22-table"><caption>' + cap + '</caption><thead><tr><td></td><th scope="col">' + colNames[0] + '</th><th scope="col">' + colNames[1] + '</th><th scope="col">Total</th></tr></thead><tbody>'
      + '<tr><th scope="row">' + rowNames[0] + '</th><td data-cell="a">' + t.a + '</td><td data-cell="b">' + t.b + '</td><td>' + (t.a + t.b) + '</td></tr>'
      + '<tr><th scope="row">' + rowNames[1] + '</th><td data-cell="c">' + t.c + '</td><td data-cell="d">' + t.d + '</td><td>' + (t.c + t.d) + '</td></tr>'
      + '<tr><th scope="row">Total</th><td>' + (t.a + t.c) + '</td><td>' + (t.b + t.d) + '</td><td>' + (t.a + t.b + t.c + t.d) + '</td></tr></tbody></table>';
    function clear1(msg, bad) { last.one = null; el('r22-out1').innerHTML = ''; el('r22-status1').textContent = msg || 'Not calculated.'; el('r22-status1').classList.toggle('r22-refused', !!bad); syncCsv(); }
    function clear2(msg, bad) { last.two = null; el('r22-out2').innerHTML = ''; el('r22-status2').textContent = msg || 'Not calculated.'; el('r22-status2').classList.toggle('r22-refused', !!bad); syncCsv(); }
    function syncCsv() {
      el('r22-csv').disabled = !(last.one || last.two);
      // the R code belongs to the results still shown: rebuild it from them, so a route that was cleared leaves no code behind
      el('r22-r').textContent = (last.one ? rScript1(last.one.o, last.one.res) : '') + (last.two ? rScript2(last.two.res) : '');
    }
    function run1() {
      try {
        const vt = read('r22-value', 'The statistic');
        const o = { n: whole('r22-n', 'The total'), n1: whole('r22-n1', 'The row total'), n2: whole('r22-n2', 'The column total'), stat: el('r22-stat').value, value: Number(vt),
          direction: Number(el('r22-direction').value), correct: el('r22-correct').checked, dec: api._decimalsOf(vt) };
        if (o.stat === 'chisq' && o.direction < 0 && o.value > 0) o.value = -o.value;
        const res = conv2x2(o), all = fitting2x2(o);
        last.one = { o, res, all };
        let h = '';
        if (!res.negative) {
          const s = res.check;
          h += '<div class="r22-scroll" role="region" tabindex="0" aria-label="Recovered table from margins">' + table2(res, 'Recovered counts (a = ' + f(res.aExact, 3) + ' before rounding)', ['Group 1', 'Group 2'], ['Outcome', 'No outcome']) + '</div>';
          h += '<p class="hint" id="r22-check1" data-or="' + s.or + '" data-phi="' + s.phi + '" data-chisq="' + s.chisq + '" data-yates="' + s.yates + '">Put back through the formulas, this table gives odds ratio ' + f(s.or, 4) + ', phi ' + f(s.phi, 4) + ', chi-square ' + f(s.chisq, 3) + ' (' + f(s.yates, 3) + ' with Yates\'s correction).</p>';
        }
        h += '<p id="r22-all1" data-count="' + all.length + '">' + (all.length === 0 ? 'No whole-number table with these margins prints as ' + vt + ': check the margins, the direction and the rounding.'
          : all.length === 1 ? 'Exactly one whole-number table with these margins prints as ' + vt + ': a = ' + all[0].a + ', b = ' + all[0].b + ', c = ' + all[0].c + ', d = ' + all[0].d + (res.negative || all[0].a !== res.a ? '. It differs from the table of the formula above.' : ', the table above.')
          : all.length + ' whole-number tables with these margins print as ' + vt + ' (a from ' + all[0].a + ' to ' + all[all.length - 1].a + '): the reported value does not pin the table down.') + '</p>';
        if (res.notes.length) h += '<ul class="hint" id="r22-notes1">' + res.notes.map((n) => '<li>' + n + '</li>').join('') + '</ul>';
        el('r22-out1').innerHTML = h;
        el('r22-status1').classList.toggle('r22-refused', false);
        el('r22-status1').textContent = res.negative ? 'No table: the statistic is not compatible with the margins.' : 'Recovered: a = ' + res.a + ', b = ' + res.b + ', c = ' + res.c + ', d = ' + res.d + '.';
        el('r22-r').textContent = rScript1(o, res) + (last.two ? rScript2(last.two.res) : '');
        syncCsv();
      } catch (e) { if (!e.refusal) throw e; clear1('Refused: ' + e.message, true); }
    }
    function run2() {
      try {
        const est = read('r22-es', 'The estimate'), dect = whole('r22-dec', 'The number of decimals', true);
        const o = { measure: el('r22-measure').value, es: est, lb: read('r22-lb', 'The lower limit'), ub: read('r22-ub', 'The upper limit'), m1: whole('r22-m1', 'The size of group 1'), m2: whole('r22-m2', 'The size of group 2'),
          e1: whole('r22-e1', 'The number of events', true), dec: dect === '' ? api._decimalsOf(est) : dect };
        const res = estimRaw(o), all = fittingRaw(o);
        last.two = { o, res, all };
        const row = (name, t, extra) => '<tr' + (extra || '') + '><th scope="row">' + name + '</th><td data-cell="a">' + f(t.a) + '</td><td data-cell="b">' + f(t.b) + '</td><td data-cell="c">' + f(t.c) + '</td><td data-cell="d">' + f(t.d) + '</td>';
        const head = '<thead><tr><td></td><th scope="col">a: events, group 1</th><th scope="col">b: no event, group 1</th><th scope="col">c: events, group 2</th><th scope="col">d: no event, group 2</th>';
        let h = '';
        if (res.kind === 'range') {
          res.solutions.forEach((s, i) => {
            h += '<div class="r22-scroll" role="region" tabindex="0" aria-label="estim_raw solution ' + (i + 1) + '"><table class="r22-table" id="r22-sol' + (i + 1) + '"><caption>' + (res.solutions.length > 1 ? 'Solution ' + (i + 1) + ' of the quadratic' : 'Solution') + ' (as estim_raw): the point values, and the smallest and largest value of each cell over the rounding grid</caption>'
              + head + '<th scope="col">Fits what was reported</th></tr></thead><tbody>'
              + row('Point estimates', s.point, ' data-row="point"') + '<td data-key="fits">' + (s.pointFits ? 'yes' : 'no') + '</td></tr>' + row('Minimum values', s.min, ' data-row="min"') + '<td></td></tr>' + row('Maximum values', s.max, ' data-row="max"') + '<td></td></tr></tbody></table></div>';
            if (s.noRealSolution) h += '<p class="hint">For ' + s.noRealSolution + ' of the ' + res.gridSize + ' rounding combinations the quadratic has no real root, so estim_raw prints NA for the ranges; over the others the cells range a ' + f(s.minValid.a) + ' to ' + f(s.maxValid.a) + ', c ' + f(s.minValid.c) + ' to ' + f(s.maxValid.c) + '.</p>';
          });
          if (res.solutions.length > 1) h += '<p class="hint">Odds ratios and risk differences lead to a quadratic with two roots; which is right depends on whether the outcome is rare or common. The minimum and maximum are per cell and need not form a table.</p>';
        } else {
          h += '<div class="r22-scroll" role="region" tabindex="0" aria-label="estim_raw tables"><table class="r22-table" id="r22-tables"><caption>Tables from the rounding grid whose events add up to ' + res.e1 + ' (as estim_raw)</caption>' + head + '<th scope="col">Fits what was reported</th></tr></thead><tbody>'
            + (res.tables.length ? res.tables.map((t, i) => row('Solution ' + (i + 1), t, ' data-row="solution"') + '<td data-key="fits">' + (t.fits ? 'yes' : 'no') + '</td></tr>').join('') : '<tr><td colspan="6">No raw data satisfying the provided estimates (the message estim_raw prints).</td></tr>') + '</tbody></table></div>';
        }
        const show = all.rows.slice(0, 50), dp = Math.max(res.dec + 2, 3);
        h += '<h3 style="margin:0.8rem 0 0.2rem">All tables that fit</h3>';
        if (all.skipped) h += '<p id="r22-all2" data-count="NA">Not enumerated: ' + all.work.toExponential(1) + ' candidate tables is beyond the page\'s limit. Giving the total number of events makes it feasible.</p>';
        else {
          h += '<p id="r22-all2" data-count="' + all.rows.length + '">' + (all.rows.length === 0 ? 'No whole-number table with these group sizes' + (res.e1 === null ? '' : ' and ' + res.e1 + ' events') + ' gives an estimate and interval that print as reported (by the usual large-sample formulas, without continuity correction). The paper may have used another method, or a value is mistyped.'
            : all.rows.length + (all.rows.length === 1 ? ' whole-number table gives' : ' whole-number tables give') + ' an estimate and 95% interval that print as reported' + (all.rows.length > 50 ? ' (first 50 shown)' : '') + '.') + '</p>';
          if (show.length) h += '<div class="r22-scroll" role="region" tabindex="0" aria-label="All tables that fit"><table class="r22-table" id="r22-fit"><thead><tr><th scope="col">a</th><th scope="col">b</th><th scope="col">c</th><th scope="col">d</th><th scope="col">Estimate</th><th scope="col">95% interval</th></tr></thead><tbody>'
            + show.map((t) => '<tr><td data-cell="a">' + t.a + '</td><td data-cell="b">' + t.b + '</td><td data-cell="c">' + t.c + '</td><td data-cell="d">' + t.d + '</td><td>' + f(t.es, dp) + '</td><td>' + f(t.lb, dp) + ' to ' + f(t.ub, dp) + '</td></tr>').join('') + '</tbody></table></div>';
        }
        el('r22-out2').innerHTML = h;
        el('r22-status2').classList.toggle('r22-refused', false);
        el('r22-status2').textContent = MEASURES[res.measure] + ' ' + est + ' (' + o.lb + ' to ' + o.ub + '), read to ' + res.dec + ' decimal' + (res.dec === 1 ? '' : 's') + ': ' + (res.kind === 'range' ? res.solutions.length + (res.solutions.length === 1 ? ' solution' : ' solutions') : res.tables.length + (res.tables.length === 1 ? ' table' : ' tables')) + ' from estim_raw; ' + (all.skipped ? 'fitting tables not enumerated' : all.rows.length + ' fitting ' + (all.rows.length === 1 ? 'table' : 'tables')) + '.';
        el('r22-r').textContent = (last.one ? rScript1(last.one.o, last.one.res) : '') + rScript2(res);
        syncCsv();
      } catch (e) { if (!e.refusal) throw e; clear2('Refused: ' + e.message, true); }
    }
    function csv() {
      const L = ['route,row,a,b,c,d,note'], q = (s) => '"' + String(s).replace(/"/g, '""') + '"', n = (x) => (x === null || Number.isNaN(x) ? 'NA' : String(x));
      if (last.one) {
        const r = last.one.res;
        L.push(['conv.2x2', 'recovered', n(r.a), n(r.b), n(r.c), n(r.d), q(r.negative ? 'statistic not compatible with the margins' : 'a before rounding ' + r.aExact)].join(','));
        last.one.all.forEach((t) => L.push(['conv.2x2', 'fits the reported value', t.a, t.b, t.c, t.d, q('recomputed ' + t.value)].join(',')));
        L.push('r_code,' + q(rScript1(last.one.o, r).trim().replace(/\n/g, '; ')));
      }
      if (last.two) {
        const r = last.two.res;
        if (r.kind === 'range') r.solutions.forEach((s, i) => { for (const [nm, t] of [['Point estimates', s.point], ['Minimum values', s.min], ['Maximum values', s.max]]) L.push(['estim_raw solution ' + (i + 1), q(nm), n(t.a), n(t.b), n(t.c), n(t.d), nm === 'Point estimates' ? q(s.pointFits ? 'fits what was reported' : 'does not fit what was reported') : ''].join(',')); });
        else r.tables.forEach((t, i) => L.push(['estim_raw', q('Solution ' + (i + 1)), t.a, t.b, t.c, t.d, q(t.fits ? 'fits what was reported' : 'does not fit what was reported')].join(',')));
        if (last.two.all.skipped) L.push('all tables that fit,not enumerated,,,,,');
        else last.two.all.rows.forEach((t) => L.push(['all tables that fit', '', t.a, t.b, t.c, t.d, q('estimate ' + t.es + ' (' + t.lb + ' to ' + t.ub + ')')].join(',')));
        L.push('r_code,' + q(rScript2(r).trim().replace(/\n/g, '; ')));
      }
      return L.join('\r\n') + '\r\n';
    }
    el('r22-run1').addEventListener('click', run1);
    el('r22-run2').addEventListener('click', run2);
    el('r22-csv').addEventListener('click', () => {
      if (!last.one && !last.two) return;
      const url = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' })), a = document.createElement('a');
      a.href = url; a.download = 'recovered-2x2.csv'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 0);
    });
    // results belong to the inputs they were computed from
    for (const type of ['input', 'change']) {
      el('r22-f1').addEventListener(type, () => { if (last.one || el('r22-status1').classList.contains('r22-refused')) clear1(); });
      el('r22-f2').addEventListener(type, (e) => { if (e.target.id === 'r22-csv') return; if (last.two || el('r22-status2').classList.contains('r22-refused')) clear2(); });
    }
    api.last = () => last; api.csv = csv;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})(typeof window !== 'undefined' ? window : globalThis);
