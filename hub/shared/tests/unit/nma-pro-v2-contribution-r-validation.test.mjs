// NMA Pro (nma-pro-v2) evidence-contribution table vs netmeta::netcontrib
//   nma-pro-v2-contribution-r-validation.R -> .json  (R 4.5.1 / netmeta 3.4.0: netcontrib "randomwalk" and "shortestpath", common effect)
// The page's table is NOT netcontrib: it sums the absolute GLS study weights per direct comparison and scales each contrast to 100 %.
//   - on a star network (every study compares a treatment with the reference) the two coincide;
//   - on networks with indirect paths they differ, by up to 28 percentage points of a single cell (mean 1 to 5) in the 11 networks here.
// So the page names its method for what it computes (the label that cited Papakonstantinou et al. 2018 was removed) and this test pins both facts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../');
const R = JSON.parse(readFileSync(path.join(here, 'nma-pro-v2-contribution-r-validation.json'), 'utf8'));
const html = readFileSync(path.join(root, 'nma-pro-v2/nma-pro-v8.0.html'), 'utf8');
const noop = () => {};
const el = () => ({ textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, checked: false, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop, querySelector: () => null, querySelectorAll: () => [], appendChild: noop, setAttribute: noop, getAttribute: () => null });
const s = { console: { log: noop, warn: noop, info: noop, error: noop, debug: noop }, Math, Number, Array, Object, JSON, Date, Error, TypeError, RangeError, Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, Map, Set, Promise, Symbol, Float64Array, Uint32Array, Int32Array, BigUint64Array, BigInt, setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop,
  document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: el, body: el(), documentElement: el(), addEventListener: noop, readyState: 'loading', currentScript: null },
  navigator: { userAgent: 'Node.js', clipboard: {} }, location: { hash: '', search: '', href: '' }, history: { pushState: noop, replaceState: noop }, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, CustomEvent: function () {}, matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, getComputedStyle: () => ({ getPropertyValue: () => '' }), Blob: function () {}, URL: { createObjectURL: () => '' }, URLSearchParams, Intl: globalThis.Intl, TextEncoder, TextDecoder, performance: { now: () => 0 } };
s.window = s; s.self = s; s.globalThis = s;
const ctx = vm.createContext(s);
const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
const main = blocks.find(m => m[1].includes('const Stats='));
for (const m of html.slice(0, main.index).matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"[^>]*><\/script>/g)) vm.runInContext(readFileSync(path.join(root, 'shared', m[1]), 'utf8'), ctx, { filename: m[1] });
vm.runInContext(main[1] + '\n;globalThis.__X = {FrequentistNMA, ContributionMatrix};', ctx, { filename: 'nma-pro-v8.0.html' });
const X = vm.runInContext('__X', ctx);

function compare(net, method) {
  const d = net.data, st = d.study.map((n, i) => ({ name: n, study: n, treatment1: d.t1[i], treatment2: d.t2[i], yi: d.y[i], se: d.se[i], vi: d.se[i] ** 2 }));
  const r = X.FrequentistNMA.analyze(st, { reference: net.reference, effectMeasure: 'MD', estimator: 'FE', smallStudyCorrection: 'none' });
  const cm = X.ContributionMatrix.calculate(r.processed, r.matrices, r.tau2, X.FrequentistNMA.fitGLS(r.matrices, r.tau2));
  assert.ok(cm.applicable, net.id);
  const M = net[method]; let max = 0, sum = 0, n = 0;
  cm.contrastLabels.forEach((lab, k) => {
    const t = lab.split(' vs ')[0], row = M.rows.findIndex(x => x === t + ':' + net.reference || x === net.reference + ':' + t);
    assert.ok(row >= 0, `${net.id} contrast ${lab}`);
    let colSum = 0;
    for (const c of cm.contributions) {
      const [a, b] = c.edge.split(' vs '), col = M.cols.findIndex(x => x === a + ':' + b || x === b + ':' + a);
      assert.ok(col >= 0, `${net.id} edge ${c.edge}`);
      const dd = Math.abs(c.values[k] - M.pct[row][col]); max = Math.max(max, dd); sum += dd; n++; colSum += c.values[k];
    }
    assert.ok(Math.abs(colSum - 100) < 1e-6, `${net.id} ${lab} sums to ${colSum}`);
  });
  return { max, mean: sum / n, cm };
}

test('reference: netmeta 3.4, 11 networks (Senn 2013, 2 stars, 8 generated), both netcontrib methods', () => {
  assert.match(R._reference, /netmeta 3\.4/);
  assert.equal(R.networks.length, 11);
  for (const n of R.networks) assert.ok(n.randomwalk && n.shortestpath, n.id);
});

test('star networks: the page equals netcontrib (random walk and shortest path) in every cell', () => {
  for (const net of R.networks.filter(n => n.id.startsWith('star')))
    for (const m of ['randomwalk', 'shortestpath']) assert.ok(compare(net, m).max < 1e-6, `${net.id} ${m}`);
});

test('networks with indirect paths: the page differs from netcontrib, within the recorded bounds (max 29 points in a cell, mean below 5)', () => {
  let worst = 0;
  for (const net of R.networks.filter(n => !n.id.startsWith('star')))
    for (const m of ['randomwalk', 'shortestpath']) {
      const c = compare(net, m); worst = Math.max(worst, c.max);
      assert.ok(c.max < 29 && c.mean < 5, `${net.id} ${m}: max ${c.max} mean ${c.mean}`);
    }
  assert.ok(worst > 4, 'the page is not netcontrib on looped networks; if this fails the page may now implement it: update the label and this test');
});

test('the page names what it computes (absolute GLS weights per direct comparison), not netcontrib / Papakonstantinou', () => {
  const lbl = X.ContributionMatrix.calculate; assert.ok(lbl);
  assert.ok(!/Papakonstantinou/.test(vm.runInContext('ContributionMatrix.description', ctx)));
  const net = R.networks.find(n => n.id === 'star1'), d = net.data;
  const st = d.study.map((n, i) => ({ name: n, study: n, treatment1: d.t1[i], treatment2: d.t2[i], yi: d.y[i], se: d.se[i], vi: d.se[i] ** 2 }));
  const r = X.FrequentistNMA.analyze(st, { reference: 'A', effectMeasure: 'MD', estimator: 'FE', smallStudyCorrection: 'none' });
  const cm = X.ContributionMatrix.calculate(r.processed, r.matrices, r.tau2, X.FrequentistNMA.fitGLS(r.matrices, r.tau2));
  assert.match(cm.method, /absolute GLS/i); assert.ok(!/Papakonstantinou/.test(cm.method));
});
