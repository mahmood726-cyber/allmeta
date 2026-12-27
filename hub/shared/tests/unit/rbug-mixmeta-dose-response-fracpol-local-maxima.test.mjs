// mixmeta 1.2.2 bug-bench, fault class A (a fit reported as converged that is not at the maximum).
// The fractional-polynomial panel of dose-response-ma fits with opts.polish, which climbs from six starts and
// reported the result as the exact maximum (gradient ~1e-14). All six starts have uncorrelated random effects;
// on some data the highest maximum has a correlation near +1 or -1 and none of them reaches it. The higher values
// asserted here were found by an independent multi-start search of the same likelihood written out in R
// (webR, R 4.5.1) and, separately, in JavaScript; both agree to 5 decimals.
//
// Decision (Mahmood, 24 Dec 2026): the default must stay the quick fit (same numbers, not 13 times slower), the
// stored R reference stays as it is, and the page must not replace numbers silently. So:
//   - polish: true            the quick fit, exactly as before (the "before" values below; fracpol-reference.json)
//   - polish: "multistart"    opt-in: 23 more starts; reaches the higher maxima below
//   - polish: "check"         five more starts; used by the panel on the reported curve only, to tell the reader
//                             that a higher maximum exists. The panel shows a note with the log-likelihood gap and
//                             a button; the numbers change only when the reader presses it or ticks the opt-in box.
//   - no fit is called exact.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const ROOT = new URL('../../../../', import.meta.url);
const REF = JSON.parse(readFileSync(new URL('dose-response-ma/validate/fracpol-reference.json', ROOT), 'utf8'));
const DR = require('../../../../shared/dose-response.js');
const FP = require('../../../../dose-response-ma/fracpol.js');
const studiesOf = (name) => { const d = REF.datasets.find((x) => x.dataset === name); assert.ok(d, name); const by = new Map(); for (const r of d.rows) { if (!by.has(r.id)) by.set(r.id, { id: r.id, rows: [] }); by.get(r.id).rows.push(r); } return [...by.values()]; };
const fit = (name, p, proc, method, polish) => DR.fitDR(studiesOf(name), { model: 'fp', powers: p, proc, method, covariance: 'gl', polish });

// [data set, powers, procedure, method, higher maximum (independent multi-start), value of the quick fit]
const CASES = [
  ['alcohol_esoph', [2, 3], '2stage', 'reml', -114.87455, -130.44418],
  ['alcohol_esoph', [2, 2], '1stage', 'reml', -88.90629, -103.70401],
  ['alcohol_esoph', [3, 3], '1stage', 'ml', -146.21871, -158.57041],
  ['coffee_stroke', [0, 2], '1stage', 'ml', 10.43771, 9.98673],
  ['sim_os', [-1, 0], '1stage', 'reml', -22.15364, -22.43332],
];
for (const [name, p, proc, method, best, quick] of CASES) {
  test(`${name} FP(${p}) ${proc} ${method}: the default stays the quick fit (${quick}); "multistart" reaches ${best}; "check" sees the gap`, () => {
    const q = fit(name, p, proc, method, true);
    assert.equal(q.ok, true, q.error); assert.equal(q.polish, 'quick');
    assert.ok(Math.abs(q.logLik - quick) < 1e-5, `quick fit moved: ${q.logLik} vs ${quick}`);
    const m = fit(name, p, proc, method, 'multistart');
    assert.equal(m.ok, true, m.error); assert.equal(m.polish, 'multistart'); assert.ok(m.polishStarts > q.polishStarts);
    assert.ok(m.logLik >= best - 2e-5, `log-likelihood ${m.logLik} is below the maximum ${best}`);
    assert.ok(m.logLik <= best + 1e-3, `log-likelihood ${m.logLik} is above the independent maximum ${best}: re-check the reference`);
    const c = fit(name, p, proc, method, 'check');
    assert.equal(c.polish, 'check');
    assert.ok(c.logLik - q.logLik > 0.1, `the check did not see the higher maximum: ${c.logLik}`);
    assert.ok(c.polishStarts < m.polishStarts, 'the check uses fewer starts than the multistart polish');
  });
}

test('page example data (alcohol_cvd): quick fits are what they were, and neither the check nor the multistart polish finds a higher maximum', () => {
  // values on main before the change
  const was = [[[1, 2], '1stage', 'reml', -14.995685001791013], [[1, 2], '1stage', 'ml', -10.065192674384901], [[1, 2], '2stage', 'reml', 0.15795499161506044],
    [[1, 2], '2stage', 'ml', 3.29668784979312], [[-2, 3], '1stage', 'reml', -24.054241517439827], [[-2, 3], '2stage', 'ml', 73.51854544125494]];
  for (const [p, proc, method, ll] of was) {
    for (const mode of [true, 'check', 'multistart']) {
      const r = fit('alcohol_cvd', p, proc, method, mode);
      assert.ok(Math.abs(r.logLik - ll) < 1e-8, `FP(${p}) ${proc} ${method} ${mode}: ${r.logLik} vs ${ll}`);
    }
  }
});

test('AlmFracPol: fit() and search() default to the quick fit; checkFit() reports the gap and replaces nothing', () => {
  const st = studiesOf('alcohol_esoph');
  const q = FP.fit(st, [2, 2], { method: 'reml' });
  assert.equal(q.polish, 'quick'); assert.ok(Math.abs(q.logLik - -103.70401) < 1e-5);
  const before = JSON.stringify([q.coef, q.vcov, q.logLik]);
  const c = FP.checkFit(st, q, { shift: q.shift, scale: q.scale, method: 'reml' });
  assert.equal(c.ok, true); assert.equal(c.higher, true); assert.ok(Math.abs(c.gap - 14.79772) < 1e-3, 'gap ' + c.gap);
  assert.equal(JSON.stringify([q.coef, q.vcov, q.logLik]), before, 'the quick fit object is not touched');
  const s = FP.search(st, { powers: [2, 3], degree: '2', rank: 'ml' });
  assert.equal(s.polish, 'quick'); assert.ok(Math.abs(s.models.find((m) => m.label === 'FP2(3, 3)').logLik - -158.57041) < 1e-5);
  const sp = FP.search(st, { powers: [3], degree: '2', rank: 'ml', polish: 'multistart' });
  assert.equal(sp.polish, 'multistart'); assert.ok(Math.abs(sp.best.logLik - -146.21871) < 2e-5);
  assert.match(FP.fitLabel(q), /^quick fit \(six starts, can be a local maximum\)$/);
  assert.match(FP.fitLabel(FP.fit(st, [2, 2], { method: 'reml', polish: 'multistart' })), /^polished fit \(multistart, 29 starts\)$/);
  assert.equal(FP.fitLabel(FP.fit(st, [2, 2], { method: 'fixed' })), '');
  // a first-degree curve has one variance: nothing to check
  const one = FP.fit(st, [1], { method: 'reml' }), oc = FP.checkFit(st, one, { shift: one.shift, scale: one.scale, method: 'reml' });
  assert.ok(oc.ok && !oc.higher);
});

// ---- the panel itself (dose-response-ma/fracpol-panel.js) with a recording DOM double ----
function panel(dataset, values) {
  const els = new Map();
  const mk = (id) => { const L = {}; const e = { id, value: '', innerHTML: '', textContent: '', hidden: false, checked: false, tagName: /^(fp-degree|fp-rank|fp-method|fp-choice|f-cov)$/.test(id) ? 'SELECT' : 'INPUT', type: id === 'fp-polish' ? 'checkbox' : 'text', style: {}, className: '',
    setAttribute() {}, getAttribute() { return null; }, focus() {}, addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, fire(t, ev) { (L[t] || []).forEach((f) => f.call(e, ev || { target: e })); }, parentNode: { insertBefore() {} }, nextSibling: null };
    return e; };
  const get = (id) => { if (id === 'alm-fracpol') return els.get(id) || null; if (!els.has(id)) els.set(id, mk(id)); return els.get(id); };
  const document = { getElementById: get, querySelector: () => null, createElement: () => mk('alm-fracpol-new'), body: { appendChild() {} } };
  const window = { AlmFracPol: FP, AlmDoseResponse: DR, _almDoseResponseParse: () => studiesOf(dataset), matchMedia: () => ({ matches: false }) };
  Object.entries(Object.assign({ 'f-data': 'rows', 'f-cov': 'gl', 'f-xref': '', 'f-pdoses': '', 'fp-degree': 'both', 'fp-rank': 'ml', 'fp-method': 'reml', 'fp-choice': 'best', 'fp-powers': '-2, -1, -0.5, 0, 0.5, 1, 2, 3', 'fp-shift': '', 'fp-scale': '' }, values)).forEach(([k, v]) => { get(k).value = v; });
  vm.runInContext(readFileSync(new URL('dose-response-ma/fracpol-panel.js', ROOT), 'utf8'), vm.createContext({ window, document, matchMedia: window.matchMedia, console, Blob, URL }));
  const txt = (id) => String(get(id).innerHTML || get(id).textContent).replace(/<[^>]+>/g, ' ').replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  return { get, txt, last: () => window._almLastFracPol(), run: () => get('fp-run').fire('click'), press: (id) => get('fp-polnote').fire('click', { target: { id } }) };
}

test('panel, page example data: quick fit, checked, no note, nothing called exact', () => {
  const p = panel('alcohol_cvd', {}); p.run();
  const L = p.last(); assert.ok(L, p.txt('fp-msg'));
  assert.equal(L.final.polish, 'quick'); assert.equal(L.search.polish, 'quick');
  assert.equal(p.get('fp-polnote').innerHTML, '');
  assert.match(p.get('fp-fitnote').textContent, /Quick fit \(six starts\): a maximum of the log-likelihood, which can be a local one\. Checked from 1[01] starts: no higher maximum found \(this is a check, not a proof\)\./);
  assert.match(p.get('fp-ranknote').textContent, /^Ranking from quick fits \(six starts each\)\. A quick fit can stop at a local maximum/);
  assert.equal(L.polish.check.higher, false);
});

test('panel, a curve with a higher maximum: the quick numbers stay, a visible note gives the log-likelihood gap and offers the polished fit', () => {
  const p = panel('alcohol_esoph', { 'fp-powers': '2', 'fp-degree': '2' }); p.run();
  let L = p.last(); assert.ok(L, p.txt('fp-msg'));
  // not replaced silently
  assert.equal(L.final.polish, 'quick'); assert.ok(Math.abs(L.final.logLik - -103.70401) < 1e-5);
  assert.ok(Math.abs(L.final.coef[0] - 3.7517) < 1e-3 && Math.abs(L.final.coef[1] - -4.0877) < 1e-3, 'quick coefficients shown: ' + L.final.coef);
  const note = p.txt('fp-polnote');
  assert.match(p.get('fp-polnote').innerHTML, /class='msg warn'/);
  assert.match(note, /^A higher maximum of the log-likelihood was found for this curve\. The fit shown is the quick fit \(six starts\), log-likelihood -103\.7040\. A check from 11 starts reached -88\.9063, higher by 14\.8\. The numbers shown have not been replaced\./);
  assert.match(note, /The ranking value of this curve is affected too: .* -102\.8713 in the table, and -90\.9296 was found \(higher by 11\.94\), so its deviance in the table is too high by 23\.88\./);
  assert.match(p.get('fp-polnote').innerHTML, /<button type='button' id='fp-polshow'>Show the polished fit for this curve<\/button>/);
  assert.doesNotMatch(p.get('fp-fitnote').textContent, /no higher maximum found/);
  // the reader asks for the polished fit: shown and labelled; the ranking is still the quick one and says so
  p.press('fp-polshow'); L = p.last();
  assert.equal(L.final.polish, 'multistart'); assert.ok(Math.abs(L.final.logLik - -88.90629) < 2e-5);
  assert.ok(Math.abs(L.final.coef[0] - -1.123) < 1e-3 && Math.abs(L.final.coef[1] - -10.316) < 1e-3, 'polished coefficients shown: ' + L.final.coef);
  assert.match(p.txt('fp-polnote'), /^Showing the polished fit of this curve \(multistart, 29 starts\): log-likelihood -88\.9063, higher by 14\.8 than the quick fit \(-103\.7040\)\. .* The ranking below still uses quick fits\./);
  assert.match(p.get('fp-fitnote').textContent, /Polished fit \(multistart, 29 starts\): the highest maximum found from these starts\./);
  assert.ok(Math.abs(L.search.best.logLik - -102.87130) < 1e-4, 'ranking unchanged');
  assert.match(L.csv, /\nfit,"polished fit \(multistart, 29 starts\)"\nfits used for ranking,"quick \(six starts each, can be local maxima\)"\n/);
  // a new press of the Fit button goes back to the quick fit and the offer
  p.run(); L = p.last(); assert.equal(L.final.polish, 'quick'); assert.match(p.txt('fp-polnote'), /^A higher maximum/);
});

test('panel, opt-in ticked: every fit is polished and labelled; no offer is needed', () => {
  const p = panel('alcohol_esoph', { 'fp-powers': '2', 'fp-degree': '2' }); p.get('fp-polish').checked = true; p.run();
  const L = p.last(); assert.ok(L, p.txt('fp-msg'));
  assert.equal(L.search.polish, 'multistart'); assert.equal(L.final.polish, 'multistart');
  assert.ok(Math.abs(L.final.logLik - -88.90629) < 2e-5); assert.ok(Math.abs(L.search.best.logLik - -90.92957) < 1e-4);
  assert.equal(p.get('fp-polnote').innerHTML, '');
  assert.match(p.get('fp-fitnote').textContent, /Polished fit \(multistart, 29 starts\)/);
  assert.match(p.get('fp-ranknote').textContent, /^Ranking from polished fits \(multistart\)/);
});

test('wording: the page and the generated R code do not call a fit exact', () => {
  for (const f of ['dose-response-ma/fracpol-panel.js', 'dose-response-ma/fracpol.js']) {
    const src = readFileSync(new URL(f, ROOT), 'utf8');
    assert.doesNotMatch(src, /exact (maximum|optimum)/i, f);
  }
  const code = FP.rCode(studiesOf('alcohol_cvd'), FP.search(studiesOf('alcohol_cvd'), { powers: [1], degree: '1' }), [1], 'reml', [10], 0);
  assert.doesNotMatch(code, /exact|continues to the maximum/);
});

test('panel, fixed-effect estimation with an ML ranking: the ranking likelihood is still checked', () => {
  const p = panel('alcohol_esoph', { 'fp-powers': '3', 'fp-degree': '2', 'fp-method': 'fixed' }); p.run();
  assert.ok(p.last(), p.txt('fp-msg'));
  assert.match(p.txt('fp-polnote'), /ranking likelihood/);
});
