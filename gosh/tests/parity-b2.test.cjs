// gosh/parity-b2.js: marginal histograms as metafor plot.gosh.rma (xhist, yhist, breaks, hh) / graphics::hist.default.
// Expected values are R facts (R 4.6.0, metafor 5.2.1; see lane p13v r/ties.out and r/b2ref.json), or hand-derived
// from the documented hist.default algorithm; never taken from the page.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname, '../parity-b2.js');
const api = () => require(file);

test('mount and script are present; replay template skip covers the new region', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /<section id="alm-parity-b2"><\/section>/);
  assert.match(html, /<script src="parity-b2\.js"><\/script>/);
  assert.ok(html.indexOf('src="summary.js"') < html.indexOf('src="parity-b2.js"'), 'summary.js loads first');
  const a = fs.readFileSync(path.join(__dirname, '../validate/adapter.js'), 'utf8');
  assert.match(a, /#alm-csv-mount \[data-section=warnings\],#alm-parity-b2[,']/);
});
test('hist.default: right-closed, lowest included, density = counts/(n*diff(breaks)) in R operation order', () => {
  const h = api().histogram([0, .5, 1, 2, 3], [0, 1, 3]);
  assert.deepEqual(h.counts, [3, 2]);
  assert.deepEqual(h.density, [3 / (5 * 1), 2 / (5 * 2)]);
  // 1/(7*0.7) and (1/7)/0.7 differ in the last bit; R computes counts/(n*diff(breaks)).
  const g = api().histogram([0.1, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3], [0, 0.7, 1.4]);
  assert.deepEqual(g.counts, [1, 6]);
  assert.equal(g.density[0], 1 / (7 * 0.7)); assert.notEqual(1 / (7 * 0.7), (1 / 7) / 0.7);
});
test('hist fuzz: 1e-7 x median width when more than 5 breaks, x range when at most 3, min width otherwise', () => {
  assert.deepEqual(api().histogram([1 + 1e-8, 1 + 1e-6], [0, 1, 2, 3, 4, 5]).counts, [1, 1, 0, 0, 0]);
  // 3 breaks: diddle = 1e-7 * range(x) = 2e-7 -> 1 + 1.5e-7 still in bin 1
  assert.deepEqual(api().histogram([0, 1 + 1.5e-7, 2], [0, 1, 2]).counts, [2, 1]);
  // 4 breaks: diddle = 1e-7 * min width (0.5) = 5e-8 -> 1 + 1e-7 goes to bin 2
  assert.deepEqual(api().histogram([0, 1 + 1e-7, 2.5], [0, 1, 1.5, 3]).counts, [1, 1, 1]);
});
test('breaks as hist(breaks=): explicit edges are sorted as R does; repeats and bad text refused', () => {
  const P = api();
  const r = P.resolveBreaks([0, 1, 2], P.parseBreaks('2, 0, 1'));
  assert.deepEqual(r.breaks, [0, 1, 2]); assert.equal(r.sorted, true);
  assert.deepEqual(P.histogram([0, 1, 2], r.breaks).counts, [2, 1]); // R: hist(c(0,1,2), breaks=c(2,0,1))$counts = 2 1
  assert.throws(() => P.resolveBreaks([0, 1, 2], P.parseBreaks('0, 1, 1, 2')), /repeat/);
  for (const t of ['0,,1', 'a', '0;1', '1,Infinity']) assert.throws(() => P.parseBreaks(t), /number/i, t);
  assert.throws(() => P.parseBreaks('0'), /at least 1/);
  assert.deepEqual(P.parseBreaks(''), { kind: 'Sturges' }); assert.deepEqual(P.parseBreaks(' sturges '), { kind: 'Sturges' });
  assert.deepEqual(P.parseBreaks('7.9'), { kind: 'count', n: 7 }); // as.integer truncation, as pretty(n=)
});
test('default Sturges breaks are R pretty(range(x), nclass.Sturges(x), min.n = 1), not equal-width bins', () => {
  const P = api();
  // nclass.Sturges(5 values) = 4; pretty(c(0, 3), 4) = 0 1 2 3
  assert.deepEqual(P.resolveBreaks([0, .5, 1, 2, 3], { kind: 'Sturges' }).breaks, [0, 1, 2, 3]);
  // pretty(c(0, 1), 5) = 0 .2 .4 .6 .8 1 as from + i*by, last exactly 1 (R 4.6.0 battery r/b2ref.json: 3,000 of 3,000 exact
  // this way; a fill from the upper end missed 483 of them, e.g. pretty(c(-0.0373..., -0.0266...), 36)[20] = -0.027999999999999997)
  assert.deepEqual(P.pretty([0, 1], 5, 1), [0, 0.2, 0.4, 3 * 0.2, 4 * 0.2, 1]);
  // pretty(c(1, 10)) = 0 2 4 6 8 10
  assert.deepEqual(P.pretty([1, 10], 5, 1), [0, 2, 4, 6, 8, 10]);
  // Codex's equal-width default over the range gave 0, 0.75, 1.5, 2.25, 3 for the first case.
  assert.notDeepEqual(P.resolveBreaks([0, .5, 1, 2, 3], { kind: 'Sturges' }).breaks, [0, 0.75, 1.5, 2.25, 3]);
});
test('hh is the plot.gosh.rma share of the figure: one value or two (x height, y width), 0 < hh < 1, default 0.3', () => {
  const P = api();
  assert.equal(P.HH_DEFAULT, 0.3);
  // metafor 5.2.1 source: if (length(hh) == 1L) hh <- c(hh, hh); layout heights c(hh[1], 1-hh[1]), widths c(1-hh[2], hh[2])
  assert.deepEqual(JSON.parse(JSON.stringify(P.height('0.3'))), [0.3, 0.3]);
  assert.deepEqual(JSON.parse(JSON.stringify(P.height('0.3, 0.2'))), [0.3, 0.2]);
  assert.throws(() => P.height('0.3, 0.2, 0.1'), /hh/);
  for (const v of ['', '0', '1', '-0.1', '1.5', 'abc', 'Infinity']) assert.throws(() => P.height(v), /hh/, v);
});
test('hexDouble writes every double exactly as an R hex literal', () => {
  const P = api(), parse = s => { if (s === '0' || s === '-0') return s === '-0' ? -0 : 0;
    const m = /^(-?)0x([01])(?:\.([0-9a-f]+))?p(-?\d+)$/.exec(s); assert.ok(m, s);
    const frac = m[3] || '', mant = BigInt('0x' + m[2] + frac); const e = Number(m[4]) - 4 * frac.length;
    const v = Number(mant) * 2 ** e; return m[1] ? -v : v; };
  for (const v of [0.1, -0.30000000000000004, 1e-300, 123456.789, 2 ** 52 + 1, 0.03125, -0]) assert.ok(Object.is(parse(P.hexDouble(v)), v), String(v));
});

// ---- page contract (DOM stub) ----
function node(id) {
  return { id, value: '', checked: true, style: {}, dataset: {}, children: [], textContent: '', disabled: false, hidden: false, attrs: {},
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; }, append(...c) { this.children.push(...c); },
    appendChild(c) { this.children.push(c); }, replaceChildren(...c) { this.children = c; }, addEventListener(e, f) { (this['on' + e] = this['on' + e] || []).push(f); },
    fire(e) { (this['on' + e] || []).forEach(f => f()); }, remove() {}, click() {} };
}
const STUDIES = [{ yi: 0.1, sei: 0.2 }, { yi: 0.5, sei: 0.3 }, { yi: 0.9, sei: 0.25 }];
function cap(key) {
  const rows = [{ estimate: 0.1, I2: 0, members: [1] }, { estimate: 0.5, I2: 0, members: [2] }, { estimate: 0.9, I2: 0, members: [3] },
    { estimate: 0.25, I2: 10, members: [1, 2] }, { estimate: 0.4, I2: 60, members: [1, 3] }, { estimate: 0.72, I2: 0, members: [2, 3] }, { estimate: 0.38, I2: 55, members: [1, 2, 3] }];
  return { rows, n: rows.length, k: 3, model: 'DL', sampled: false, studies: STUDIES, key };
}
function browser(opts = {}) {
  const nodes = {}, get = id => nodes[id] = nodes[id] || node(id);
  let captures = 0, tick = null;
  const document = { getElementById: get, createElement: t => node(t), createElementNS: (_, t) => node(t), body: node('body') };
  const original = function () { return 'VALIDATION SCRIPT'; };
  const window = { AlmGoshSummary: { inputsKey: () => JSON.stringify([get('src').value, get('model').value, get('n-sample').value]),
      capture: () => { captures++; if (opts.refuse) throw Error(opts.refuse); return cap(window.AlmGoshSummary.inputsKey()); },
      refresh: () => { captures++; return opts.refuse ? null : cap(window.AlmGoshSummary.inputsKey()); } },
    AlmGoshValidationAdapter: { live: { buildScript: original } } };
  const ctx = { window, document, console, setTimeout, setInterval: f => { tick = f; return 1; }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: function () {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx);
  get('b2-height').value = '0.3'; get('src').value = 'irrelevant text, Label "x"; system("rm")'; get('model').value = 'DL'; get('n-sample').value = '5000';
  if (opts.refuse) get('sum-status').textContent = 'Refused: ' + opts.refuse;
  return { get, window, P: window.AlmGoshParityB2, captures: () => captures, tick: () => tick && tick(), original };
}
const status = b => b.get('b2-error').textContent + ' ' + b.get('b2-status').textContent;
test('the validation panel R script export is not altered by this panel (existing output unchanged)', () => {
  const b = browser();
  assert.equal(b.window.AlmGoshValidationAdapter.live.buildScript, b.original);
  b.P.refresh();
  assert.equal(b.window.AlmGoshValidationAdapter.live.buildScript({}), 'VALIDATION SCRIPT');
});
test('UI: both histograms, R Sturges bins, hh figure ratio, toggles, one capture reused across settings', () => {
  const b = browser(); const s = b.P.refresh();
  assert.ok(s, status(b));
  assert.equal(b.P.state, s, 'the public state getter returns the current histogram (not a value copied at load)');
  const x = b.get('b2-x-plot'), bars = x.children.filter(n => n.id === 'rect');
  assert.equal(bars.length, s.x.counts.length);
  assert.deepEqual(JSON.parse(JSON.stringify(s.x.breaks)), api().pretty(cap().rows.map(r => r.estimate), 4, 1)); // nclass.Sturges(7) = 4
  assert.equal(Number(x.dataset.ratio), 0.3 / 0.7);
  b.get('b2-height').value = '0.25, 0.4'; assert.ok(b.P.refresh(), status(b));
  assert.equal(Number(b.get('b2-x-plot').dataset.ratio), 0.25 / 0.75); assert.equal(Number(b.get('b2-y-plot').dataset.ratio), 0.4 / 0.6);
  assert.match(b.P.rScript(), /hh = c\(0\.25, 0\.4\)/);
  b.get('b2-height').value = '0.3'; b.P.refresh();
  assert.deepEqual(bars.map(n => Number(n.attrs['data-count'])), JSON.parse(JSON.stringify(s.x.counts)));
  b.get('b2-xbreaks').value = '0, 0.3, 1'; b.get('b2-xbreaks').fire('input'); assert.equal(b.P.state, null);
  assert.ok(b.P.refresh(), status(b)); assert.equal(b.captures(), 1, 'subset fits are captured once per input set');
  b.get('b2-xhist').checked = false; b.get('b2-xhist').fire('change');
  assert.equal(b.get('b2-x-plot').hidden, true); assert.equal(b.get('b2-y-plot').hidden, false);
});
test('advantage over R: uncovered breaks say how many values fall outside, on which side, and the range to cover', () => {
  // R 4.6.0: hist(c(0,1,2), breaks=c(0,1)) stops with "some 'x' not counted; maybe 'breaks' do not span range of 'x'"
  const b = browser(); assert.ok(b.P.refresh(), status(b));
  b.get('b2-xbreaks').value = '0.2, 0.6'; b.P.refresh();
  const msg = status(b);
  assert.match(msg, /leave out 3 of 7 subset values \(1 below, 2 above; values range from 0\.1 to 0\.9\)/, msg);
  assert.match(msg, /Widen the first or last breakpoint/);
  assert.equal(b.P.state, null); assert.equal(b.get('b2-json').disabled, true); assert.equal(b.get('b2-x-plot').children.length, 0);
});
test('R export: exact hex yi/sei from the parsed studies (never the textarea), metafor gosh, bin check, no user text', () => {
  const b = browser(); assert.ok(b.P.refresh(), status(b));
  const r = b.P.rScript();
  assert.ok(r.includes('yi  <- c(' + STUDIES.map(s => api().hexDouble(s.yi)).join(', ') + ')'), r);
  assert.match(r, /g <- gosh\(res, progbar = FALSE\)/);
  assert.match(r, /stopifnot\(identical\(as\.numeric\(hx\$counts\), c\(/);
  assert.match(r, /plot\(g, xhist = TRUE, yhist = TRUE, hh = 0\.3/);
  assert.doesNotMatch(r, /Label|system|rm"/);
});
test('JSON snapshot: inputs as parsed, settings, memberships, bins; refused once inputs change silently', () => {
  const b = browser(); assert.ok(b.P.refresh(), status(b));
  const j = JSON.parse(b.P.json());
  assert.equal(j.schema, 'allmeta-gosh-marginals-v1'); assert.deepEqual(j.inputs.yi, [0.1, 0.5, 0.9]); assert.deepEqual(j.settings.hh, [0.3, 0.3]);
  assert.deepEqual(j.subsets[6].members, [1, 2, 3]); assert.equal(j.histograms.estimate.counts.reduce((a, c) => a + c), 7);
  b.get('src').value = 'changed'; // no event
  b.tick();
  assert.equal(b.P.state, null); assert.equal(b.get('b2-json').disabled, true); assert.throws(() => b.P.json(), /changed/i);
});
test('a summary refusal is shown as the histogram refusal; nothing is drawn', () => {
  const b = browser({ refuse: 'Need 3 through 100 valid studies' });
  assert.equal(b.P.refresh(), null);
  assert.match(status(b), /Refused: Need 3 through 100 valid studies/);
});
