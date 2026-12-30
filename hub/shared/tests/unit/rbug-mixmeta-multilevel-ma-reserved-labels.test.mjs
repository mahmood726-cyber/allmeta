// multilevel-ma: a study label must be read as a label, whatever its text (mixmeta 1.2.2 register, class I:
// group labels must not change the groups or the output). A study called "constructor", "toString" or
// "__proto__" is an ordinary study; the weight column showed "NaN%" for every row, because the per-study
// sums were kept in a plain object that already has properties of those names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('multilevel-ma/index.html');
const main = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('function drawForest('));

class El {
  constructor() { this.attrs = {}; this.hidden = false; this.textContent = ''; this.value = ''; this.markup = ''; }
  set innerHTML(m) { this.markup = m; } get innerHTML() { return this.markup; }
  setAttribute(k, v) { this.attrs[k] = String(v); } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {} querySelectorAll() { return []; } appendChild() {}
}
function run(src) {
  const els = new Map([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([, id]) => [id, new El()]));
  const document = { head: new El(), createElement: () => new El(), getElementById: id => els.get(id) ?? null,
    querySelector: s => els.get(s.slice(1)) ?? null, querySelectorAll: () => [] };
  const noop = () => {};
  const ctx = vm.createContext({ document, console, alm: { analysisLifecycle: fn => fn, csvUpload: noop, resultsExport: noop,
    plotExport: noop, axisControls: noop, urlState: Object.assign(noop, { read: () => ({}), write: noop }), resetUndo: noop, tooltips: noop } });
  ctx.window = ctx;
  for (const f of ['shared/stats-qt.js', 'shared/ma-core.js', 'shared/multilevel-reml.js']) vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext(main, ctx, { filename: 'multilevel-ma/index.html' });
  els.get('src').value = src; ctx.__almMlmaRun();
  const text = m => m.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  return { summary: text(els.get('summary').markup), body: text(els.get('body').markup), reml: JSON.parse(JSON.stringify(ctx.__almReml())) };
}
const data = labels => [[0.1, 0.1], [0.4, 0.1], [0.2, 0.12], [0.9, 0.1], [0.3, 0.2], [0.5, 0.2]]
  .map(([y, se], i) => `${labels[Math.floor(i / 2)]}, ${y}, ${se}`).join('\n');
const weights = body => [...body.matchAll(/(\S+)%/g)].map(m => m[1]);

test('study labels that are also object property names give the same output as any other labels', () => {
  const plain = run(data(['X', 'Y', 'Z']));
  for (const labels of [['constructor', '__proto__', 'toString'], ['valueOf', 'hasOwnProperty', 'isPrototypeOf']]) {
    const odd = run(data(labels));
    assert.deepEqual(odd.reml, plain.reml, 'REML fit for ' + labels.join(', '));
    assert.deepEqual(weights(odd.body), weights(plain.body), 'weight column for ' + labels.join(', ') + ': ' + odd.body);
    assert.ok(!/NaN/.test(odd.body + odd.summary), 'no NaN on the page for ' + labels.join(', '));
    assert.equal(odd.summary.replace(/\s/g, ''), plain.summary.replace(/\s/g, ''), 'summary tables for ' + labels.join(', '));
  }
});

test('the weights are metafor\'s: diagonal of W = M^-1 summing to 100%, three studies of two effects', () => {
  // direct algebra at the fitted variances: M = blockdiag(diag(v + s2w) + s2b 11')
  const r = run(data(['constructor', '__proto__', 'toString']));
  const v = [0.01, 0.01, 0.0144, 0.01, 0.04, 0.04], b = r.reml.sigma2Between, w = r.reml.sigma2Within, diag = [];
  for (let s = 0; s < 3; s++) {
    const d = [v[2 * s] + w, v[2 * s + 1] + w], det = (d[0] + b) * (d[1] + b) - b * b;
    diag.push((d[1] + b) / det, (d[0] + b) / det);
  }
  const tot = diag.reduce((a, x) => a + x, 0);
  assert.deepEqual(weights(r.body).slice(0, 6), diag.map(x => (100 * x / tot).toFixed(1)));
});
