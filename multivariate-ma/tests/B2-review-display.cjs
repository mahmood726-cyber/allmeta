'use strict';
// B2 review of PR #810: displayed numbers at small outcome scales (linkedom page, as inference-page.cjs).
// The page wrote means, CIs, SEs and SDs with a fixed number of decimals, so data on a 1e-3 scale (Berkey 1998 with
// the outcomes in units 1000 times larger) displayed "PD pooled 0.000 [0.000, 0.000]" and the generated report read
// "the pooled PD was 0.000 (95% CI 0.000 to 0.000; z = 6.01, p < 0.0001)"; at the extreme scales PR #810 now fits,
// every location and scale number displayed 0. R prints these with significant digits (3.534e-04).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { parseHTML } = require('linkedom');
const app = path.resolve(__dirname, '..');
function page() {
  const { window, document } = parseHTML(fs.readFileSync(path.join(app, 'index.html'), 'utf8'));
  window.matchMedia = () => ({ matches: false });
  window.setTimeout = setTimeout; window.clearTimeout = clearTimeout;
  const ctx = vm.createContext({ window, document, console, matchMedia: window.matchMedia,
    setTimeout, clearTimeout, URL, Blob, navigator: {}, performance: { now: () => Date.now() } });
  for (const s of document.querySelectorAll('script')) {
    const src = s.getAttribute('src');
    if (src && /alm-validate\.js$|a11y-landmarks\.js$/.test(src)) continue;
    vm.runInContext(src ? fs.readFileSync(path.join(app, src), 'utf8') : s.textContent, ctx);
  }
  return { window, document };
}
const pd = [.47, .20, .40, .26, .56], al = [-.32, -.60, -.12, -.31, -.39];
const vp = [.0075, .0057, .0021, .0029, .0148], va = [.0077, .0008, .0014, .0015, .0304], cv = [.0030, .0009, .0007, .0009, .0072];
const data = s => pd.map((_, i) => [`Trial ${i + 1}`, pd[i] * s, vp[i] * s * s, al[i] * s, va[i] * s * s, cv[i] * s * s].join(',')).join('\n');
function loaded(s) {
  const p = page();
  p.window.AlmMvPage.load(data(s), 'cov', 'PD', 'AL');
  const text = id => p.document.getElementById(id).textContent;
  return { ...p, text, stats: text('stats'), report: p.document.getElementById('plus-results').value };
}
const zeroCI = /(^|[^\d.])-?0\.0+ \[-?0\.0+, -?0\.0+\]/;
for (const s of [1e-3, 1e-100]) {
  test(`B2 review display plant: Berkey x${s} shows its pooled means, CIs and SDs, not zeros`, () => {
    const p = loaded(s), f = p.window._almLastMultivariate();
    assert.equal(f.k, 5);
    assert.doesNotMatch(p.stats, zeroCI, p.stats);
    assert.match(p.stats, new RegExp('PD pooled' + f.mu[0].toPrecision(4).replace(/[.+]/g, '\\$&')), p.stats);
    const esc = x => x.replace(/[.+]/g, '\\$&');
    assert.match(p.stats, new RegExp('Between-study SD PD' + esc(Math.sqrt(f.G[0][0]).toPrecision(4))), p.stats);
    assert.doesNotMatch(p.report, /0\.0+ \(95% CI -?0\.0+ to -?0\.0+;/, p.report);
    assert.doesNotMatch(p.report, /SDs were 0\.0+ /, p.report);
    for (const id of ['inf-fe-body', 'inf-re-body', 'est-mu-body']) assert.doesNotMatch(p.text(id), zeroCI, id + ': ' + p.text(id));
    assert.doesNotMatch(p.text('est-g-body'), /0\.000000(?!\d)/, p.text('est-g-body'));
  });
}
test('B2 review display control: Berkey at its own scale keeps the fixed-decimal display', () => {
  const p = loaded(1);
  assert.match(p.stats, /PD pooled0\.353 \[0\.238, 0\.469\]/, p.stats);
  assert.match(p.stats, /Between-study SD PD0\.1083/, p.stats);
  assert.match(p.report, /the pooled PD was 0\.353 \(95% CI 0\.238 to 0\.469;/);
  assert.doesNotMatch(p.stats + p.report, /e-\d/);
});
