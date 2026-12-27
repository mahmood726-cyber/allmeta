// Synthetic two-cluster counterexample from review #1179, not research data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
const y = [0, .02, -.02, .05, -.05, 2, 2.02, 1.98, 2.05, 1.95];
const se = Array(10).fill(.03);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);

test('mixture confidence set contains both equally supported modes and excludes the valley', () => {
  const a = M.analyse(y, se, { random: 'mixture' }), m = a.model, row = a.rows[0];
  close(M.profileLL(m, 0, 2 - row.est).ll, m.ll);
  assert.ok(row.p > .95);
  assert.ok(row.lb < 0 && row.ub > 2, `reported bounds omit an accepted mode: ${row.lb}, ${row.ub}`);
  assert.equal(row.intervals.length, 2);
  for (const level of [.95, .90]) {
    const ci = M.profileCI(m, 0, level), critical = M._chisq1Quantile(level);
    assert.equal(ci.intervals.length, 2);
    for (const value of [0, 2]) assert.ok(ci.intervals.some(r => r.lb <= value && value <= r.ub));
    assert.ok(!ci.intervals.some(r => r.lb <= 1 && 1 <= r.ub));
    assert.ok(2 * (m.ll - M.profileLL(m, 0, 1).ll) > critical);
    for (const r of ci.intervals) for (const endpoint of [r.lb, r.ub]) {
      close(2 * (m.ll - M.profileLL(m, 0, endpoint).ll), critical);
    }
    close(ci.intervals[0].lb, 2 - ci.intervals[1].ub);
    close(ci.intervals[0].ub, 2 - ci.intervals[1].lb);
  }
});

test('page, forest and exports retain disconnected confidence regions at the selected level', () => {
  const elements = new Map(), downloads = [];
  function el(id) {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', textContent: '', listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; } });
    return elements.get(id);
  }
  el('f-data').value = ['study,yi,sei', ...y.map((v, i) => `Synthetic ${i + 1},${v},${se[i]}`)].join('\n');
  el('f-random').value = 'mixture'; el('f-level').value = '0.90';
  const context = vm.createContext({ document: { getElementById: el, addEventListener() {} }, setTimeout: fn => fn(), console });
  context.window = context; context.alm = { analysisLifecycle: fn => fn }; context.AlmMetaplus = M;
  const url = new URL('../../../../metaplus-ma/index.html', import.meta.url);
  vm.runInContext(readFileSync(new URL('page-kit.js', url), 'utf8'), context);
  for (const match of readFileSync(url, 'utf8').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/src=/.test(match[1]) && match[2].includes('var EXAMPLES')) vm.runInContext(match[2], context);
  }
  context.AlmPageKit.download = (name, text) => downloads.push({ name, text });
  el('btn-run').listeners.click();
  const row = context.__almMetaplus.res.rows[0];
  assert.ok(row.lb < 0 && row.ub > 2, 'page must include both modes');
  assert.equal(row.intervals.length, 2);
  assert.match(el('result').innerHTML, /disconnected/i);
  for (const r of row.intervals) for (const v of [r.lb, r.ub]) {
    assert.ok(el('result').innerHTML.includes(context.AlmPageKit.fmt(v, 4)));
  }
  assert.equal((el('plot').innerHTML.match(/class="profile-region"/g) || []).length, 2);
  el('btn-csv').listeners.click();
  const [headers, ...rows] = downloads.at(-1).text.trim().split(/\r?\n/).map(line => line.split(','));
  const csv = Object.fromEntries(headers.map((h, i) => [h, rows[0][i]]));
  assert.equal(csv.interval_kind, 'envelope');
  assert.equal(csv.confidence_set, row.intervals.map(r => `[${r.lb}; ${r.ub}]`).join(' | '));
  el('btn-json').listeners.click();
  assert.ok(downloads.at(-1).text.includes('"intervals"'));
});
