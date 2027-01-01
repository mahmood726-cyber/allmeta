/* Clean-room structural profile from Shi et al., arXiv:2612.12982 (2026),
 * sections 3.2-3.9. Decisions and validation: validation/nma-network-structure/.
 * No outcome inference. ES5 UMD; no runtime dependencies. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof define === 'function' && define.amd) define([], factory);
  else root.AlmNmaNetworkStructure = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function fail(message) { throw new RangeError(message); }
  function label(value, name) {
    if (typeof value !== 'string' || !value.trim()) fail(name + ' must be a non-empty string');
    return value;
  }
  function list(value, name) {
    if (!Array.isArray(value) || !value.length) fail(name + ' must be a non-empty array');
  }
  function zeros(n) {
    var a = [], i;
    for (i = 0; i < n; i++) a.push(0);
    return a;
  }
  function mean(a) {
    return a.reduce(function (s, v) { return s + v; }, 0) / a.length;
  }
  function correlation(x, y) {
    if (!x.length) return null;
    var mx = mean(x), my = mean(y), xx = 0, yy = 0, xy = 0, i, a, b;
    for (i = 0; i < x.length; i++) {
      a = x[i] - mx; b = y[i] - my;
      xx += a * a; yy += b * b; xy += a * b;
    }
    if (xx === 0 || yy === 0) return null;
    return Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)));
  }

  function analyse(trials, opts) {
    list(trials, 'trials');
    if (opts !== undefined && (!opts || typeof opts !== 'object' ||
        Array.isArray(opts) || Object.keys(opts).length)) fail('opts must be an empty object when supplied');
    var studies = Object.create(null), names = Object.create(null);
    var clean = [], i, j, k, t, seen;
    // Indexed loops deliberately validate sparse arrays too.
    for (i = 0; i < trials.length; i++) {
      t = trials[i];
      if (!t || typeof t !== 'object') fail('each trial must be an object');
      label(t.study, 'study');
      if (studies[t.study]) fail('study must be unique in trials: ' + t.study);
      studies[t.study] = true;
      list(t.treatments, 'treatments');
      seen = Object.create(null);
      var arms = [];
      for (j = 0; j < t.treatments.length; j++) {
        var name = label(t.treatments[j], 'treatment');
        if (seen[name]) fail('a treatment appears twice in study: ' + t.study);
        seen[name] = true; names[name] = true; arms.push(name);
      }
      clean.push({ study: t.study, treatments: arms.sort() });
    }
    clean.sort(function (a, b) { return a.study < b.study ? -1 : a.study > b.study ? 1 : 0; });
    var treatments = Object.keys(names).sort(), n = treatments.length, m = clean.length;
    var index = Object.create(null), weights = [], neighbours = [];
    var degree = zeros(n), weighted = zeros(n), treatmentDegree = zeros(n), trialDegree = [];
    var s = 0, single = 0, contrasts = 0, designContrasts = 0, designs = Object.create(null);
    for (i = 0; i < n; i++) {
      index[treatments[i]] = i; weights.push(zeros(n)); neighbours.push([]);
    }
    clean.forEach(function (trial) {
      var ids = trial.treatments.map(function (name) { return index[name]; });
      trialDegree.push(ids.length); s += ids.length; contrasts += ids.length - 1;
      // Sorted treatment sets identify designs; JSON preserves label boundaries.
      var design = JSON.stringify(trial.treatments);
      if (!designs[design]) {
        designs[design] = true; designContrasts += ids.length - 1;
      }
      if (ids.length === 1) single++;
      ids.forEach(function (id) { treatmentDegree[id]++; });
      for (var a = 0; a < ids.length; a++) {
        for (var b = a + 1; b < ids.length; b++) {
          weights[ids[a]][ids[b]]++; weights[ids[b]][ids[a]]++;
        }
      }
    });
    var edges = [], histogram = Object.create(null);
    for (i = 0; i < n; i++) {
      for (j = i + 1; j < n; j++) {
        var w = weights[i][j];
        if (!w) continue;
        edges.push({ t1: treatments[i], t2: treatments[j], multiplicity: w });
        neighbours[i].push(j); neighbours[j].push(i); degree[i]++; degree[j]++;
        weighted[i] += w; weighted[j] += w;
        histogram[w] = (histogram[w] || 0) + 1;
      }
    }
    var e = edges.length, multiplicityDistribution = Object.keys(histogram).map(function (key) {
      return { multiplicity: +key, count: histogram[key], proportion: histogram[key] / e };
    }).sort(function (a, b) { return a.multiplicity - b.multiplicity; });
    var endpoint1 = [], endpoint2 = [], armTrial = [], armTreatment = [];
    edges.forEach(function (edge) {
      var a = degree[index[edge.t1]], b = degree[index[edge.t2]];
      endpoint1.push(a, b); endpoint2.push(b, a);
    });
    clean.forEach(function (trial, id) {
      trial.treatments.forEach(function (name) {
        armTrial.push(trialDegree[id]); armTreatment.push(treatmentDegree[index[name]]);
      });
    });
    var triangles = 0, triples = 0;
    for (i = 0; i < n; i++) {
      triples += degree[i] * (degree[i] - 1) / 2;
      for (j = i + 1; j < n; j++) {
        if (!weights[i][j]) continue;
        for (k = j + 1; k < n; k++) {
          if (weights[i][k] && weights[j][k]) triangles++;
        }
      }
    }
    var distances = [], visited = zeros(n), components = 0, distanceSum = 0;
    for (i = 0; i < n; i++) {
      var dist = [], queue = [i], head = 0;
      for (j = 0; j < n; j++) dist.push(null);
      dist[i] = 0;
      if (!visited[i]) components++;
      while (head < queue.length) {
        var current = queue[head++]; visited[current] = 1;
        for (j = 0; j < neighbours[current].length; j++) {
          var next = neighbours[current][j];
          if (dist[next] === null) { dist[next] = dist[current] + 1; queue.push(next); }
        }
      }
      for (j = i + 1; j < n; j++) if (dist[j] !== null) distanceSum += dist[j];
      distances.push(dist);
    }
    var connected = components === 1, cycle = e > n - components;
    var star = connected && n >= 2 && !cycle && degree.indexOf(n - 1) !== -1;
    var shape = cycle ? 'looped' : connected ? (star ? 'star' : 'tree') : null;
    var kbar = mean(weighted), h2 = 0, correction = 0;
    // Compensated sum keeps many small leaf contributions beside a large hub
    // contribution from accumulating rounding error (and label-order drift).
    for (i = 0; i < n; i++) {
      var term = Math.pow(weighted[i] - kbar, 2) - correction;
      var total = h2 + term;
      correction = (total - h2) - term;
      h2 = total;
    }
    h2 /= n;
    var uniNotes = {}, biNotes = {}, summaryNotes = {}, warnings = [];
    var uniAssort = correlation(endpoint1, endpoint2), biAssort = correlation(armTrial, armTreatment);
    if (n < 2) uniNotes.density = 'Fewer than two treatments: no possible treatment pair.';
    if (kbar === 0) uniNotes.normalisedDegreeIrregularity = 'Mean weighted degree is zero.';
    if (uniAssort === null) uniNotes.assortativity = 'No edges or zero variance in endpoint degrees.';
    if (biAssort === null) biNotes.assortativity = 'Zero variance in trial or treatment degrees at arm endpoints.';
    if (!triples) uniNotes.clustering = 'No connected triples.';
    if (!connected || n < 2) uniNotes.averagePathLength = !connected ?
      'The unipartite graph is disconnected.' : 'Fewer than two treatments: no treatment pairs.';
    if (!connected) {
      warnings.push('The unipartite graph is disconnected (' + components + ' components); APL, inconsistency df and trial contrast df are null.');
      uniNotes.distances = 'Null distance entries denote unreachable treatment pairs.';
      summaryNotes.inconsistencyDf = 'The distinct-design inconsistency df is defined here only for connected networks.';
      summaryNotes.trialContrastDf = 'The trial-level contrast df is defined here only for connected networks.';
    }
    if (shape === null) summaryNotes.shape = 'A disconnected acyclic graph is a forest, outside the three shape classes.';
    if (single) warnings.push(single + ' single-arm trial(s) contribute bipartite edges but no direct comparisons; single-arm designs contribute 0 to the distinct-design contrast sum.');
    summaryNotes.inconsistencyDfDefinition = 'White et al. as defined in section 3.2.1: sum over distinct designs d of (n_d - 1) - (N - 1). A design is a treatment set, counted once regardless of trial repetitions or treatment order; single-arm designs contribute 0 to the sum.';
    summaryNotes.trialContrastDfDefinition = 'Trial-level contrast count: sum over trials of (arms - 1) - (N - 1). Repeated designs are counted once per trial, so this is not the design-based inconsistency df; single-arm trials contribute 0 to the sum.';
    return {
      unipartite: {
        treatments: treatments, edges: edges, degrees: degree, weightedDegrees: weighted,
        meanWeightedDegree: kbar, degreeIrregularity: h2,
        normalisedDegreeIrregularity: kbar === 0 ? null : h2 / (kbar * kbar),
        density: n < 2 ? null : 2 * e / (n * (n - 1)), assortativity: uniAssort,
        endpointDegrees: { first: endpoint1, second: endpoint2 },
        triangles: triangles, connectedTriples: triples, clustering: triples ? 3 * triangles / triples : null,
        distances: distances, averagePathLength: connected && n > 1 ? 2 * distanceSum / (n * (n - 1)) : null,
        multiplicityDistribution: multiplicityDistribution, notes: uniNotes
      },
      bipartite: {
        studies: clean.map(function (trial) { return trial.study; }), treatments: treatments.slice(),
        trialDegrees: trialDegree, treatmentDegrees: treatmentDegree,
        armDegrees: { trial: armTrial, treatment: armTreatment },
        density: s / (m * n), assortativity: biAssort, notes: biNotes
      },
      summary: { trials: m, treatments: n, arms: s, distinctComparisons: e,
        components: components, connected: connected, hasCycle: cycle, shape: shape,
        independentContrasts: contrasts, inconsistencyDf: connected ? designContrasts - (n - 1) : null,
        trialContrastDf: connected ? contrasts - (n - 1) : null,
        singleArmTrials: single, notes: summaryNotes },
      warnings: warnings
    };
  }

  function fromContrastRows(rows) {
    list(rows, 'rows');
    var groups = Object.create(null), i, row;
    for (i = 0; i < rows.length; i++) {
      row = rows[i];
      if (!row || typeof row !== 'object') fail('each contrast row must be an object');
      var study = label(row.study, 'study'), a = label(row.t1, 't1'), b = label(row.t2, 't2');
      if (a === b) fail('a contrast must contain two different treatments');
      if (!groups[study]) groups[study] = { names: Object.create(null), pairs: Object.create(null), count: 0 };
      var group = groups[study], pair = JSON.stringify([a, b].sort());
      if (group.pairs[pair]) fail('duplicate comparison within study: ' + study);
      group.names[a] = true; group.names[b] = true; group.pairs[pair] = true; group.count++;
    }
    var warnings = [], trials = Object.keys(groups).sort().map(function (study) {
      var group = groups[study], treatments = Object.keys(group.names).sort(), n = treatments.length;
      if (group.count < n * (n - 1) / 2) warnings.push('Study ' + study + ': incomplete pair coverage; treating the union as one multi-arm trial implies all pairs.');
      return { study: study, treatments: treatments };
    });
    return { trials: trials, warnings: warnings };
  }
  return { analyse: analyse, fromContrastRows: fromContrastRows };
}));
