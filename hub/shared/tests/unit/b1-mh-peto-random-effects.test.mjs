// mh-peto: the random-effects summary that meta::metabin(method = "MH") reports, for every 2x2 dataset in metadat,
// sm OR / RR / RD, eight tau^2 estimators and classic / Hartung-Knapp CIs (960 fits; fixture
// fixtures/mh-peto-random-reference.json from ../_mhpeto_random_gen.mjs). Rows come from the page's own parser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const M = require('../../../../mh-peto/random-effects.js');
const fixture = JSON.parse(read('hub/shared/tests/fixtures/mh-peto-random-reference.json'));
const page = loadPage('mh-peto/index.html', { pick: (s) => /__mhValidation/.test(s) });
const textOf = (d) => d.e1.map((e, i) => `S${i + 1}, ${e}, ${d.n1[i]}, ${d.e2[i]}, ${d.n2[i]}`).join('\n');
const rowsOf = (d) => page.ctx.window.__mhValidation.parse(textOf(d));
// Tolerances, fixed before comparing: R ran its iterative tau^2 to 1e-12; estimates, SEs, limits 1e-8 relative to
// max(1, |R|); p-values 1e-8 absolute.
const near = (a, b, what) => assert.ok(b === null ? a === null || a === undefined : Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b)), `${what}: app ${a} vs R ${b}`);

test('fixture: 20 metadat 2x2 datasets x 3 measures x 8 estimators x 2 CI methods, no R errors', () => {
  assert.equal(fixture.datasets.length, 20);
  const fits = fixture.datasets.flatMap((d) => d.fits);
  assert.equal(fits.length, 960);
  assert.equal(fits.filter((f) => f.error).length, 0);
});

test('page parser reads every dataset as R did', () => {
  for (const d of fixture.datasets) assert.equal(rowsOf(d).length, d.e1.length, d.id);
});

test('study effects and SEs = metabin TE / seTE (zero-cell rule, excluded tables, RR.Cochrane = FALSE)', () => {
  for (const d of fixture.datasets) for (const sm of M.MEASURES) {
    const st = M.studyEffects(rowsOf(d), sm), R = d.studies[sm], keep = R.TE.flatMap((t, i) => (t === null ? [] : [i]));
    assert.deepEqual(st.map((s) => s.index), keep, `${d.id} ${sm} kept studies`);
    st.forEach((s, j) => { near(s.te, R.TE[keep[j]], `${d.id} ${sm} TE[${keep[j]}]`); near(Math.sqrt(s.v), R.seTE[keep[j]], `${d.id} ${sm} seTE`); });
  }
});

for (const ci of ['classic', 'HK']) {
  test(`random-effects summary, ${ci} CI: k, tau^2, estimate, SE, CI, p and prediction interval = metabin, all estimators`, () => {
    let n = 0;
    for (const d of fixture.datasets) for (const f of d.fits.filter((x) => x.ci === ci)) {
      const r = M.fit(rowsOf(d), { sm: f.sm, method: f.method, ci }), tag = `${d.id} ${f.sm} ${f.method} ${ci}`;
      assert.equal(r.k, f.k, tag + ' k');
      near(r.tau2, f.tau2, tag + ' tau2'); near(r.te, f.TE, tag + ' TE'); near(r.se, f.seTE, tag + ' seTE');
      near(r.lower, f.lower, tag + ' lower'); near(r.upper, f.upper, tag + ' upper');
      assert.ok(Math.abs(r.p - f.pval) <= 1e-8, `${tag} p: app ${r.p} vs R ${f.pval}`);
      if (f.lower_predict === null) assert.equal(r.predict, null, tag + ' PI'); else { near(r.predict.lower, f.lower_predict, tag + ' PI lower'); near(r.predict.upper, f.upper_predict, tag + ' PI upper'); }
      n++;
    }
    assert.equal(n, 480);
  });
}

test('DL centres Q on the Mantel-Haenszel estimate as metabin (Q.Cochrane); plain inverse-variance DL would differ', () => {
  const d = fixture.datasets.find((x) => x.id === 'dat.laopaiboon2015'), f = d.fits.find((x) => x.sm === 'RR' && x.method === 'DL' && x.ci === 'classic');
  const yi = M.studyEffects(rowsOf(d), 'RR');
  const ivDL = globalThis.AlmMaCore.pool(yi.map((s) => s.te), yi.map((s) => s.v), { method: 'DL' }).tau2;
  assert.ok(Math.abs(ivDL - f.tau2) > 1e-3, 'the two DL conventions differ on this dataset');
  near(M.fit(rowsOf(d), { sm: 'RR', method: 'DL' }).tau2, f.tau2, 'MH-centred DL');
});

test('the page offers the panel beside the common-effect results and loads the module', () => {
  const html = read('mh-peto/index.html');
  assert.match(html, /<section id="mhre"[\s\S]*?id="mhre-tau"[\s\S]*?<option value="REML" selected>[\s\S]*?id="mhre-ci"[\s\S]*?id="mhre-body"/);
  for (const m of M.METHODS) assert.match(html, new RegExp(`<select id="mhre-tau"[^]*?<option value="${m}"`));
  assert.match(html, /<script src="random-effects.js"><\/script>/);
});

test('page panel: the measure chosen on the page is used; invalid input and k < 2 are refused with a reason', () => {
  const d = fixture.datasets.find((x) => x.id === 'dat.bcg'), f = d.fits.find((x) => x.sm === 'RR' && x.method === 'REML' && x.ci === 'HK');
  const p = loadPage('mh-peto/index.html', { shared: ['shared/ma-core.js', 'mh-peto/random-effects.js'], pick: (s) => /__mhValidation/.test(s) });
  const X = p.ctx.window.AlmMhRandom;
  p.el('src').value = textOf(d); p.el('measure').value = 'RR'; p.el('mhre-tau').value = 'REML'; p.el('mhre-ci').value = 'HK';
  X.run();
  near(X.last().te, f.TE, 'panel TE'); near(X.last().lower, f.lower, 'panel lower');
  assert.match(p.el('mhre-body').innerHTML, new RegExp(Math.exp(f.TE).toFixed(3)));
  p.el('src').value = 'A, 1, 10, 2, 10'; X.run();
  assert.equal(X.last(), null); assert.match(p.el('mhre-status').textContent, /at least two studies/);
  p.el('src').value = 'A, 11, 10, 2, 10\nB, 1, 10, 2, 10'; X.run();
  assert.equal(X.last(), null); assert.match(p.el('mhre-status').textContent, /Not calculated/);
});
