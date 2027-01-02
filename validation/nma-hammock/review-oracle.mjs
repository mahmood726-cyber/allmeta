// Independent adversarial oracle. Synthetic inputs only; no original fixtures,
// module helpers, R oracle, paper, or author implementation are used here.
import assert from 'node:assert/strict';

const metrics = ['Median', 'EV', 'SUCRA', 'Mean', 'PBV'];
const names = ['__proto__', 'constructor', '<script>', '&', '"quoted"', "'single'",
  ...Array.from({length: 6}, (_, i) => `Treatment ${i + 7} with a very long descriptive name WWWWWWWWWWWW`)];
const twelve = Array.from({length: 73}, (_, s) => Array.from({length: 12}, (_, t) =>
  t === 0 ? 0 : ((s * (t + 3) + s * s + t * t) % 29) - 14));
export const fixtures = [
  {id: 'two-one-tied', samples: [[0, 0]], names: ['__proto__', 'constructor'], lower: true},
  {id: 'two-higher-ties', samples: [[0, 3], [0, -7], [0, 0], [0, 3], [0, -2], [0, 0]], names: ['&', '<script>'], lower: false},
  {id: 'twelve-lower', samples: twelve, names, lower: true},
  {id: 'twelve-higher', samples: twelve, names, lower: false},
  {id: 'twelve-one', samples: [twelve[19]], names, lower: false},
  {id: 'exact-ties', samples: [[0, 2, 2, -1], [0, 0, 0, 0], [0, -3, -3, 4], [0, 2, -3, 2], [0, 0, 0, 0]], names: names.slice(0, 4), lower: true},
  {id: 'cancellation', samples: [[0, Number.MAX_VALUE, 0], [0, 1, 0.25], [0, -Number.MAX_VALUE, 0.5]], names: ['Reference', 'Cancellation', 'Comparator'], lower: false, ev: [0, 1 / 3, 0.25]},
  {id: 'cancellation-underflow', samples: [[0, Number.MAX_VALUE], [0, 1e-200], [0, -Number.MAX_VALUE]], names: ['Reference', 'Tiny residual'], lower: true, ev: [0, 1e-200 / 3]},
  {id: 'extreme-same-sign', samples: [[0, Number.MAX_VALUE, Number.MIN_VALUE], [0, Number.MAX_VALUE, Number.MIN_VALUE]], names: ['Reference', 'Maximum', 'Subnormal'], lower: true, ev: [0, Number.MAX_VALUE, Number.MIN_VALUE]}
];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b), n = values.length;
  return (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2;
}
function frequencies(rows, n) {
  const unique = [...new Set(rows.map(row => JSON.stringify(row)))].map(key => JSON.parse(key));
  return unique.map(ids => ({ids, count: rows.filter(row => row.every((v, i) => v === ids[i])).length}))
    .sort((a, b) => b.count - a.count || a.ids.reduce((d, v, i) => d || v - b.ids[i], 0))
    .map((h, i) => ({...h, probability: h.count / n, level: i < 5 ? i + 1 : '>5'}));
}
function summaries(rows, input, ev, lower) {
  const n = rows.length, t = input.length;
  const ranks = rows.map(row => input.map((_, j) => row.indexOf(j) + 1));
  const mean = input.map((_, j) => ranks.reduce((v, row) => v + row[j], 0) / n);
  const order = input.map((_, i) => i).sort((a, b) => mean[a] - mean[b] || a - b);
  const treatments = order.map(i => input[i]);
  const count = order.map(id => input.map((_, r) => ranks.filter(row => row[id] === r + 1).length));
  const med = input.map((_, j) => median(ranks.map(row => row[j])));
  const probability = count.map(row => row.map(c => c / n));
  // SUCRA is independently integrated from the cumulative rank distribution.
  const sucra = probability.map(row => row.slice(0, -1).reduce((s, _, r) => s + row.slice(0, r + 1).reduce((a, b) => a + b, 0), 0) / (t - 1));
  const jointRankCounts = Array.from({length: t - 1}, (_, r) => order.map(a => order.map(b => rows.filter(row => row[r] === a && row[r + 1] === b).length)));
  const jointTreatCounts = Array.from({length: t - 1}, (_, j) => input.map((_, r) => input.map((_, s) => ranks.filter(row => row[order[j]] === r + 1 && row[order[j + 1]] === s + 1).length)));
  const freq = frequencies(rows, n);
  const hierarchyFreq = freq.map(({ids, ...h}) => ({...h, hierarchy: ids.map(i => input[i])}));
  const metricOrders = Object.fromEntries(metrics.map(metric => [metric, input.map((_, i) => i).sort((a, b) => {
    if (metric === 'EV') return (lower ? 1 : -1) * (ev[a] - ev[b]) || a - b;
    if (metric === 'Median') return med[a] - med[b] || mean[a] - mean[b] || a - b;
    if (metric === 'PBV') {
      for (let r = 1; r <= t; r++) {
        const d = ranks.filter(row => row[b] === r).length - ranks.filter(row => row[a] === r).length;
        if (d) return d;
      }
      return a - b;
    }
    return mean[a] - mean[b] || a - b;
  })]));
  const groups = [];
  for (const metric of metrics) {
    const hierarchy = metricOrders[metric].map(i => input[i]);
    const match = groups.find(g => JSON.stringify(g.hierarchy) === JSON.stringify(hierarchy));
    if (match) { match.names.push(metric); match.label = match.names.join('/'); }
    else { const c = hierarchyFreq.find(h => JSON.stringify(h.hierarchy) === JSON.stringify(hierarchy))?.count || 0;
      groups.push({names: [metric], label: metric, hierarchy, count: c, probability: c / n}); }
  }
  groups.sort((a, b) => b.count - a.count || metrics.indexOf(a.names[0]) - metrics.indexOf(b.names[0]));
  const remaining = n - groups.reduce((s, g) => s + g.count, 0);
  groups.push({names: [], label: 'Others', hierarchy: null, count: remaining, probability: remaining / n});
  const cubeProb = cube => cube.map(m => m.map(row => row.map(c => c / n)));
  return {expected: {treatments, inputTreatments: input, sampleCount: n, axisCount: t,
    marginalCounts: count, marginals: probability, jointRankCounts, jointTreatCounts,
    jointRank: cubeProb(jointRankCounts), jointTreat: cubeProb(jointTreatCounts),
    meanRank: order.map(i => mean[i]), medianRank: order.map(i => med[i]), sucra,
    pbv: count.map(row => row[0] / n), ev: order.map(i => ev[i]), hierarchyFreq,
    distinctHierarchies: freq.length, metricHierarchies: groups,
    hierarchyLevels: [1, 2, 3, 4, 5, '>5'].map(level => {const c = freq.filter(h => h.level === level).reduce((s, h) => s + h.count, 0); return {level, count: c, probability: c / n};})}, rows, metricOrders};
}
export function derive(f) {
  // Rank each treatment using pairwise indicators, without sorting effect rows.
  const rows = f.samples.map(row => {
    const ranks = row.map((v, j) => 1 + row.filter((w, k) => (f.lower ? w < v : w > v) || (w === v && k < j)).length);
    return row.map((_, r) => ranks.indexOf(r + 1));
  });
  const ev = f.ev || f.names.map((_, j) => f.samples.reduce((sum, row) => sum + row[j], 0) / f.samples.length);
  return {...summaries(rows, f.names, ev, f.lower), ev};
}
export function check(actual, expected, path = '', report = {numbers: 0}) {
  if (typeof expected === 'number') {
    // Relative tolerance also detects a lost tiny nonzero cancellation residual.
    const tolerance = Math.max(Number.MIN_VALUE, Math.abs(expected) * 2e-13);
    assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${path}: ${actual} != ${expected}`); report.numbers++;
  } else if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length, path); expected.forEach((v, i) => check(actual[i], v, `${path}[${i}]`, report));
  } else if (expected && typeof expected === 'object') {
    for (const [key, value] of Object.entries(expected)) check(actual[key], value, `${path}.${key}`, report);
  } else assert.equal(actual, expected, path);
  return report;
}
export function verify(H, f) {
  const oracle = derive(f), a = H.analyse(f.samples, {treatments: f.names, lowerIsBetter: f.lower, reference: 0, returnMatrices: true});
  const report = check(a, oracle.expected, f.id);
  check(a.treatmentMatrix, oracle.rows.map(row => row.map(i => f.names[i])), `${f.id}.matrix`, report);
  for (const metric of metrics) for (const k of [...new Set([1, Math.floor(f.names.length / 2), f.names.length - 1])]) {
    const keep = oracle.expected.treatments.filter(name => oracle.metricOrders[metric].slice(0, k).includes(f.names.indexOf(name)));
    const rows = oracle.rows.map(row => row.map(i => keep.includes(f.names[i]) ? keep.indexOf(f.names[i]) : k));
    const freq = frequencies(rows, rows.length), t = f.names.length;
    const counts = Array.from({length: k + 1}, (_, i) => Array.from({length: t}, (_, r) => rows.filter(row => row[r] === i).length));
    const joints = Array.from({length: t - 1}, (_, r) => counts.map((_, i) => counts.map((_, j) => rows.filter(row => row[r] === i && row[r + 1] === j).length)));
    check(a.topK({k, metric}), {treatments: [...keep, 'Others'], marginalCounts: counts,
      marginals: counts.map(row => row.map(c => c / rows.length)), jointRankCounts: joints,
      jointRank: joints.map(m => m.map(row => row.map(c => c / rows.length))),
      hierarchyFreq: freq.map(({ids, ...h}) => ({...h, categoryIds: ids, hierarchy: ids.map(i => [...keep, 'Others'][i])}))}, `${f.id}.topK.${metric}.${k}`, report);
  }
  for (const retained of [f.names.filter((_, i) => i === 0 || i % 2 === 1), f.names.slice(-2), f.names]) {
    const rows = oracle.rows.map(row => row.filter(i => retained.includes(f.names[i])).map(i => retained.indexOf(f.names[i])));
    const sub = summaries(rows, retained, retained.map(name => oracle.ev[f.names.indexOf(name)]), f.lower);
    check(a.subset([...retained].reverse()), sub.expected, `${f.id}.subset`, report);
  }
  return report;
}
