import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// living-meta, "Your studies" panel:
//  (1) trim-and-fill was fixed to side = "right" (the BCG demo's setting). It now chooses the side as metafor::trimfill()
//      does when `side` is not given: slope of the meta-regression of yi on sqrt(vi) with the model's own tau2 estimator,
//      negative -> "right", otherwise "left". Reference: living-meta-trimfill-side-r-validation.R.
//  (2) Egger's test with equal variances was printed as intercept 0.0000 (p=1.0000). metafor regtest() stops with an error
//      there; the page now says "not estimable" and why.
const html = readFileSync(new URL('../living-meta-complete.html', import.meta.url), 'utf8');
const J = JSON.parse(readFileSync(new URL('./living-meta-trimfill-side-r-validation.json', import.meta.url), 'utf8'));
const els = {};
const L = (() => {
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1])
    .filter(s => /LMA\.(pchisq|calculateQ|eggerTest|metaAnalysisLarge|parseStudyCsv|setupRoutes)\s*=/.test(s));
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'getElementById' ? id => els[id] || sink : sink), apply: () => sink, construct: () => sink });
  const c = { console: { log() {}, warn() {}, error() {}, info() {} }, Math, Date, setTimeout: () => 0, clearTimeout() {}, addEventListener() {},
    document: sink, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: {}, location: { href: '' } };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(readFileSync(new URL('../../shared/ma-core.js', import.meta.url), 'utf8'), c);
  vm.runInContext(readFileSync(new URL('../../shared/upper-tail.js', import.meta.url), 'utf8'), c);
  for (const s of scripts) { try { vm.runInContext(s, c); } catch (e) { /* UI start-up */ } }
  c.LMA.escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');   // the page's version needs a DOM
  return c.LMA;
})();
const panel = rows => {
  els['study-csv'] = { value: 'study,yi,vi\n' + rows.map((r, i) => `S${i + 1},${r[0]},${r[1]}`).join('\n') };
  els['supplied-results'] = { innerHTML: '' };
  L.runSuppliedAnalysis();
  return els['supplied-results'].innerHTML;
};
const row = (out, label) => (out.match(/<tr>[\s\S]*?<\/tr>/g) || []).find(r => r.includes(label)) || '';
const LEFT = [[.1, .01], [.12, .012], [.5, .1], [.6, .12], [.8, .2], [.9, .25], [1.1, .3]];
const EQUAL = [[.1, .04], [.2, .04], [.5, .04]];

test('trimAndFill without a side chooses the side metafor chooses, and gets its k0', () => {
  let n = 0, left = 0, none = 0;
  for (const c of J.cases) for (const method of ['FE', 'DL', 'REML', 'ML']) {
    const r = c[method], id = `${c.id} ${method}`;
    const f = L.trimAndFill(c.y, c.v, { method });
    if (r.side === null) {
      if (c.egger) continue;                                   // k = 3 set where rma itself did not converge
      none++; assert.equal(f.side, null, `${id}: metafor stops, no side`); assert.equal(f.estimable, false, id); assert.equal(f.k0, null, id);
      continue;
    }
    n++; if (r.side === 'left') left++;
    assert.equal(f.side, r.side, `${id}: side`); assert.equal(f.k0, r.k0, `${id}: k0`);
  }
  assert.ok(n >= 450 && left > 190 && none === 28, `${n} compared, ${left} left, ${none} without a side`);
});

test('an explicit side is still honoured', () => {
  const y = LEFT.map(r => r[0]), v = LEFT.map(r => r[1]);
  assert.equal(L.trimAndFill(y, v, { method: 'REML', side: 'right' }).k0, 0);
  assert.equal(L.trimAndFill(y, v, { method: 'REML', side: 'left' }).k0, 3);
  assert.equal(L.trimAndFill(EQUAL.map(r => r[0]), EQUAL.map(r => r[1]), { side: 'left' }).side, 'left');
});

test('panel: side is estimated and named (metafor: left, k0 = 3, 0.148760356; mirrored data: right)', () => {
  const a = row(panel(LEFT), 'Trim &amp; Fill');
  assert.match(a, /left/); assert.doesNotMatch(a, /right/); assert.match(a, /<td>3; adjusted 0\.1488<\/td>/);
  const b = row(panel(LEFT.map(r => [-r[0], r[1]])), 'Trim &amp; Fill');
  assert.match(b, /right/); assert.doesNotMatch(b, /left/); assert.match(b, /<td>3; adjusted -0\.1488<\/td>/);
});

test('panel: equal variances give "not estimable", never 0.0000 (p=1.0000)', () => {
  const out = panel(EQUAL);
  for (const label of ['Egger intercept', 'Begg tau', 'Trim &amp; Fill']) {
    assert.match(row(out, label), /not estimable/, label); assert.doesNotMatch(row(out, label), /1\.0000|0\.0000|NaN|null|undefined/, label);
  }
  assert.match(out, /REML pooled estimate/);
});

test('eggerTest: no numbers when the intercept or its test does not exist', () => {
  const y = [.1, .2, .5];
  const cases = {
    'all vi equal': [y, [.04, .04, .04]],
    'equal up to rounding (metafor: not of full rank)': [y, [.04, .04, .04 + 1e-12]],
    'equal, very small units': [y.map(a => a * 1e-6), [4e-14, 4e-14, 4e-14]],
    'two studies': [[.1, .2], [.04, .05]],
    'one study': [[.1], [.04]],
    'no residual variance (identical effects)': [[.3, .3, .3], [.04, .05, .06]]
  };
  for (const [id, [yi, vi]] of Object.entries(cases)) {
    const e = L.eggerTest(yi, vi);
    assert.equal(e.estimable, false, id); assert.ok(e.reason, id);
    assert.ok(!Number.isFinite(e.pvalue), `${id}: p ${e.pvalue}`);
    assert.notEqual(e.intercept, 0, id);
  }
});

test('eggerTest: the check for equal variances does not depend on the units', () => {
  const y = [.1, .4, .2, .9], v = [.04, .05, .09, .2], a = L.eggerTest(y, v);
  assert.equal(a.estimable, true);
  for (const s of [1e-6, 1e6]) {
    const b = L.eggerTest(y.map(x => x * s), v.map(x => x * s * s));
    assert.equal(b.estimable, true, `scale ${s}`);
    assert.ok(Math.abs(b.intercept - a.intercept) < 1e-9 && Math.abs(b.pvalue - a.pvalue) < 1e-9, `scale ${s}`);
  }
});

test('title and description identify the supplied-study analysis', () => {
  const head = html.match(/<title>[^<]*<\/title>/)[0] + html.match(/<meta name="description"[^>]*>/)[0];
  assert.doesNotMatch(head, /CT\.gov|Registry-Native/);
});
