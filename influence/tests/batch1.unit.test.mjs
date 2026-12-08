// Parity batch 1 (index plots, DFBETAS, infonly, digits, Baujat copy): pure-function contract.
// Run: node --test influence/tests/batch1.unit.test.mjs
// Expected numbers are registered constants or hand-made inputs: no metafor value is used here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const O = require('../influence-options.js');
const R = require('../r-script.js');

const full = { mu: 0.3, seMu: 0.1, tau2: 0.05, Q: 12.5, df: 4, z: 3, p: 0.0027, ciLo: 0.1, ciHi: 0.5, I2: 60, H2: 2.5, Qp: 0.014 };
const mk = (o, i) => Object.assign({ label: 'S' + (i + 1), te: 0.1 * i, se: 0.2, resid: i - 2, dffits: 0.2 * i, cooksD: 0.05 * i,
  covRatio: 0.8 + 0.2 * i, loo_tau2: 0.01 * i, loo_Q: 9 + i, hat: 0.2, weight: 20, dfbetas: 0.1 * i, influential: i === 3 }, o);
const diag = over => [0, 1, 2, 3, 4].map(i => mk((over || {})[i] || {}, i));
const KEYS = ['rstudent', 'dffits', 'cook', 'covr', 'tau2del', 'qedel', 'hat', 'weight', 'dfbetas'];

test('nine panels in order, each with its contract id', () => {
  assert.deepEqual(O.PANELS.map(p => p.key), KEYS);
  assert.deepEqual(O.PANELS.map(p => p.id), KEYS.map(k => 'par-idx-' + k));
});
test('registered lines, exactly', () => {
  const v = (key, k = 5) => Object.fromEntries(O.linesFor(key, full, k).map(l => [l.name, l.value]));
  assert.deepEqual(v('rstudent'), { zero: 0, lower: -1.959963984540054, upper: 1.959963984540054 });
  assert.deepEqual(v('dffits'), { zero: 0, lower: -3 * Math.sqrt(1 / 4), upper: 3 * Math.sqrt(1 / 4) });
  assert.deepEqual(v('cook'), { cutoff: 0.4549364231195727 });
  assert.deepEqual(v('covr'), { one: 1 });
  assert.deepEqual(v('tau2del'), { full: 0.05 });
  assert.deepEqual(v('qedel'), { full: 12.5, df: 4 });
  assert.deepEqual(v('hat'), { mean: 1 / 5, cutoff: 3 / 5 });
  assert.deepEqual(v('weight'), { mean: 100 / 5 });
  assert.deepEqual(v('dfbetas'), { zero: 0, lower: -1, upper: 1 });
});
test('marks keep input order and full values; influential flag carried', () => {
  const m = O.panelModel('tau2del', diag(), full, {});
  assert.deepEqual(m.marks.map(x => x.value), [0, 0.01, 0.02, 0.03, 0.04]);
  assert.deepEqual(m.marks.map(x => x.i), [0, 1, 2, 3, 4]);
  assert.deepEqual(m.marks.filter(x => x.influential).map(x => x.i), [3]);
});
test('every displayed label is the study number or the full name', () => {
  assert.deepEqual(O.panelModel('hat', diag(), full, { label: 'number' }).marks.map(x => x.label), ['1', '2', '3', '4', '5']);
  assert.deepEqual(O.panelModel('hat', diag(), full, { label: 'name' }).marks.map(x => x.label), ['S1', 'S2', 'S3', 'S4', 'S5']);
});
test('undefined values leave a gap and are listed; never drawn at 0', () => {
  for (const bad of [NaN, Infinity, null, undefined]) {
    const m = O.panelModel('rstudent', diag({ 1: { resid: bad } }), full, {});
    assert.deepEqual(m.marks.map(x => x.i), [0, 2, 3, 4]);
    assert.deepEqual(m.missing, [1]);
    const svg = O.renderPanel(m).inner;
    assert.equal((svg.match(/class="par-mark/g) || []).length, 4);
    assert.match(svg, /class="par-note"[^>]*>x: 2 /);
    assert.equal((svg.match(/class="par-conn"/g) || []).length, 1); // one run, studies 3 to 5; study 1 stands alone
  }
});
test('covariance ratio: log scale by option; a non-positive ratio is a gap with a note on the log scale only', () => {
  const d = diag({ 0: { covRatio: 0 }, 1: { covRatio: -0.5 } });
  const log = O.panelModel('covr', d, full, { logcov: true });
  assert.equal(log.scale, 'log'); assert.deepEqual(log.marks.map(x => x.i), [2, 3, 4]); assert.deepEqual(log.missing, [0, 1]);
  assert.ok(log.lo > 0);
  const lin = O.panelModel('covr', d, full, { logcov: false });
  assert.equal(lin.scale, 'linear'); assert.equal(lin.marks.length, 5);
  assert.equal(O.panelModel('hat', d, full, { logcov: true }).scale, 'linear');
});
// ---- geometry: parse the emitted SVG and invert it
const attr = (s, n) => { const m = s.match(new RegExp('\\s' + n + '="([^"]*)"')); return m && m[1]; };
function readPanel(inner) {
  const ax = {}, axl = {};
  for (const m of inner.matchAll(/<g class="par-axis"[^>]*>/g)) ax[attr(m[0], 'data-axis')] = { lo: +attr(m[0], 'data-lo'), hi: +attr(m[0], 'data-hi'), scale: attr(m[0], 'data-scale') };
  for (const m of inner.matchAll(/<line class="par-axis-line"[^>]*>/g)) axl[attr(m[0], 'data-axis')] = ['x1', 'y1', 'x2', 'y2'].map(n => +attr(m[0], n));
  const marks = [...inner.matchAll(/<g class="par-mark[^>]*>/g)].map(m => {
    const t = attr(m[0], 'transform').match(/translate\(([^ ]+) ([^)]+)\)/);
    return { i: +attr(m[0], 'data-i'), value: +attr(m[0], 'data-value'), x: +t[1], y: +t[2], infl: attr(m[0], 'data-influential') };
  });
  const lines = [...inner.matchAll(/<line class="par-line"[^>]*>/g)].map(m => ({ name: attr(m[0], 'data-line'), value: +attr(m[0], 'data-value'), y1: +attr(m[0], 'y1'), y2: +attr(m[0], 'y2') }));
  const ticks = [...inner.matchAll(/<g class="par-tick"[^>]*><line ([^>]*)\/><text[^>]*>([^<]*)<\/text>/g)].map(m => ({ axis: attr(m[0], 'data-axis'), y: +attr(' ' + m[1], 'y1'), x: +attr(' ' + m[1], 'x1'), text: m[2] }));
  return { ax, axl, marks, lines, ticks };
}
const invert = (px, a, p0, p1) => { const f = (px - p0) / (p1 - p0); return a.scale === 'log' ? Math.exp(Math.log(a.lo) + f * (Math.log(a.hi) - Math.log(a.lo))) : a.lo + f * (a.hi - a.lo); };
function checkGeometry(inner) {
  const p = readPanel(inner), a = p.ax.y, l = p.axl.y, span = a.hi - a.lo;
  for (const q of [...p.marks, ...p.lines.map(x => ({ value: x.value, y: x.y1 })), ...p.lines.map(x => ({ value: x.value, y: x.y2 }))])
    assert.ok(Math.abs(invert(q.y, a, l[1], l[3]) - q.value) <= 1e-6 * span, `mark at ${q.y} inverts to ${invert(q.y, a, l[1], l[3])}, expected ${q.value}`);
  const ty = p.ticks.filter(t => t.axis === 'y');
  assert.ok(ty.length >= 2, 'at least two printed ticks');
  for (const t of ty) assert.ok(Math.abs(invert(t.y, a, l[1], l[3]) - Number(t.text)) <= 1e-9 * Math.max(span, Math.abs(Number(t.text))), `tick ${t.text}`);
  const all = [...p.marks.map(m => m.value), ...p.lines.map(x => x.value)], r = Math.max(...all) - Math.min(...all);
  if (r > 0) {
    if (a.scale === 'linear') assert.ok(span <= 1.5 * r, `axis span ${span} vs range ${r}`);
    assert.ok(a.lo <= Math.min(...all) && a.hi >= Math.max(...all));
  }
  return p;
}
test('geometry: every panel inverts to its values; ticks are truthful; axis within 1.5x the range', () => {
  for (const scale of [1, 1e-7, 1e9]) for (const key of KEYS) {
    const d = diag().map(x => { const y = { ...x }; for (const f of ['resid', 'dffits', 'cooksD', 'loo_tau2', 'loo_Q', 'dfbetas']) y[f] *= scale; return y; });
    for (const logcov of [true, false]) {
      const p = checkGeometry(O.renderPanel(O.panelModel(key, d, full, { logcov })).inner);
      assert.deepEqual(p.marks.map(x => x.i), [0, 1, 2, 3, 4]);
      assert.equal(p.ax.x.lo, 0.5); assert.equal(p.ax.x.hi, 5.5);
      p.marks.forEach(q => assert.ok(Math.abs(invert(q.x, p.ax.x, p.axl.x[0], p.axl.x[2]) - (q.i + 1)) < 1e-6 * 5));
    }
  }
});
test('geometry: log axis over a narrow and a wide range', () => {
  for (const cov of [[0.99, 1.0, 1.01, 1.02, 1.005], [0.4, 0.6, 1.8, 0.9, 1.1], [1e-4, 0.01, 1, 30, 4e3]]) {
    const m = O.panelModel('covr', diag(Object.fromEntries(cov.map((c, i) => [i, { covRatio: c }]))), full, { logcov: true });
    checkGeometry(O.renderPanel(m).inner);
    const all = [...cov, 1], r = Math.log(Math.max(...all) / Math.min(...all));
    assert.ok(Math.log(m.hi / m.lo) <= 1.5 * r, 'log span within 1.5x');
  }
});
test('no range, or no value at all, still gives a finite axis', () => {
  const m = O.panelModel('tau2del', diag().map(d => ({ ...d, loo_tau2: 0 })), { ...full, tau2: 0 }, {});
  assert.ok(m.hi > m.lo); assert.equal(O.renderPanel(m).inner.includes('NaN'), false); checkGeometry(O.renderPanel(m).inner);
  const w = O.panelModel('weight', diag().map((d, i) => ({ ...d, weight: i ? 20 : 20.000000000000004 })), full, {});
  assert.equal(O.renderPanel(w).inner.includes('NaN'), false);
  const e = O.panelModel('tau2del', diag().map(d => ({ ...d, loo_tau2: NaN })), full, {});
  assert.equal(e.marks.length, 0); assert.equal(O.renderPanel(e).inner.includes('NaN'), false);
});
test('a full value is written as the shortest round-trip double', () => {
  const v = 0.1 + 0.2;
  assert.ok(O.renderPanel(O.panelModel('hat', diag({ 2: { hat: v } }), full, {})).inner.includes(`data-value="${String(v)}"`));
});
test('influential points differ in shape and colour', () => {
  const marks = [...O.renderPanel(O.panelModel('cook', diag(), full, {})).inner.matchAll(/<g class="par-mark.*?<\/g>/g)].map(m => m[0]);
  assert.ok(marks[3].includes('<path') && marks[3].includes('var(--flag)') && marks[3].includes('data-influential="true"'));
  assert.ok(marks[0].includes('<circle') && marks[0].includes('var(--accent)') && marks[0].includes('data-influential="false"'));
});
test('labels are escaped', () => {
  const inner = O.renderPanel(O.panelModel('hat', diag({ 0: { label: '<img src=x onerror=1>"&' } }), full, { label: 'name' })).inner;
  assert.equal(inner.includes('<img'), false); assert.ok(inner.includes('&lt;img src=x onerror=1&gt;&quot;&amp;'));
});
test('digits: integer 0 to 12, anything else refused', () => {
  assert.equal(O.parseDigits('4'), 4); assert.equal(O.parseDigits(' 0 '), 0); assert.equal(O.parseDigits('12'), 12);
  for (const s of ['', '-1', '13', '2.5', 'x', '1e1']) assert.throws(() => O.parseDigits(s), /digits/i);
});
test('axis limits: blank is automatic; "min, max" with min < max; anything else refused', () => {
  assert.equal(O.parseLimits('', 'x'), null); assert.equal(O.parseLimits('  ', 'x'), null);
  assert.deepEqual(O.parseLimits('-1, 2.5', 'x'), [-1, 2.5]); assert.deepEqual(O.parseLimits('0,1e3', 'x'), [0, 1000]);
  for (const s of ['1', '2,1', '1,1', 'a,b', '1,2,3', '1;2', ',1', '0x1,2', 'Infinity,2', '1,1e999', '1e15,1000000000000000.2', '-1e308,1e308']) assert.throws(() => O.parseLimits(s, 'x'), /x limits/i);
});
test('table: fixed digits, "-" for undefined, influential-only filter, full values kept', () => {
  const d = diag({ 1: { dffits: NaN } });
  const all = O.tableHtml(d, { digits: 3, infonly: false }), only = O.tableHtml(d, { digits: 3, infonly: true });
  assert.equal((all.match(/<tr data-i=/g) || []).length, 5);
  assert.deepEqual([...only.matchAll(/<tr data-i="(\d+)"/g)].map(m => m[1]), ['3']);
  assert.match(all, /data-key="dffits" data-value="">-</);
  assert.ok(all.includes(`data-key="cooks_d" data-value="${String(d[3].cooksD)}">${d[3].cooksD.toFixed(3)}<`));
  assert.ok(O.tableHtml(diag().map(x => ({ ...x, influential: false })), { digits: 3, infonly: true }).includes('No influential studies'));
});
test('Baujat copy: symbols, labels, limits, grid, gaps, geometry', () => {
  const bj = { x: [1, 2, NaN, 4, 0.5], y: [0.1, 0.2, 0.3, 0.05, 0.4] };
  for (const symbol of ['number', 'label', 'point']) {
    const r = O.renderBaujat(O.baujatModel(bj, diag(), { symbol, xlim: null, ylim: null, xlab: '', ylab: '', grid: false }));
    const p = readPanel(r.inner), raw = [...r.inner.matchAll(/<g class="par-mark.*?<\/g>/g)].map(m => m[0]);
    assert.deepEqual(p.marks.map(q => q.i), [0, 1, 3, 4]);
    assert.ok(raw[0].includes({ number: '>1<', label: '>S1<', point: '<circle' }[symbol]), symbol);
    raw.forEach((m, k) => { const i = [0, 1, 3, 4][k]; assert.equal(+attr(m, 'data-x'), bj.x[i]); assert.equal(+attr(m, 'data-y'), bj.y[i]); assert.equal(+attr(m, 'data-value'), bj.y[i]); });
    for (const q of p.marks) {
      assert.ok(Math.abs(invert(q.x, p.ax.x, p.axl.x[0], p.axl.x[2]) - bj.x[q.i]) <= 1e-6 * (p.ax.x.hi - p.ax.x.lo));
      assert.ok(Math.abs(invert(q.y, p.ax.y, p.axl.y[1], p.axl.y[3]) - bj.y[q.i]) <= 1e-6 * (p.ax.y.hi - p.ax.y.lo));
    }
    for (const [a, v] of [['x', [1, 2, 4, 0.5]], ['y', [0.1, 0.2, 0.05, 0.4]]]) assert.ok(p.ax[a].hi - p.ax[a].lo <= 1.5 * (Math.max(...v) - Math.min(...v)));
    assert.match(r.inner, /class="par-note"[^>]*>x: 3 /);
    assert.equal(r.inner.includes('par-grid'), false);
  }
  const u = O.renderBaujat(O.baujatModel(bj, diag(), { symbol: 'point', xlim: [0, 10], ylim: [-1, 1], xlab: 'My <x>', ylab: 'My y', grid: true }));
  const p = readPanel(u.inner);
  assert.deepEqual([p.ax.x.lo, p.ax.x.hi, p.ax.y.lo, p.ax.y.hi], [0, 10, -1, 1]);
  assert.ok(u.inner.includes('My &lt;x&gt;') && u.inner.includes('My y') && u.inner.includes('par-grid'));
  assert.equal(p.marks.length, 4);
});
const state = () => ({ diag: diag(), full: { ...full, k: 5 }, baujat: { x: [1, 2, 3, 4, 5], y: [0.1, 0.2, 0.3, 0.4, NaN] }, lines: [1, 2, 4, 5, 9],
  options: { panels: KEYS.slice(0, 8), logcov: true, label: 'number', infonly: false, digits: 4, baujat: { symbol: 'number', xlim: null, ylim: [0, 1], xlab: '', ylab: '', grid: false } }, version: 'v1' });
test('export object: contract schema, batch-1 keys only in contract order, nulls, rerun information', () => {
  const x = O.exportObject(state());
  assert.equal(x.schema, 'influence-parity-v1'); assert.deepEqual(x.batches, [1]);
  assert.deepEqual(Object.keys(x.studies[0]), ['study', 'index', 'rstudent_z', 'dffits', 'cooks_d', 'cov_ratio', 'tau2_del', 'qe_del', 'hat', 'weight_percent', 'dfbetas', 'influential', 'baujat_x', 'baujat_y']);
  assert.equal(x.studies[4].baujat_y, null); assert.equal(x.studies[3].influential, true); assert.equal(x.studies[0].index, 1);
  assert.deepEqual(x.input[2], { study: 'S3', index: 3, yi: 0.2, sei: 0.2, input_line: 4 });
  assert.deepEqual(Object.keys(x.model), ['method', 'test', 'level', 'weights_kind', 'tau2_kind', 'transform', 'k', 'dropped_rows', 'estimate', 'se', 'stat', 'test_df', 'p', 'ci_lb', 'ci_ub', 'tau2', 'I2', 'H2', 'Q', 'Qp', 'Q_df', 'user_weights', 'fixed_tau2', 'retained_input_lines']);
  assert.deepEqual(x.model, { method: 'REML', test: 'z', level: 95, weights_kind: 'std', tau2_kind: 'estimated', transform: 'none', k: 5, dropped_rows: [], estimate: 0.3, se: 0.1, stat: 3,
    test_df: null, p: 0.0027, ci_lb: 0.1, ci_ub: 0.5, tau2: 0.05, I2: 60, H2: 2.5, Q: 12.5, Qp: 0.014, Q_df: 4, user_weights: null, fixed_tau2: null, retained_input_lines: [1, 2, 4, 5, 9] });
  assert.deepEqual(x.lines.qedel, [{ name: 'full', value: 12.5 }, { name: 'df', value: 4 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(x)), x);
});
test('CSV: same rows as the JSON, the page\'s formula guard is applied', () => {
  const s = state(); s.diag[0].label = '=1+1';
  const csv = O.csv(O.exportObject(s), v => { const t = v === null ? '' : String(v); return t[0] === '=' ? "'" + t : t; });
  const L = csv.trim().split('\r\n');
  assert.equal(L.length, 6); assert.ok(L[1].startsWith("'=1+1,1,")); assert.ok(L[5].endsWith(','));
});
test('R script is rebuilt from the JSON alone and carries the registered calls', () => {
  const x = JSON.parse(JSON.stringify(O.exportObject(state())));
  const r = R.buildParity(x);
  for (const s of ['with_code(influence, res)', 'plotinf = c(1, 2, 3, 4, 5, 6, 7, 8)', 'logcov = TRUE', 'slab.style = 1', 'plotdfbs = FALSE', 'infonly = FALSE', 'digits = 4', 'with_code(baujat, res', 'symbol = "ids"', 'ylim = c(0, 1)']) assert.ok(r.includes(s), s);
  // The fitter is shared with build() (global REML selection); require REML and the z test, not one spacing.
  assert.match(r, /method ?= ?"REML"/); assert.match(r, /test ?= ?"z"/);
  x.options.panels = ['dfbetas']; x.options.label = 'name'; x.options.logcov = false; x.options.infonly = true; x.options.baujat.symbol = 'label';
  x.input[0].study = 'a"b\\c\n';
  const q = R.buildParity(x);
  for (const s of ['plotinf = FALSE', 'plotdfbs = TRUE', 'slab.style = 2', 'logcov = FALSE', 'infonly = TRUE', 'symbol = "slab"', '"a\\"b\\\\c "']) assert.ok(q.includes(s), s);
  x.input[1].yi = NaN; assert.throws(() => R.buildParity(x), /Non-finite/);
  assert.throws(() => R.buildParity({ ...x, schema: 'other' }), /schema/);
});
test('denormal limits or values cannot hang the axis (Codex review)', () => {
  assert.throws(() => O.parseLimits('5e-324, 1e-323', 'x'), /x limits/i);
  const r = O.renderPanel(O.panelModel('tau2del', diag().map((d, i) => ({ ...d, loo_tau2: i ? 5e-324 : 0 })), { ...full, tau2: 0 }, {}));
  assert.equal(r.inner.includes('NaN'), false);
  assert.equal((r.inner.match(/class="par-mark/g) || []).length, 5);
});
test('no panel selected: the R script does not call plot() (metafor stops on an empty selection)', () => {
  const st = state(); st.options.panels = [];
  const r = R.buildParity(O.exportObject(st));
  assert.equal(r.includes('plot(inf'), false); assert.ok(r.includes('with_code(baujat, res'));
});
// ---- p11fix (independent review, 27 Nov 2026) ----------------------------------------------
const LONG = 'W'.repeat(3000);
test('p11fix P2: a very long study name is shortened where printed, kept in full in title and data', () => {
  const d = diag({ 0: { label: LONG } });
  const r = O.renderPanel(O.panelModel('hat', d, full, { label: 'name' }));
  const printed = [...r.inner.matchAll(/<g class="par-tick" data-axis="x"[^>]*>.*?<\/g>/g)].map(m => m[0])[0];
  const shown = /<text[^>]*>([^<]*)<\/text>/.exec(printed)[1];
  assert.ok(shown.length <= 60 && shown.endsWith('…') && LONG.startsWith(shown.slice(0, -1)), 'printed tick text is shortened');
  assert.ok(printed.includes('<title>' + LONG + '</title>'), 'full name in a title');
  assert.ok(r.height < 700, 'panel height bounded: ' + r.height);
  assert.ok(r.inner.includes('data-label="' + LONG + '"'), 'mark data keeps the full name');
  assert.ok(r.inner.includes('<title>' + LONG + ': '), 'mark title keeps the full name');
  const t = O.tableHtml(d, { digits: 4 });
  const th = /<th scope="row"[^>]*>.*?<\/th>/.exec(t)[0];
  assert.ok(th.includes('title="' + LONG + '"') && th.includes('aria-label="' + LONG + '"'), 'table row header keeps the full name');
  assert.ok(/>(W{59}…)<\/th>/.test(th), 'table row header shows the shortened name');
  const b = O.renderBaujat(O.baujatModel({ x: [1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5] }, d, { symbol: 'label' }));
  const mk0 = /<g class="par-mark" data-i="0".*?<\/g>/.exec(b.inner)[0];
  assert.ok(mk0.includes('<title>' + LONG + ': ') && /<text[^>]*>W{59}…<\/text>/.test(mk0), 'Baujat label shortened, title full');
  // short names (the corpus and the k = 200 test) are untouched
  const s = O.renderPanel(O.panelModel('hat', diag({ 0: { label: 'A fairly long study name number 199' } }), full, { label: 'name' })).inner;
  assert.ok(s.includes('>A fairly long study name number 199</text>'));
  assert.ok(O.tableHtml(diag(), { digits: 4 }).includes('<th scope="row">S1</th>'));
});
test('p11fix P1: the R script checks for the metafor Fisher-scoring -Inf step before any fit, and stops with an explanation', () => {
  const s = state(); s.diag = s.diag.slice(0, 3).map((d, i) => ({ ...d, te: [0.1, 0.5, 0.2][i], se: [1e150, 0.3, 0.2][i] }));
  s.baujat = { x: [1, 2, 3], y: [1, 2, 3] }; s.lines = [1, 2, 3];
  const r = R.buildParity(O.exportObject(s));
  const g = r.indexOf('fs_hangs <- function'), chk = r.indexOf('hang <- '), fitAt = r.indexOf('res <- fit('), inf = r.indexOf('inf <- with_code(influence, res)');
  assert.ok(g > 0 && chk > g && fitAt > chk && inf > fitAt, 'guard defined and evaluated before the first fit');
  for (const t of ['adj == -Inf', 'sum(diag(PP))', 'start_tau(dat$yi[-i], dat$vi[-i])', 'stop(']) assert.ok(r.includes(t), t);
});
test('p11fix (agy check 1): the influence-analysis R script does not claim to compare the Baujat and radial values it does not compare', () => {
  const rows = [0, 1, 2].map(i => ({ label: 'S' + (i + 1), te: 0.1 * i, se: 0.2 }));
  const f = { mu: 0.1, seMu: 0.1, ciLo: 0, ciHi: 0.2, z: 1, p: 0.3, tau2: 0, I2: 0, H2: 1, Q: 1, Qp: 0.5, k: 3 };
  const d = rows.map(r => ({ ...r, loo_mu: 0.1, loo_seMu: 0.1, loo_ciLo: 0, loo_ciHi: 0.2, loo_z: 1, loo_p: 0.3, loo_tau2: 0, loo_I2: 0, loo_H2: 1, loo_Q: 1, loo_Qp: 0.5,
    resid: 0, dffits: 0, cooksD: 0, covRatio: 1, hat: 1 / 3, weight: 100 / 3, dfbetas: 0, influential: false }));
  const s = R.build({ rows, full: f, diag: d, excluded: [], kept: null });
  assert.equal(/compares every value shown/.test(s), false, 'no claim that every shown value is compared');
  assert.ok(s.includes('Baujat and radial values are drawn by R for inspection only and are not compared'));
  assert.equal(/baujat|radial/i.test(s.slice(s.indexOf('app <- list('))), false, 'indeed no Baujat or radial value is compared');
});
