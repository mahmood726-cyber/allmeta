/* shared/copas-input.js -- study-data input forms and the copas() summary
 * outputs that the Copas page did not offer (P21 parity, lane p21par2).
 *
 * Pure functions, no DOM; Node-testable (copas/tests/copas-input.test.mjs).
 * Loaded after shared/copas-core.js, whose pnorm / qnorm / ci / parseNumToken
 * it uses, so that the page has ONE normal-distribution implementation.
 *
 * What each conversion reproduces (reference: meta 8.5-0; written from the
 * formulae in the meta help pages, Hedges 1981 and White & Thomas 2005, and
 * from R's observed behaviour; no R code is copied):
 *   binary      metabin(..., method = "Inverse", incr = 0.5,
 *               method.incr = "only0", allstudies = FALSE)   OR RR RD ASD
 *   continuous  metacont(..., pooledvar = FALSE, method.smd = "Hedges",
 *               exact.smd = TRUE)                            MD SMD ROM
 *   ci          metagen(TE, lower, upper, level.ci), optionally on the ratio
 *               scale (metagen(..., sm = "OR", transf = FALSE): logs first).
 * A row R computes with a non-finite TE or seTE (copas() then drops it) is
 * EXCLUDED here with the reason; a seTE of exactly 0 is excluded as well,
 * because the page's input rule needs SE > 0. A row that is not valid input at
 * all (malformed number, n <= 0, events outside 0..n, sd < 0, too few fields)
 * is REFUSED by line number.
 */
(function (global) {
  'use strict';
  var CC = global.AlmCopasCore;
  if (!CC && typeof require === 'function') {
    try { CC = require('./copas-core.js'); } catch (e) { CC = null; }
  }
  if (!CC) throw new Error('copas-input.js needs shared/copas-core.js loaded first');

  var isFin = Number.isFinite;

  // ------------------------------------------------------------ log-gamma
  // Stirling series for x >= 15, recurrence below. Relative error about 1e-16
  // over the range used (x = df/2, (df-1)/2 with df >= 1), far inside the
  // 1e-9 the parity check applies to the derived J.
  function lgamma(x) {
    if (!(x > 0)) return x === 0 ? Infinity : NaN;
    var shift = 0;
    while (x < 15) { shift += Math.log(x); x += 1; }
    var inv = 1 / x, inv2 = inv * inv;
    var series = inv * (1 / 12 - inv2 * (1 / 360 - inv2 * (1 / 1260 - inv2 * (1 / 1680 -
                 inv2 * (1 / 1188 - inv2 * (691 / 360360 - inv2 / 156))))));
    return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + series - shift;
  }
  // Exact small-sample correction of Hedges' g (Hedges 1981):
  // J(df) = Gamma(df/2) / (sqrt(df/2) Gamma((df-1)/2)).
  function hedgesJ(df) {
    return Math.exp(lgamma(df / 2) - Math.log(Math.sqrt(df / 2)) - lgamma((df - 1) / 2));
  }

  function finish(TE, seTE) {
    if (!isFin(TE) || !isFin(seTE)) return { state: 'excluded', reason: 'no finite effect or SE (as in R)', TE: TE, seTE: seTE };
    if (!(seTE > 0)) return { state: 'excluded', reason: 'standard error 0', TE: TE, seTE: seTE };
    return { state: 'ok', reason: null, TE: TE, seTE: seTE };
  }

  // ------------------------------------------------------------ 2x2 tables
  function convertBinary(a, n1, c, n2, sm) {
    var b = n1 - a, d = n2 - c;
    var zero = a === 0 || b === 0 || c === 0 || d === 0;
    var i = zero ? 0.5 : 0;
    var TE, v;
    if (sm === 'OR') {
      if ((a === 0 && c === 0) || (b === 0 && d === 0))
        return { state: 'excluded', reason: a === 0 ? 'no events in either arm (as in R)' : 'all events in both arms (as in R)', TE: NaN, seTE: NaN };
      TE = Math.log(((a + i) * (d + i)) / ((b + i) * (c + i)));
      v = 1 / (a + i) + 1 / (b + i) + 1 / (c + i) + 1 / (d + i);
    } else if (sm === 'RR') {
      if (a === 0 && c === 0) return { state: 'excluded', reason: 'no events in either arm (as in R)', TE: NaN, seTE: NaN };
      // Observed R behaviour: with every participant an event in BOTH arms the
      // event counts in the variance are not incremented (the totals are).
      var allEv = b === 0 && d === 0;
      var ie = allEv ? 0 : i;
      TE = Math.log(((a + i) / (n1 + i)) / ((c + i) / (n2 + i)));
      v = 1 / (a + ie) - 1 / (n1 + i) + 1 / (c + ie) - 1 / (n2 + i);
    } else if (sm === 'RD') {
      // The increment enters the variance only (observed R behaviour).
      TE = a / n1 - c / n2;
      v = (a + i) * (b + i) / Math.pow(n1 + 2 * i, 3) + (c + i) * (d + i) / Math.pow(n2 + 2 * i, 3);
    } else if (sm === 'ASD') {
      TE = Math.asin(Math.sqrt(a / n1)) - Math.asin(Math.sqrt(c / n2));
      v = 1 / (4 * n1) + 1 / (4 * n2);
    } else {
      throw new Error('unknown binary measure ' + sm);
    }
    return finish(TE, Math.sqrt(v));
  }

  // ------------------------------------------------------------ two-arm continuous
  function convertContinuous(n1, m1, s1, n2, m2, s2, sm) {
    // R gives a study with a non-positive SD no weight (missing seTE).
    if (!(s1 > 0) || !(s2 > 0)) return { state: 'excluded', reason: 'a standard deviation is 0 (as in R)', TE: NaN, seTE: NaN };
    var TE, v;
    if (sm === 'MD') {
      TE = m1 - m2;
      v = s1 * s1 / n1 + s2 * s2 / n2;
    } else if (sm === 'SMD') {
      var N = n1 + n2, df = N - 2;
      var sp = Math.sqrt(((n1 - 1) * s1 * s1 + (n2 - 1) * s2 * s2) / df);
      var J = hedgesJ(df);
      TE = J * (m1 - m2) / sp;
      v = N / (n1 * n2) + TE * TE * (1 - (df - 2) / (df * J * J));
    } else if (sm === 'ROM') {
      TE = Math.log(m1 / m2);
      v = s1 * s1 / (n1 * m1 * m1) + s2 * s2 / (n2 * m2 * m2);
    } else {
      throw new Error('unknown continuous measure ' + sm);
    }
    return finish(TE, Math.sqrt(v));
  }

  // ------------------------------------------------------------ effect + CI
  // te may be null (blank): the midpoint of the limits is used, as R does.
  function convertCI(te, lo, up, level, ratio) {
    if (ratio) {
      lo = Math.log(lo); up = Math.log(up);
      te = te === null ? null : Math.log(te);
    }
    var z = CC.qnorm(1 - (1 - level) / 2);
    var seTE = (up - lo) / (2 * z);
    var TE = te === null ? (lo + up) / 2 : te;
    return finish(TE, seTE);
  }

  // ------------------------------------------------------------ text grammar
  var NCOL = { binary: 4, continuous: 6, ci: 3 };
  var SMS = { binary: ['OR', 'RR', 'RD', 'ASD'], continuous: ['MD', 'SMD', 'ROM'], ci: [''] };

  function trimR(s) { return s.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, ''); }

  // Split a conversion line on comma or tab into `n` numeric fields and a label
  // (everything after the separator that ends the n-th field, commas included).
  function splitFields(line, n) {
    var out = [], pos = 0;
    for (var f = 0; f < n; f++) {
      var m = /[,\t]/.exec(line.slice(pos));
      if (!m) { if (f === n - 1) { out.push(line.slice(pos)); pos = line.length + 1; } else return null; }
      else { out.push(line.slice(pos, pos + m.index)); pos = pos + m.index + 1; }
    }
    // Leading separators are dropped as the study list's own reader (lineLabel, [\s,]+) drops them, so the
    // label recorded here is the label the written line will show.
    var label = pos <= line.length ? trimR(line.slice(pos).replace(/^[\s,]+/, '')) : '';
    return { fields: out.map(trimR), label: label };
  }

  function convert(text, opts) {
    var mode = opts.mode, sm = opts.sm, level = opts.level, ratio = !!opts.ratio;
    if (!NCOL[mode]) return { refused: 'unknown input form', rows: [], lines: [] };
    if (mode !== 'ci' && SMS[mode].indexOf(sm) < 0) return { refused: 'unknown effect measure ' + sm, rows: [], lines: [] };
    if (mode === 'ci' && !(level > 0 && level < 1)) return { refused: 'CI level must be strictly between 0 and 1', rows: [], lines: [] };
    var rows = [], src = String(text).split(/\r?\n/);
    for (var ln = 0; ln < src.length; ln++) {
      var raw = src[ln];
      if (/^\s*$/.test(raw) || /^\s*#/.test(raw)) continue;
      var lineNo = ln + 1;
      var refuse = function (why) { rows.push({ line: lineNo, state: 'refused', reason: why, TE: NaN, seTE: NaN, label: '' }); };
      // A tab-separated row whose cells hold decimal commas ("1,5") was split at the comma too, shifting every cell after it.
      if (/\t/.test(raw) && raw.split('\t').some(function (c) { return /^\s*[-+]?\d*,\d+\s*$/.test(c); })) { refuse('uses decimal commas (1,5): write decimals with a point'); continue; }
      var sp = splitFields(raw, NCOL[mode]);
      if (!sp) { refuse('too few fields (need ' + NCOL[mode] + ')'); continue; }
      var x = [], bad = -1;
      for (var j = 0; j < sp.fields.length; j++) {
        if (mode === 'ci' && j === 0 && sp.fields[j] === '') { x.push(null); continue; }
        var v = CC.parseNumToken(sp.fields[j]);
        if (!isFin(v)) { bad = j; break; }
        x.push(v);
      }
      if (bad >= 0) { refuse('field ' + (bad + 1) + ' is not a number'); continue; }
      var r;
      if (mode === 'binary') {
        if (!(x[1] > 0) || !(x[3] > 0)) { refuse('a group size is not positive'); continue; }
        if (x[0] < 0 || x[2] < 0 || x[0] > x[1] || x[2] > x[3]) { refuse('events outside 0 to n'); continue; }
        r = convertBinary(x[0], x[1], x[2], x[3], sm);
      } else if (mode === 'continuous') {
        if (!(x[0] > 0) || !(x[3] > 0)) { refuse('a group size is not positive'); continue; }
        if (x[2] < 0 || x[5] < 0) { refuse('a standard deviation is negative'); continue; }
        r = convertContinuous(x[0], x[1], x[2], x[3], x[4], x[5], sm);
      } else {
        // Checked first: R stops the whole analysis here (metagen: lower limit must be smaller), and a
        // reversed row must not escape that by being refused alone for a non-positive ratio limit.
        if (x[1] > x[2])
          return { refused: 'line ' + lineNo + ': lower limit above upper limit', rows: [], lines: [] };
        if (ratio && ((x[0] !== null && !(x[0] > 0)) || !(x[1] > 0) || !(x[2] > 0))) { refuse('ratio-scale values must be positive'); continue; }
        r = convertCI(x[0], x[1], x[2], level, ratio);
      }
      rows.push({ line: lineNo, state: r.state, reason: r.reason, TE: r.TE, seTE: r.seTE, label: sp.label });
    }
    var lines = rows.filter(function (r) { return r.state === 'ok'; }).map(function (r) {
      return String(r.TE) + ', ' + String(r.seTE) + (r.label ? ', ' + r.label : '');
    });
    if (rows.length === 0) return { refused: 'no study rows', rows: [], lines: [] };
    return { refused: null, rows: rows, lines: lines };
  }

  // ------------------------------------------------------------ study labels
  // The label of an effect/SE line: whatever follows the second numeric field
  // and the separator run after it (the page's own separators [\s,]+).
  function lineLabel(line) {
    var m = /^[\s,]*[^\s,]+[\s,]+[^\s,]+(?:[\s,]+([\s\S]*))?$/.exec(line);
    if (!m || m[1] === undefined) return null;
    var l = trimR(m[1]);
    return l.length ? l : null;
  }
  var LABEL_MAX = 300;
  function studyLabels(raw) {
    var cut = [];
    var labels = raw.map(function (l, i) {
      if (l === null || l === undefined || l === '') return String(i + 1);
      var cps = Array.from(l);
      if (cps.length > LABEL_MAX) { cut.push(i + 1); return cps.slice(0, LABEL_MAX).join(''); }
      return l;
    });
    return { labels: labels, cut: cut };
  }
  function textOk(s, max) { return Array.from(String(s)).length <= max; }

  // ------------------------------------------------------------ fit summaries
  // summary.copas: gamma ranges, the largest SE and the range of the
  // publication probability of that study along the grid DIAGONAL
  // (gamma0[i] paired with gamma1[i]).
  function summaryBlock(fit) {
    var seMax = Math.max.apply(null, fit.seTE);
    var pp = fit.gamma0.map(function (g0, i) { return CC.pnorm(g0 + fit.gamma1[i] / seMax); });
    return {
      gamma0_range: fit.gamma0_range.slice(), gamma1_range: fit.gamma1_range.slice(),
      seTE_max: seMax,
      publprob_range: [Math.min.apply(null, pp), Math.max.apply(null, pp)]
    };
  }
  // The unadjusted random-effects row: the start pool of the displayed fit with
  // its z interval at the fit's CI level (metagen's lower/upper/statistic/pval.random).
  function unadjusted(fit) {
    var c = CC.ci(fit.TE_random, fit.seTE_random, fit.level_ma);
    return { TE: fit.TE_random, seTE: fit.seTE_random, lower: c.lower, upper: c.upper,
             statistic: c.statistic, p: c.p, tau: fit.tau, level: fit.level_ma };
  }

  // Which lines of the pasted study list the page's reader (copas/index.html parse: tokens split on [\s,]+, the first
  // two whole-number tokens are effect and SE, SE > 0) does NOT turn into a study, and which look like decimal commas.
  // Used only to warn: parse() itself is unchanged. A typed or pasted row that cannot be read used to vanish with no
  // message (12 lines gave k = 11), and "0,123 0,456" was read as effect 0, SE 123 with no message.
  function scanLines(text) {
    var out = { unread: [], decimalComma: [], used: 0 };
    // The second form is a zero-led decimal comma followed by a comma separator ("0,123, 0,456, Smith").
    var dec = /(^|[\s;])[+-]?(\d+,\d+(?=$|[\s;])|0,\d+(?=,))/;
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (l, i) {
      if (/^\s*$/.test(l) || /^\s*#/.test(l)) return;
      var toks = l.trim().split(/[\s,]+/).filter(function (t) { return t.length > 0; });
      var te = toks.length >= 2 ? CC.parseNumToken(toks[0]) : NaN, se = toks.length >= 2 ? CC.parseNumToken(toks[1]) : NaN;
      // Same two rules as the page's parse(): an empty cell among the first two comma fields, and a year before the effect and SE.
      var cf = l.indexOf(',') >= 0 ? l.trim().split(/\s*,\s*/) : null;
      var blank = !!(cf && (cf[0] === '' || cf[1] === '') && /\d/.test(l));
      var yearFirst = toks.length >= 3 && /^(1[89]|20)\d\d$/.test(toks[0]) && isFin(CC.parseNumToken(toks[1])) && isFin(CC.parseNumToken(toks[2]));
      if (blank || yearFirst || !isFin(te) || !isFin(se) || !(se > 0)) out.unread.push(i + 1); else out.used++;
      if (dec.test(l)) out.decimalComma.push(i + 1);
    });
    return out;
  }

  var api = {
    scanLines: scanLines,
    lgamma: lgamma, hedgesJ: hedgesJ,
    convertBinary: convertBinary, convertContinuous: convertContinuous, convertCI: convertCI,
    convert: convert, splitFields: splitFields, MEASURES: SMS,
    lineLabel: lineLabel, studyLabels: studyLabels, textOk: textOk, LABEL_MAX: LABEL_MAX,
    summaryBlock: summaryBlock, unadjusted: unadjusted
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.AlmCopasInput = api;
})(typeof window !== 'undefined' ? window : globalThis);
