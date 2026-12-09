/* Dataset rates plot: stage-specific sample sizes and event counts, drawn as grouped bars per stage
 * (laid out like the rates plot of rpact::plot.Dataset). Bar heights are the user's counts; no statistic
 * is computed. The layout has NOT been compared with rpact output. This module does not change the
 * boundary/simulation engine or its state.
 */
(function (root) {
  'use strict';
  var HEADER = 'stage,group,n,events';
  var EXAMPLE = HEADER + '\n1,1,8,3\n1,2,11,8\n2,1,10,5\n2,2,13,10\n3,1,9,5\n3,2,12,12\n4,1,11,6\n4,2,13,12';
  function integer(raw, name, line, low, high) {
    var value = raw.trim(), n = Number(value), at = 'CSV line ' + line + ', ' + name + ': ';
    if (!/^[+]?\d+(?:\.0*)?(?:[eE][+]?\d+)?$/.test(value) || !Number.isSafeInteger(n))
      throw new Error(at + 'enter a finite whole number using a decimal point.');
    if (n < low || n > high) throw new Error(at + 'must be from ' + low + ' to ' + high + '.');
    return n;
  }
  function parse(text) {
    if (typeof text !== 'string') throw new Error('Provide CSV text.');
    if (text.length > 65536) throw new Error('Dataset CSV is too large (maximum 64 KiB).');
    var lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
    while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
    var header = (lines.shift() || '').trim();
    if (/mean|stDev|\bsd\b/i.test(header)) throw new Error('Means datasets are not supported by this panel; it plots rates (stage, group, n, events) only.');
    if (/logRank|survival/i.test(header)) throw new Error('Survival datasets are not supported by this panel; it plots rates (stage, group, n, events) only.');
    if (header !== HEADER) throw new Error('CSV line 1: expected header ' + HEADER + '.');
    if (!lines.length) throw new Error('CSV line 2: provide at least one stage/group row.');
    if (lines.length > 400) throw new Error('Use at most 20 stages and 20 groups (400 rows).');
    var keys = new Set(), observedStages = new Set(), observedGroups = new Set(), maxStage = 0, maxGroup = 0;
    var rows = lines.map(function (line, i) {
      var cells = line.split(','), at = i + 2;
      if (cells.length !== 4) throw new Error('CSV line ' + at + ': expected four comma-separated cells. Use decimal points; quoted cells are not supported.');
      var stage = integer(cells[0], 'stage', at, 1, 20);
      var group = integer(cells[1], 'group', at, 1, 20);
      var missingN = cells[2].trim() === 'NA', missingEvents = cells[3].trim() === 'NA';
      if (missingN !== missingEvents) throw new Error('CSV line ' + at + ', n/events: an absent row must have NA in both count cells.');
      var n = missingN ? null : integer(cells[2], 'n', at, 1, 1000000000);
      var events = missingEvents ? null : integer(cells[3], 'events', at, 0, 1000000000);
      if (events > n) throw new Error('CSV line ' + at + ', events: must not exceed sample size n.');
      var key = stage + ':' + group;
      if (keys.has(key)) throw new Error('CSV line ' + at + ': duplicate stage ' + stage + ', group ' + group + '.');
      keys.add(key); maxStage = Math.max(maxStage, stage); maxGroup = Math.max(maxGroup, group);
      if (n !== null) { observedStages.add(stage); observedGroups.add(group); }
      return { stage: stage, group: group, sampleSize: n, events: events };
    });
    for (var s = 1; s <= maxStage; s++) for (var g = 1; g <= maxGroup; g++) {
      if (!keys.has(s + ':' + g)) throw new Error('Missing stage ' + s + ', group ' + g + ': provide every stage/group row, starting at 1.');
    }
    if (maxGroup < 3 && rows.some(function (r) { return r.sampleSize === null; }))
      throw new Error('Explicit NA counts are supported for three or more groups in this draft.');
    for (var stage = 1; stage <= maxStage; stage++) if (!observedStages.has(stage))
      throw new Error('Stage ' + stage + ': provide at least one observed sample-size/event pair.');
    for (var group = 1; group <= maxGroup; group++) if (!observedGroups.has(group))
      throw new Error('Group ' + group + ': provide at least one observed sample-size/event pair.');
    rows.sort(function (a, b) { return a.stage - b.stage || a.group - b.group; });
    return { kind: 'rates', stages: maxStage, groups: maxGroup, rows: rows };
  }
  function compute(text) {
    var model = parse(text), width = 0.9 / model.groups;
    model.rows.forEach(function (r) {
      r.x = r.stage + (r.group - (model.groups + 1) / 2) * width;
      r.xmin = r.x - width / 2; r.xmax = r.x + width / 2;
    });
    return model;
  }
  function buildR(text) {
    var m = parse(text), args = [];
    function rValue(v) { return v === null ? 'NA' : String(v); }
    for (var g = 1; g <= m.groups; g++) {
      var rows = m.rows.filter(function (r) { return r.group === g; }), suffix = m.groups === 1 ? '' : String(g);
      args.push('n' + suffix + ' = c(' + rows.map(function (r) { return rValue(r.sampleSize); }).join(', ') + ')');
      args.push('events' + suffix + ' = c(' + rows.map(function (r) { return rValue(r.events); }).join(', ') + ')');
    }
    return [
      '# Dataset rates plot from supplied stage summaries; no page output is read.',
      '# Draws the same counts with rpact::plot. This reproduces the plot in R; it is not a parity check.',
      'if (!requireNamespace("rpact", quietly = TRUE)) stop("rpact is not installed; install it in R first")',
      'if (!requireNamespace("ggplot2", quietly = TRUE)) stop("ggplot2 is not installed; install it in R first")',
      'cat(R.version.string, "; rpact ", as.character(packageVersion("rpact")), "\\n", sep = "")',
      'dataset <- rpact::getDataset(' + args.join(',\n    ') + ')',
      'print(as.data.frame(dataset))',
      'p <- plot(dataset, main = "Dataset", xlab = "Stage", ylab = "Count")',
      'print(p)',
      '# Rscript opens its default PDF device when no interactive device is available.',
      ''
    ].join('\n');
  }
  function render(doc, model, svg, tbody) {
    svg.textContent = ''; tbody.textContent = '';
    var width = Math.max(640, model.stages * Math.max(80, model.groups * 28)), height = 340;
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('style', 'color:var(--ink);min-width:' + width + 'px');
    var max = Math.max.apply(null, model.rows.map(function (r) { return r.sampleSize; }));
    function x(v) { return 70 + (v - 0.5) / model.stages * (width - 95); }
    function y(v) { return 270 - v / max * 225; }
    function add(tag, attrs, text, parent) {
      var el = doc.createElementNS('http://www.w3.org/2000/svg', tag);
      Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
      if (text !== undefined) el.textContent = text;
      (parent || svg).appendChild(el); return el;
    }
    add('title', {id:'dataset-plot-title'}, 'Dataset rates: sample sizes and events by stage and group');
    add('desc', {id:'dataset-plot-desc'}, 'Stage-specific counts, not cumulative counts. Outline bars show sample sizes; solid bars show events. Group numbers appear below each bar. NA marks an absent count pair and its empty slot, not zero events. Exact values are in the table following the plot.');
    add('text', {x:width / 2,y:22,'text-anchor':'middle',fill:'currentColor'}, 'Dataset');
    add('text', {x:12,y:22,fill:'currentColor'}, 'Count');
    [0,0.25,0.5,0.75,1].forEach(function (fraction) {
      var value = max * fraction;
      add('line', {x1:70,x2:width - 25,y1:y(value),y2:y(value),stroke:'var(--grid)'});
      add('text', {x:64,y:y(value) + 4,'text-anchor':'end',fill:'currentColor','font-size':11}, String(value));
    });
    model.rows.forEach(function (r) {
      var color = r.group === 1 ? 'var(--accent)' : 'var(--warn)';
      function bar(value, kind) {
        var el = add('rect', {x:x(r.xmin),y:y(value),width:x(r.xmax) - x(r.xmin),height:y(0) - y(value),
          fill:color,'fill-opacity':kind === 'sampleSize' ? 0.4 : 1,stroke:'currentColor',
          'stroke-dasharray':kind === 'sampleSize' ? '4 2' : 'none',
          'data-kind':kind,'data-value':value,'data-stage':r.stage,'data-group':r.group});
        add('title', {}, 'Stage ' + r.stage + ', group ' + r.group + ', ' + (kind === 'sampleSize' ? 'sample size' : 'events') + ': ' + value, el);
      }
      if (r.sampleSize === null) {
        add('line', {x1:x(r.xmin),x2:x(r.xmax),y1:274,y2:274,stroke:'currentColor',
          'stroke-dasharray':'2 2','data-kind':'missing','data-stage':r.stage,'data-group':r.group});
        add('text', {x:x(r.x),y:263,'text-anchor':'middle',fill:'currentColor','font-size':10}, 'NA');
      } else { bar(r.sampleSize, 'sampleSize'); bar(r.events, 'events'); }
      add('text', {x:x(r.x),y:286,'text-anchor':'middle',fill:'currentColor','font-size':10}, 'G' + r.group);
      var tr = doc.createElement('tr');
      [r.stage,r.group,r.sampleSize,r.events].forEach(function (v) { var td = doc.createElement('td'); td.textContent = v === null ? 'NA' : String(v); tr.appendChild(td); });
      tbody.appendChild(tr);
    });
    for (var s = 1; s <= model.stages; s++) add('text', {x:x(s),y:307,'text-anchor':'middle',fill:'currentColor','font-size':12}, String(s));
    add('text', {x:width / 2,y:330,'text-anchor':'middle',fill:'currentColor'}, 'Stage');
  }
  function bind(doc) {
    var el = function (id) { return doc.getElementById(id); }, input = el('dataset-data');
    if (!input) return;
    var savedText = null;
    function status(s) { el('dataset-status').textContent = s; }
    function withdraw() {
      savedText = null; el('dataset-results').hidden = true;
      el('dataset-plot').textContent = ''; el('dataset-table-body').textContent = '';
      el('dataset-rscript').disabled = true;
    }
    function edited() { withdraw(); input.setAttribute('aria-invalid','false'); status('Dataset changed. Plot the dataset to show current counts.'); }
    ['input','change'].forEach(function (event) { input.addEventListener(event, edited); });
    el('dataset-example').addEventListener('click', function () { input.value = EXAMPLE; edited(); input.focus(); });
    el('dataset-run').addEventListener('click', function () {
      withdraw();
      try {
        var model = compute(input.value);
        render(doc, model, el('dataset-plot'), el('dataset-table-body'));
        savedText = input.value; el('dataset-results').hidden = false; el('dataset-rscript').disabled = false;
        input.setAttribute('aria-invalid','false'); status('Plotted ' + model.rows.length + ' stage/group rows. Sample-size and event counts are listed in the table.');
      } catch (e) { withdraw(); input.setAttribute('aria-invalid','true'); status(e.message); }
    });
    el('dataset-rscript').addEventListener('click', function () {
      try {
        if (savedText === null || savedText !== input.value) { withdraw(); throw new Error('Plot a valid dataset before downloading its R script.'); }
        var script = buildR(savedText), url = root.URL.createObjectURL(new root.Blob([script], {type:'text/x-r;charset=utf-8'}));
        var a = doc.createElement('a'); a.href = url; a.download = 'gsdesign-dataset-plot.R'; doc.body.appendChild(a); a.click();
        root.setTimeout(function () { doc.body.removeChild(a); root.URL.revokeObjectURL(url); }, 0);
        status('Dataset R script downloaded. Run it in R with rpact and ggplot2 installed; the script installs nothing.');
      } catch (e) { status(e.message); }
    });
    withdraw();
  }
  var api = {compute:compute,buildR:buildR,render:render,bind:bind,example:EXAMPLE};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.GSDDatasetPlot = api;
  if (root.document) bind(root.document);
})(typeof window !== 'undefined' ? window : globalThis);
