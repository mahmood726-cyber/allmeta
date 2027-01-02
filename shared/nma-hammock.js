/* Clean-room joint ranking summaries and SVG. No DOM or runtime dependencies.
 * ES5 syntax; native Map when available, null-prototype fallback on ES5 hosts.
 * Array indices throughout follow result.treatments (descending SUCRA).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof define === 'function' && define.amd) define([], factory);
  else root.AlmNmaHammock = factory();
}(this, function () {
  'use strict';
  var METRICS = ['Median', 'EV', 'SUCRA', 'Mean', 'PBV'];
  var PALETTE = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#000000'];
  function fail(s) { throw new RangeError(s); }
  function finite(x) { return typeof x === 'number' && isFinite(x); }
  function integer(x) { return finite(x) && x === Math.floor(x); }
  function zeros(n) { var a = [], i; for (i = 0; i < n; i++) a.push(0); return a; }
  function grid(n, m) { return zeros(n).map(function () { return zeros(m); }); }
  function cube(n, m) { return zeros(n).map(function () { return grid(m, m); }); }
  function indices(n) { return zeros(n).map(function (_, i) { return i; }); }
  // Exact signed integer bins in units of the smallest binary64 value. Scaling
  // all effects by the largest one loses small residuals after cancellation.
  // Base 2^20 keeps each addition/carry exactly representable, without BigInt.
  function effectSum() {
    var bins = zeros(110), base = 1048576, quantum = Number.MIN_VALUE;
    return {
      add: function (value) {
        if (!value) return;
        var sign = value < 0 ? -1 : 1, v = Math.abs(value), shift = 0, mantissa, e, scale, at, part, carry;
        if (v < Math.pow(2, -1022)) mantissa = v / quantum;
        else {
          e = Math.max(-1022, Math.min(1023, Math.floor(Math.log(v) / Math.LN2)));
          scale = Math.pow(2, e);
          if (v < scale) { e--; scale /= 2; }
          else if (v / scale >= 2) { e++; scale *= 2; }
          mantissa = v / scale * 4503599627370496; shift = e + 1022;
        }
        while (mantissa) {
          at = Math.floor(shift / 20); part = sign * (mantissa % base) * Math.pow(2, shift % 20);
          while (part) {
            bins[at] += part;
            carry = bins[at] < 0 ? Math.ceil(bins[at] / base) : Math.floor(bins[at] / base);
            bins[at] -= carry * base; part = carry; at++;
          }
          mantissa = Math.floor(mantissa / base); shift += 20;
        }
      },
      mean: function (n, bound) {
        var i = bins.length - 1, sign, carry, value, exponent;
        while (i > 0 && !bins[i]) i--;
        if (!bins[i]) return 0;
        sign = bins[i] < 0 ? -1 : 1;
        for (i = 0; i < bins.length; i++) bins[i] *= sign;
        for (i = 0; i < bins.length - 1; i++) {
          carry = Math.floor(bins[i] / base); bins[i] -= carry * base; bins[i + 1] += carry;
        }
        i = bins.length - 1; while (i > 0 && !bins[i]) i--;
        value = bins[i] + (bins[i - 1] || 0) / base + (bins[i - 2] || 0) / (base * base) + (bins[i - 3] || 0) / (base * base * base);
        exponent = 20 * i - 1074; value /= n;
        if (exponent > 1023) { value *= Math.pow(2, exponent - 1023); exponent = 1023; }
        return sign * Math.min(bound, value * Math.pow(2, exponent));
      }
    };
  }
  function dict() {
    if (typeof Map === 'function') return new Map();
    var d = Object.create(null);
    return { get: function (k) { return d[k]; }, set: function (k, v) { d[k] = v; },
      forEach: function (f) { Object.keys(d).forEach(function (k) { f(d[k], k); }); } };
  }
  function lex(a, b) { var i; for (i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }
  function frequencies(map, names, n) {
    var a = [];
    map.forEach(function (count, key) { a.push({ ids: key.split('.').map(Number), count: count }); });
    a.sort(function (x, y) { return y.count - x.count || lex(x.ids, y.ids); });
    return a.map(function (x, i) { return { hierarchy: x.ids.map(function (j) { return names[j]; }),
      count: x.count, probability: x.count / n, level: i < 5 ? i + 1 : '>5' }; });
  }
  function median(counts, n) {
    var lo = Math.floor((n + 1) / 2), hi = Math.floor((n + 2) / 2), sum = 0, a = 0, b = 0;
    counts.forEach(function (c, r) { sum += c; if (!a && sum >= lo) a = r + 1; if (!b && sum >= hi) b = r + 1; });
    return (a + b) / 2;
  }
  function selectedMetrics(m) {
    if (m === undefined) return METRICS.slice();
    if (!Array.isArray(m) || !m.length) fail('metrics must be a nonempty array');
    var seen = dict();
    for (var i = 0; i < m.length; i++) if (typeof m[i] !== 'string') fail('Unknown metric');
    return m.map(function (s) { if (METRICS.indexOf(s) < 0 || seen.get(s)) fail('Unknown or duplicate metric'); seen.set(s, true); return s; });
  }
  function metricOrder(a, name) {
    if (METRICS.indexOf(name) < 0) fail('Unknown metric');
    var original = a.inputTreatments;
    return indices(a.treatments.length).sort(function (i, j) {
      var diff = 0, r;
      if (name === 'PBV') {
        for (r = 0; r < a.axisCount; r++) { diff = a.marginalCounts[j][r] - a.marginalCounts[i][r]; if (diff) break; }
      } else if (name === 'EV') diff = (a.lowerIsBetter ? 1 : -1) * (a.ev[i] - a.ev[j]);
      else if (name === 'Median') diff = a.medianRank[i] - a.medianRank[j] || a.meanRank[i] - a.meanRank[j];
      else diff = a.meanRank[i] - a.meanRank[j];
      return diff || original.indexOf(a.treatments[i]) - original.indexOf(a.treatments[j]);
    }).map(function (i) { return a.treatments[i]; });
  }
  function groupMetrics(a, metrics) {
    var groups = [], map = dict(), observed = dict(), used = 0;
    a.hierarchyFreq.forEach(function (h) { observed.set(JSON.stringify(h.hierarchy), h.count); });
    metrics.forEach(function (metric) {
      var h = metricOrder(a, metric), key = JSON.stringify(h), group = map.get(key);
      if (group) { group.names.push(metric); group.label = group.names.join('/'); }
      else {
        group = { names: [metric], label: metric, hierarchy: h, count: observed.get(key) || 0 };
        group.probability = group.count / a.sampleCount; groups.push(group); map.set(key, group); used += group.count;
      }
    });
    groups.sort(function (x, y) { return y.count - x.count || metrics.indexOf(x.names[0]) - metrics.indexOf(y.names[0]); });
    groups.push({ names: [], label: 'Others', hierarchy: null, count: a.sampleCount - used, probability: (a.sampleCount - used) / a.sampleCount });
    return groups;
  }
  // Compute summaries from integer hierarchy counts, without retaining posterior rows.
  function summarize(names, inputNames, freq, n, ev, lower, metrics) {
    var t = names.length, counts = grid(t, t), jr = cube(t - 1, t), jt = cube(t - 1, t), lookup = dict();
    names.forEach(function (s, i) { lookup.set(s, i); });
    freq.forEach(function (h) {
      var ids = h.hierarchy.map(function (s) { return lookup.get(s); }), ranks = zeros(t), r;
      for (r = 0; r < t; r++) { counts[ids[r]][r] += h.count; ranks[ids[r]] = r; }
      for (r = 0; r < t - 1; r++) { jr[r][ids[r]][ids[r + 1]] += h.count; jt[r][ranks[r]][ranks[r + 1]] += h.count; }
    });
    function probs(m) { return m.map(function (row) { return row.map(function (v) { return v / n; }); }); }
    var mean = counts.map(function (row) { return row.reduce(function (s, c, r) { return s + c * (r + 1); }, 0) / n; });
    var a = { treatments: names.slice(), inputTreatments: inputNames.slice(), sampleCount: n, axisCount: t,
      lowerIsBetter: lower, marginalCounts: counts, marginals: probs(counts),
      jointRankCounts: jr, jointTreatCounts: jt, jointRank: jr.map(probs), jointTreat: jt.map(probs),
      meanRank: mean, medianRank: counts.map(function (row) { return median(row, n); }),
      sucra: mean.map(function (v) { return (t - v) / (t - 1); }), pbv: counts.map(function (row) { return row[0] / n; }),
      ev: ev.slice(), hierarchyFreq: freq, distinctHierarchies: freq.length, warnings: [], metrics: metrics.slice() };
    a.metricHierarchies = groupMetrics(a, metrics);
    a.hierarchyLevels = [1, 2, 3, 4, 5, '>5'].map(function (level) {
      var count = freq.reduce(function (s, h) { return s + (h.level === level ? h.count : 0); }, 0);
      return { level: level, count: count, probability: count / n };
    });
    attach(a); return a;
  }
  function attach(a) {
    a.topK = function (opts) { return reduceTop(a, opts || {}); };
    a.subset = function (opts) { return reduceSubset(a, opts || {}); };
  }
  function validateK(k, t) { if (!integer(k) || k < 1 || k >= t) fail('k must be an integer from 1 to T - 1'); }
  function reduceTop(a, opts) {
    var k = opts.k, metric = opts.metric || 'SUCRA'; validateK(k, a.treatments.length);
    var chosen = metricOrder(a, metric).slice(0, k);
    var keep = a.treatments.filter(function (s) { return chosen.indexOf(s) >= 0; });
    var names = keep.concat(['Others']), map = dict(), t = a.axisCount;
    // Internal numeric IDs distinguish a literal treatment named Others from the aggregate.
    a.hierarchyFreq.forEach(function (h) {
      var ids = h.hierarchy.map(function (s) { var i = keep.indexOf(s); return i < 0 ? k : i; }), key = ids.join('.');
      map.set(key, (map.get(key) || 0) + h.count);
    });
    var freq = frequencies(map, indices(k + 1), a.sampleCount), counts = grid(k + 1, t), joints = zeros(t - 1).map(function () { return grid(k + 1, k + 1); });
    freq.forEach(function (h) {
      h.categoryIds = h.hierarchy.slice();
      h.hierarchy.forEach(function (id, r) { counts[id][r] += h.count; if (r < t - 1) joints[r][id][h.hierarchy[r + 1]] += h.count; });
      h.hierarchy = h.categoryIds.map(function (id) { return names[id]; });
    });
    return { kind: 'topK', metric: metric, k: k, treatments: names, categoryIds: indices(k + 1), othersId: k,
      axisCount: t, sampleCount: a.sampleCount, hierarchyFreq: freq, distinctHierarchies: freq.length,
      marginalCounts: counts, marginals: counts.map(function (row) { return row.map(function (c) { return c / a.sampleCount; }); }),
      jointRankCounts: joints, jointRank: joints.map(function (m) { return m.map(function (row) { return row.map(function (c) { return c / a.sampleCount; }); }); }),
      warnings: a.warnings.slice(), topHierarchies: a.topHierarchies };
  }
  function reduceSubset(a, opts) {
    var wanted = Array.isArray(opts) ? opts : opts.treatments || opts.subset;
    if (!Array.isArray(wanted) || wanted.length < 2) fail('subset must contain at least 2 treatments');
    for (var wi = 0; wi < wanted.length; wi++) if (typeof wanted[wi] !== 'string') fail('subset contains unknown names');
    wanted.forEach(function (s, i) { if (a.treatments.indexOf(s) < 0 || wanted.indexOf(s) !== i) fail('subset contains unknown or duplicate names'); });
    var input = a.inputTreatments.filter(function (s) { return wanted.indexOf(s) >= 0; }), map = dict();
    a.hierarchyFreq.forEach(function (h) {
      var key = h.hierarchy.filter(function (s) { return wanted.indexOf(s) >= 0; }).map(function (s) { return input.indexOf(s); }).join('.');
      map.set(key, (map.get(key) || 0) + h.count);
    });
    var freq = frequencies(map, input, a.sampleCount), means = zeros(input.length);
    freq.forEach(function (h) { h.hierarchy.forEach(function (s, r) { means[input.indexOf(s)] += h.count * (r + 1); }); });
    var names = indices(input.length).sort(function (i, j) { return means[i] - means[j] || i - j; }).map(function (i) { return input[i]; });
    var out = summarize(names, input, freq, a.sampleCount, names.map(function (s) { return a.ev[a.treatments.indexOf(s)]; }), a.lowerIsBetter, a.metrics);
    out.kind = 'subset'; out.topHierarchies = a.topHierarchies; out.reference = input.indexOf(a.reference) >= 0 ? a.reference : null;
    out.warnings = a.warnings.slice(); return out;
  }
  function analyse(samples, opts) {
    opts = opts || {};
    if (!Array.isArray(samples) || !samples.length) fail('At least 1 sample is required');
    if (!Array.isArray(samples[0]) || samples[0].length < 2) fail('At least 2 treatments are required');
    var n = samples.length, t = samples[0].length, names = opts.treatments === undefined ? indices(t).map(function (i) { return 't' + (i + 1); }) : opts.treatments;
    if (!Array.isArray(names) || names.length !== t) fail('Treatment names must match the columns');
    var seen = dict(), scales = zeros(t), sums = indices(t).map(effectSum), counts = grid(t, t), map = dict(), tied = 0, rankRows = [], treatmentRows = [];
    for (var ni = 0; ni < names.length; ni++) {
      var name = names[ni]; if (typeof name !== 'string' || seen.get(name)) fail('Treatment names must be unique strings'); seen.set(name, true);
    }
    var lower = opts.lowerIsBetter === undefined ? true : opts.lowerIsBetter;
    if (typeof lower !== 'boolean') fail('lowerIsBetter must be boolean');
    var top = opts.topHierarchies === undefined ? 3 : opts.topHierarchies;
    if (!integer(top) || top < 0) fail('topHierarchies must be a nonnegative integer');
    var metrics = selectedMetrics(opts.metrics), ref = opts.reference;
    if (ref !== undefined) {
      if (typeof ref === 'number') { if (!integer(ref) || ref < 0 || ref >= t) fail('Unknown reference'); ref = names[ref]; }
      else if (names.indexOf(ref) < 0) fail('Unknown reference');
    }
    if (opts.k !== undefined) validateK(opts.k, t);
    for (var si = 0; si < n; si++) if (!Array.isArray(samples[si])) fail('Samples must have equal row lengths');
    samples.forEach(function (row) {
      if (!Array.isArray(row) || row.length !== t) fail('Samples must have equal row lengths');
      row.forEach(function (v, j) { if (!finite(v)) fail('Effects must be finite numbers'); scales[j] = Math.max(scales[j], Math.abs(v)); });
      for (var j = 0; j < t; j++) if (!finite(row[j])) fail('Effects must be finite numbers');
    });
    samples.forEach(function (row) {
      var ids = indices(t), ranks = zeros(t), hasTie = false;
      ids.sort(function (i, j) { return (lower ? 1 : -1) * (row[i] - row[j]) || i - j; });
      ids.forEach(function (id, r) { ranks[id] = r + 1; counts[id][r]++; if (r && row[id] === row[ids[r - 1]]) hasTie = true; });
      if (hasTie) tied++;
      row.forEach(function (v, j) { sums[j].add(v); });
      var key = ids.join('.'); map.set(key, (map.get(key) || 0) + 1);
      if (opts.returnMatrices) { rankRows.push(ranks); treatmentRows.push(ids.map(function (id) { return names[id]; })); }
    });
    var mean = counts.map(function (row) { return row.reduce(function (s, c, r) { return s + c * (r + 1); }, 0); });
    var order = indices(t).sort(function (i, j) { return mean[i] - mean[j] || i - j; });
    var out = summarize(order.map(function (i) { return names[i]; }), names, frequencies(map, names, n), n,
      order.map(function (i) { return sums[i].mean(n, scales[i]); }), lower, metrics);
    out.reference = ref === undefined ? null : ref; out.topHierarchies = top; out.tiedSamples = tied;
    if (tied) out.warnings.push(tied + ' of ' + n + ' samples contain exact ties; broken by input treatment order.');
    if (opts.returnMatrices) {
      out.rankMatrix = rankRows.map(function (row) { return order.map(function (i) { return row[i]; }); }); out.treatmentMatrix = treatmentRows;
    }
    if (opts.k !== undefined) out.topKReduction = out.topK({ k: opts.k, metric: opts.metric || 'SUCRA' });
    if (opts.subset !== undefined) out.subsetReduction = out.subset({ treatments: opts.subset });
    return out;
  }
  function escape(s) {
    // Preserve valid surrogate pairs; replace lone surrogates forbidden by XML 1.0.
    var input = String(s), clean = '', i, code, next;
    for (i = 0; i < input.length; i++) {
      code = input.charCodeAt(i); next = input.charCodeAt(i + 1);
      if (code >= 0xd800 && code <= 0xdbff) {
        if (next >= 0xdc00 && next <= 0xdfff) { clean += input.charAt(i) + input.charAt(++i); }
        else clean += '\ufffd';
      } else clean += code >= 0xdc00 && code <= 0xdfff ? '\ufffd' : input.charAt(i);
    }
    return clean.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '\ufffd')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }
  function pathColor(i) {
    if (i < PALETTE.length) return PALETTE[i];
    // Additional highlights get deterministic lighter tints, plus unique direct labels.
    var base = PALETTE[i % PALETTE.length], round = Math.floor(i / PALETTE.length), out = '#';
    for (var c = 1; c < 7; c += 2) {
      var value = parseInt(base.substr(c, 2), 16), hex = Math.round(value + (255 - value) * round / (round + 1)).toString(16);
      out += hex.length === 1 ? '0' + hex : hex;
    }
    return out;
  }
  function render(a, opts) {
    opts = opts || {};
    var variant = opts.variant || 'rank', highlight = opts.highlight || 'none', axes = a.axisCount, cats = a.treatments.length;
    if (['rank', 'treatment'].indexOf(variant) < 0) fail('Unknown plot variant');
    if (['none', 'frequency', 'metrics'].indexOf(highlight) < 0) fail('Unknown highlight mode');
    if (a.kind === 'topK' && (variant !== 'rank' || highlight === 'metrics')) fail('Top-k reductions support rank axes and none or frequency highlighting');
    var height = opts.height === undefined ? 300 : opts.height, gap = opts.gap === undefined ? 20 : opts.gap;
    var spacing = opts.axisSpacing === undefined ? 230 : opts.axisSpacing;
    if (!finite(height) || height <= 0 || !finite(gap) || gap < 0 || !finite(spacing) || spacing < 100) fail('Invalid plot dimensions');
    var barWidth = 12, left = 35, topY = 65, positions = [], lengths = [], selected = [], layers = [], axis, c, j;
    // Conservative sans-serif bounds without a DOM/font dependency. Preserve
    // full names by growing the canvas and axis spacing instead of clipping.
    function textWidth(s) {
      var width = 0;
      for (var i = 0; i < s.length; i++) width += /[MW@%\u0080-\uffff]/.test(s.charAt(i)) ? 12 : /[ilI.,' :;!|]/.test(s.charAt(i)) ? 5 : 8;
      return width + 4;
    }
    var labelWidth = 0;
    a.treatments.forEach(function (s) {
      labelWidth = Math.max(labelWidth, textWidth(s + (variant === 'rank' ? ' (group) 100.0%' : '')));
    });
    spacing = Math.max(spacing, labelWidth + barWidth + 110);
    if (highlight === 'frequency') selected = a.hierarchyFreq.slice(0, a.topHierarchies).map(function (h, i) {
      return { hierarchy: h.hierarchy, categoryIds: h.categoryIds, count: h.count, probability: h.probability, label: 'H' + (i + 1), fullLabel: 'H' + (i + 1) + ': ' + h.hierarchy.join(' > ') };
    });
    if (highlight === 'metrics') selected = a.metricHierarchies.filter(function (g) { return g.hierarchy && g.count; }).map(function (g, i) {
      return { hierarchy: g.hierarchy, count: g.count, probability: g.probability, label: g.label, shortLabel: 'M' + (i + 1), fullLabel: 'M' + (i + 1) + ' (' + g.label + '): ' + g.hierarchy.join(' > ') };
    });
    function category(h, ax) {
      if (variant === 'rank') return h.categoryIds ? h.categoryIds[ax] : a.treatments.indexOf(h.hierarchy[ax]);
      return h.hierarchy.indexOf(a.treatments[ax]);
    }
    for (axis = 0; axis < axes; axis++) {
      var ys = [], hs = [], cursor = topY, categoryCount = variant === 'rank' ? cats : axes;
      for (c = 0; c < categoryCount; c++) {
        var p = variant === 'rank' ? a.marginals[c][axis] : a.marginals[axis][c];
        ys.push(cursor); hs.push(p * height); if (p) cursor += p * height + gap;
      }
      positions.push(ys); lengths.push(hs);
    }
    for (axis = 0; axis < axes - 1; axis++) {
      var matrix = variant === 'rank' ? a.jointRankCounts[axis] : a.jointTreatCounts[axis];
      var residual = matrix.map(function (row) { return row.slice(); }), pieces = [];
      selected.forEach(function (h, i) {
        var from = category(h, axis), to = category(h, axis + 1);
        residual[from][to] -= h.count;
        pieces.push({ from: from, to: to, count: h.count, label: h.label, shortLabel: h.shortLabel, fullLabel: h.fullLabel, color: pathColor(i), selected: true });
      });
      residual.forEach(function (row, from) { row.forEach(function (count, to) { if (count > 0) pieces.push({ from: from, to: to, count: count, color: '#999999', selected: false }); }); });
      var usedLeft = zeros(matrix.length), usedRight = zeros(matrix.length);
      pieces.forEach(function (piece) {
        var thick = piece.count / a.sampleCount * height;
        piece.axis = axis; piece.p = piece.count / a.sampleCount;
        piece.y1 = positions[axis][piece.from] + usedLeft[piece.from];
        piece.y2 = positions[axis + 1][piece.to] + usedRight[piece.to];
        piece.thick = thick; usedLeft[piece.from] += thick; usedRight[piece.to] += thick; layers.push(piece);
      });
    }
    var polygons = [], ports = [], texts = [], labelBoxes = [], minY = 0, maxY = topY + height + Math.max(cats, axes) * gap;
    // Conservative text bounds keep short direct path labels clear of bar labels.
    for (axis = 0; axis < axes; axis++) {
      labelBoxes.push({ x: left + axis * spacing, y: 16, w: textWidth(variant === 'rank' ? 'Rank ' + (axis + 1) : a.treatments[axis]), h: 20 });
      for (c = 0; c < lengths[axis].length; c++) if (lengths[axis][c] > 0) {
        var barLabel = variant === 'rank' ? a.treatments[c] : 'Rank ' + (c + 1);
        if (a.kind === 'topK' && c === a.othersId) barLabel += ' (group)';
        barLabel += ' ' + (lengths[axis][c] / height * 100).toFixed(1) + '%';
        labelBoxes.push({ x: left + axis * spacing + barWidth + 3, y: positions[axis][c] + lengths[axis][c] / 2 - 14, w: textWidth(barLabel), h: 20 });
      }
    }
    function overlaps(box) {
      return labelBoxes.some(function (b) { return box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y; });
    }
    layers.forEach(function (piece) {
      var x1 = left + piece.axis * spacing + barWidth + 18, x2 = left + (piece.axis + 1) * spacing - 18;
      var y1 = piece.y1 + piece.thick / 2, y2 = piece.y2 + piece.thick / 2, dx = x2 - x1, dy = y2 - y1;
      // Vertical end extent is w / cos(theta), making perpendicular distance exactly w.
      var extent = piece.thick * Math.sqrt(dx * dx + dy * dy) / dx;
      var points = [[x1, y1 - extent / 2], [x2, y2 - extent / 2], [x2, y2 + extent / 2], [x1, y1 + extent / 2]];
      if (!points.every(function (pt) { return finite(pt[0]) && finite(pt[1]); })) fail('Plot dimensions exceed finite SVG geometry');
      points.forEach(function (pt) { minY = Math.min(minY, pt[1] - 10); maxY = Math.max(maxY, pt[1] + 10); });
      polygons.push('<polygon class="connector' + (piece.selected ? ' highlighted' : '') + '" data-axis="' + piece.axis + '" data-from="' + piece.from + '" data-to="' + piece.to + '" data-probability="' + piece.p + '" data-label="' + escape(piece.label || 'Joint') + '" points="' + points.map(function (pt) { return pt.join(','); }).join(' ') + '" fill="' + piece.color + '" fill-opacity="' + (piece.selected ? '0.72' : '0.2') + '"><title>' + escape((piece.fullLabel || 'Adjacent joint') + ' (' + (piece.p * 100).toFixed(2) + '%)') + '</title></polygon>');
      [0, 1].forEach(function (end) {
        ports.push('<rect class="port" data-axis="' + (piece.axis + end) + '" data-side="' + (end ? 'in' : 'out') + '" data-category="' + (end ? piece.to : piece.from) + '" data-probability="' + piece.p + '" x="' + (left + (piece.axis + end) * spacing + (end ? -4 : barWidth)) + '" y="' + (end ? piece.y2 : piece.y1) + '" width="4" height="' + piece.thick + '" fill="' + piece.color + '"/>');
      });
      if (piece.selected) {
        var textLabel = (piece.shortLabel || piece.label) + ' ' + (piece.p * 100).toFixed(2) + '%';
        var fractions = [0.5, 0.7, 0.3, 0.85, 0.15], box, lx, ly, anchorY, offset, step, f, found = false;
        for (step = 0; step <= selected.length * 2 + 4 && !found; step++) {
          offset = step ? Math.ceil(step / 2) * 22 * (step % 2 ? -1 : 1) : 0;
          for (f = 0; f < fractions.length; f++) {
            lx = x1 + dx * fractions[f]; anchorY = y1 + dy * fractions[f]; ly = anchorY + offset;
            box = { x: lx - textWidth(textLabel) / 2, y: ly - 14, w: textWidth(textLabel), h: 20 };
            if (box.x >= 0 && !overlaps(box)) { found = true; break; }
          }
        }
        if (!found) {
          lx = x1 + dx / 2; anchorY = (y1 + y2) / 2; ly = maxY + 25; offset = ly - anchorY;
          box = { x: lx - textWidth(textLabel) / 2, y: ly - 14, w: textWidth(textLabel), h: 20 };
        }
        labelBoxes.push(box); minY = Math.min(minY, box.y - 5); maxY = Math.max(maxY, box.y + box.h + 5);
        if (offset) texts.push('<line class="label-leader" x1="' + lx + '" y1="' + anchorY + '" x2="' + lx + '" y2="' + ly + '" stroke="#333333" stroke-width="1"/>');
        texts.push('<text class="path-label" x="' + lx + '" y="' + ly + '" text-anchor="middle" fill="#111111" stroke="#ffffff" stroke-width="3" paint-order="stroke">' + escape(textLabel) + '</text>');
      }
    });
    var bars = [];
    for (axis = 0; axis < axes; axis++) {
      var x = left + axis * spacing;
      bars.push('<g class="axis" data-axis="' + axis + '"><text x="' + x + '" y="30">' + escape(variant === 'rank' ? 'Rank ' + (axis + 1) : a.treatments[axis]) + '</text>');
      for (j = 0; j < lengths[axis].length; j++) if (lengths[axis][j] > 0) {
        var prob = lengths[axis][j] / height, label = variant === 'rank' ? a.treatments[j] : 'Rank ' + (j + 1);
        if (a.kind === 'topK' && j === a.othersId) label += ' (group)';
        bars.push('<rect class="bar" data-category="' + j + '" data-probability="' + prob + '" x="' + x + '" y="' + positions[axis][j] + '" width="' + barWidth + '" height="' + lengths[axis][j] + '" fill="#444444"/><text class="bar-label" x="' + (x + barWidth + 5) + '" y="' + (positions[axis][j] + lengths[axis][j] / 2) + '">' + escape(label + ' ' + (prob * 100).toFixed(1) + '%') + '</text>');
      }
      bars.push('</g>');
    }
    var foot = [], footWidth = 0;
    selected.forEach(function (h, i) {
      var text = h.fullLabel + ' (' + (h.probability * 100).toFixed(2) + '%)';
      footWidth = Math.max(footWidth, textWidth(text));
      foot.push('<text class="hierarchy-label" x="' + left + '" y="' + (maxY + 25 + i * 20) + '">' + escape(text) + '</text>');
    });
    var geometryNote = 'Ribbon width is measured perpendicular to its slope; vertical ends are not bar partitions.';
    var noteY = maxY + 25 + selected.length * 20;
    footWidth = Math.max(footWidth, textWidth(geometryNote));
    foot.push('<text class="geometry-note" x="' + left + '" y="' + noteY + '">' + geometryNote + '</text>');
    var warningsY = noteY + 20;
    (a.warnings || []).forEach(function (w, i) { footWidth = Math.max(footWidth, textWidth(w)); foot.push('<text x="' + left + '" y="' + (warningsY + i * 20) + '">' + escape(w) + '</text>'); });
    var width = Math.max(left + (axes - 1) * spacing + Math.max(250, labelWidth + 30), left + footWidth + 20), fullHeight = warningsY + (a.warnings || []).length * 20 + 25 - minY;
    if (!finite(width) || !finite(fullHeight)) fail('Plot dimensions exceed finite SVG geometry');
    var title = opts.title === undefined ? 'Joint treatment ranking distribution' : opts.title;
    var desc = 'Adjacent-axis joint probabilities. Bar heights and port partitions encode probability; inset ribbon perpendicular widths use the same scale. Measure ribbon width at right angles to its slope, not by its vertical end height. Ribbons are detached from the ports, are not stacked bar partitions, and can overlap or extend beyond ports. ' + a.sampleCount + ' posterior samples. ' + variant + ' axes. Highlight: ' + highlight + '. Monte Carlo error and treatment-effect uncertainty are not displayed.';
    return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + escape(title) + '" viewBox="0 ' + minY + ' ' + width + ' ' + fullHeight + '" data-plot-height="' + height + '" font-family="sans-serif" font-size="12"><title>' + escape(title) + '</title><desc>' + escape(desc) + '</desc>' + polygons.join('') + ports.join('') + bars.join('') + texts.join('') + foot.join('') + '</svg>';
  }
  function tableHTML(a) {
    var h = '<table><caption>Joint ranking distribution: ' + a.sampleCount + ' samples</caption><thead><tr><th scope="col">Treatment</th>';
    indices(a.axisCount).forEach(function (r) { h += '<th scope="col">Rank ' + (r + 1) + '</th>'; });
    var metrics = a.kind === 'topK' ? [] : ['sucra', 'pbv', 'ev', 'meanRank', 'medianRank'];
    metrics.forEach(function (m) { h += '<th scope="col">' + m + '</th>'; }); h += '</tr></thead><tbody>';
    a.treatments.forEach(function (s, i) { h += '<tr><th scope="row">' + escape(s + (a.kind === 'topK' && i === a.othersId ? ' (group)' : '')) + '</th>'; a.marginals[i].forEach(function (p) { h += '<td>' + p + '</td>'; }); metrics.forEach(function (m) { h += '<td>' + a[m][i] + '</td>'; }); h += '</tr>'; });
    h += '</tbody></table><table><caption>Complete hierarchy counts</caption><thead><tr><th scope="col">Hierarchy</th><th scope="col">Count</th><th scope="col">Probability</th><th scope="col">Hierarchy level</th></tr></thead><tbody>';
    a.hierarchyFreq.forEach(function (f) { h += '<tr><th scope="row">' + escape(f.hierarchy.map(function (s, i) { return s + (f.categoryIds && f.categoryIds[i] === a.othersId ? ' (group)' : ''); }).join(' > ')) + '</th><td>' + f.count + '</td><td>' + f.probability + '</td><td>' + escape(f.level) + '</td></tr>'; });
    h += '</tbody></table>';
    ['jointRank', 'jointTreat'].forEach(function (key) {
      if (!a[key]) return;
      h += '<table><caption>' + (key === 'jointRank' ? 'Rank axes' : 'Treatment axes') + ': adjacent joint probabilities</caption><thead><tr><th scope="col">Axis pair</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Probability</th></tr></thead><tbody>';
      a[key].forEach(function (m, ax) { m.forEach(function (row, i) { row.forEach(function (p, j) {
        h += '<tr><td>' + escape(key === 'jointRank' ? 'Rank ' + (ax + 1) + ' / ' + (ax + 2) : a.treatments[ax] + ' / ' + a.treatments[ax + 1]) + '</td><td>' + escape(key === 'jointRank' ? a.treatments[i] + (i === a.othersId ? ' (group)' : '') : 'Rank ' + (i + 1)) + '</td><td>' + escape(key === 'jointRank' ? a.treatments[j] + (j === a.othersId ? ' (group)' : '') : 'Rank ' + (j + 1)) + '</td><td>' + p + '</td></tr>';
      }); }); }); h += '</tbody></table>';
    });
    return h;
  }
  return { analyse: analyse, render: render, tableHTML: tableHTML };
}));
