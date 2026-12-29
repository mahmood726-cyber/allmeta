// Related-package register, lane dta. mada rows 178 and 180: AUC.default() returns
//   (s[1]/2 + sum(s[2..n-1]) + s[n]/2) / n
// i.e. a trapezoid sum divided by the number of grid POINTS (99), with nothing for FPR below 0.01 or above 0.99.
// A perfect test scores 98/99 = 0.990 and the chance line 49/99 = 0.495. allmeta's shared DTA engine copies the
// rule on purpose (fit.auc.rg, checked against mada to 1e-6), and dta-sroc, hsroc and HTA show that number.
// Standing rule: keep R's number, and state the exact one beside it. This file checks the exact one:
//   fit.auc.exact.rg = [area under the fitted SROC over FPR 0..1, mean sensitivity over the observed FPR range].
// Expected values are derived here: closed forms for a line of slope 1, and an independent midpoint rule
// (4 million points in t = logit FPR) on the Rutter-Gatsonis line written out from mu and Psi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const B = require('../../../../shared/dta-bivariate.js');
const expit = (x) => 1 / (1 + Math.exp(-x)), logit = (p) => Math.log(p / (1 - p));

// the six mada example data sets as the dta-sroc page ships them (label, TP, FP, FN, TN)
const exCtx = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('../../../../dta-sroc/example-datasets.js', import.meta.url), 'utf8'), exCtx);
const EX = exCtx.window.DTA_EXAMPLES;
const rowsOf = (name) => EX[name].data.split('\n').map((l) => { const p = l.split(',').map((v) => v.trim()); return { tp: +p[1], fp: +p[2], fn: +p[3], tn: +p[4] }; });

// independent reference: midpoint rule in t = logit FPR for the full area, in FPR for the partial mean
function reference(f) {
  const s1 = Math.sqrt(f.Psi[0][0]), s2 = Math.sqrt(f.Psi[1][1]);
  const se = (t) => expit(f.muLogitSe + (s1 / s2) * (t - f.muLogitFPR));   // Rutter-Gatsonis line through the summary point
  let full = 0; const N = 4e6, T = 45, h = 2 * T / N;
  for (let i = 0; i < N; i++) { const t = -T + (i + 0.5) * h, e = expit(t); full += se(t) * e * (1 - e); }
  full *= h;
  const lo = Math.max(0.01, Math.min(...f.rawFpr)), hi = Math.min(0.99, Math.max(...f.rawFpr));
  let part = 0; const M = 2e5, hx = (hi - lo) / M;
  for (let i = 0; i < M; i++) part += se(logit(lo + (i + 0.5) * hx));
  return { full, part: part / M, lo, hi, se };
}
// mada's rule, written from AUC.R: (s[1]/2 + sum(s[2:(n-1)]) + s[n]/2) / n
const madaRule = (fn, grid) => { const s = grid.map(fn), n = s.length; let sum = s[0] / 2 + s[n - 1] / 2; for (let i = 1; i < n - 1; i++) sum += s[i]; return sum / n; };
const GRID = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);

test('row 180: what mada\'s rule gives for a perfect test and for the chance line (the arithmetic of the fault)', () => {
  assert.ok(Math.abs(madaRule(() => 1, GRID) - 98 / 99) < 1e-15);          // 0.98990, register: "0.990"
  assert.ok(Math.abs(madaRule((x) => x, GRID) - 49 / 99) < 1e-15);         // 0.49495, exact 0.5
});

test('exact area of a line with slope 1: chance line 0.5, and D/(D-1)^2 * (D - 1 - ln D) for a constant odds ratio D', () => {
  const L = B._internal.aucExactLine;
  assert.equal(typeof L, 'function', 'shared/dta-bivariate.js must expose _internal.aucExactLine');
  const chance = L(0, 1, 0.1, 0.6);
  assert.ok(Math.abs(chance[0] - 0.5) < 1e-10, `chance line full area ${chance[0]}`);
  assert.ok(Math.abs(chance[1] - 0.35) < 1e-10, `chance line mean over 0.1..0.6 is (0.1 + 0.6)/2, got ${chance[1]}`);
  for (const D of [2, 9, 33.96]) {
    const want = D / ((D - 1) * (D - 1)) * (D - 1 - Math.log(D));           // integral of D x / (1 - x + D x) over 0..1
    const got = L(Math.log(D), 1, 0.2, 0.2);
    assert.ok(Math.abs(got[0] - want) < 1e-10, `D = ${D}: ${got[0]} vs ${want}`);
    assert.ok(Math.abs(got[1] - D * 0.2 / (0.8 + D * 0.2)) < 1e-12, 'zero-width range: the sensitivity at that FPR');
  }
});

for (const name of ['AuditC', 'Dementia', 'IAQ', 'SAQ', 'skin_tests', 'smoking']) {
  test(`${name}: fit.auc.exact is the area under the fitted curve; fit.auc.rg stays mada's number`, () => {
    const f = B.fit(rowsOf(name), { method: 'reml' });
    assert.ok(f.auc && f.auc.exact, 'fit.auc.exact missing');
    const ref = reference(f);
    assert.ok(Math.abs(f.auc.exact.rg[0] - ref.full) < 1e-8, `full: ${f.auc.exact.rg[0]} vs ${ref.full}`);
    assert.ok(Math.abs(f.auc.exact.rg[1] - ref.part) < 1e-8, `partial: ${f.auc.exact.rg[1]} vs ${ref.part}`);
    // the number shown as "AUC" is unchanged: mada's rule on 0.01..0.99, and on 99 points over the observed range
    const partGrid = Array.from({ length: 99 }, (_, i) => ref.lo + (ref.hi - ref.lo) * i / 98);
    assert.ok(Math.abs(f.auc.rg[0] - madaRule((x) => ref.se(logit(x)), GRID)) < 1e-12);
    assert.ok(Math.abs(f.auc.rg[1] - madaRule((x) => ref.se(logit(x)), partGrid)) < 1e-12);
    // size of the fault: the partial value is 98/99 of the mean (plus trapezoid error); the full value is low
    assert.ok(Math.abs(f.auc.rg[1] - ref.part * 98 / 99) < 2e-4);
    assert.ok(f.auc.exact.rg[0] - f.auc.rg[0] > 0.0005 && f.auc.exact.rg[1] - f.auc.rg[1] > 0.006,
      `mada's rule is low by ${(f.auc.exact.rg[0] - f.auc.rg[0]).toFixed(4)} (AUC) and ${(f.auc.exact.rg[1] - f.auc.rg[1]).toFixed(4)} (partial)`);
    assert.ok(Number.isFinite(f.auc.exact.naive[0]) && Number.isFinite(f.auc.exact.naive[1]));
  });
}

test('fixed-effect fit: no SROC curve, so no exact area either (null, never 0)', () => {
  assert.equal(B.fit(rowsOf('AuditC'), { method: 'fixed' }).auc, null);
});

test('hsroc page: the AUC row keeps mada\'s number and states the exact area in words; export carries auc_exact', () => {
  const data = 'Smith 2018, 80, 40, 20, 160\nJones 2019, 95, 5, 5, 95\nKhan 2020, 60, 30, 40, 170\nLee 2021, 88, 12, 12, 88\nPark 2022, 70, 50, 30, 150\nGarcia 2022, 92, 8, 8, 192\nAhmed 2023, 55, 45, 45, 155';
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: (s) => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  const summary = text(p.el('summary-wrap').innerHTML), r = p.ctx.__almResults();
  assert.match(summary, /area under curve \(AUC\) 0\.909/);                 // mada 0.5.12: 0.9088861674 (hsroc-display-audit4)
  assert.ok(Math.abs(r.auc - 0.9088861674) < 1e-6);
  assert.ok(Number.isFinite(r.auc_exact) && r.auc_exact > r.auc + 0.001, `auc_exact ${r.auc_exact}`);
  assert.match(summary, new RegExp('AUC \\(mada rule\\) 0\\.909; exact area ' + r.auc_exact.toFixed(3).replace('.', '\\.') + '\\.'));   // wording of round 2
  assert.match(summary, /slightly lower figure than the exact area under the same curve over FPR 0 to 1/);
});

test('dta-sroc page and HTA: the exact areas are in the results JSON, the card tooltip and the HTA result', () => {
  const html = readFileSync(new URL('../../../../dta-sroc/index.html', import.meta.url), 'utf8');
  assert.match(html, /auc_exact: b\.auc && b\.auc\.exact \? r6\(b\.auc\.exact\.rg\[0\]\)/);
  assert.match(html, /pauc_exact: b\.auc && b\.auc\.exact \? r6\(b\.auc\.exact\.rg\[1\]\)/);
  assert.match(html, /Exact area under the fitted curve over FPR 0 to 1: /);
  globalThis.AlmDTABivariate = B;
  const F = require('../../../../HTA/src/engine/frontierMeta.js');
  const rows = rowsOf('AuditC').map((r, i) => ({ id: 's' + i, test: 'A', ...r }));
  const f = B.fit(rowsOf('AuditC'), { method: 'reml' }), biv = new F.DTAMetaAnalysis().bivariate(rows), hs = new F.DTAMetaAnalysis().hsroc(rows);
  assert.equal(biv.sroc.auc, f.auc.rg[0]); assert.equal(biv.sroc.aucExact, f.auc.exact.rg[0]); assert.equal(biv.sroc.partialAucExact, f.auc.exact.rg[1]);
  assert.equal(hs.srocCurve.auc, f.auc.rg[0]); assert.equal(hs.srocCurve.aucExact, f.auc.exact.rg[0]);
});

// ---- Round 2 (decision of 24 Dec 2026): the exact area is VISIBLE beside the mada-rule value, both labelled, on
// dta-sroc, hsroc and the HTA diagnostic screen. Each test runs the real page code and checks that the visible
// text is built from fit.auc.exact (a marked engine result must show up in the text), with mada's number unchanged.
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const passAlm = () => { // window.alm stub whose analysisLifecycle returns the page's own render()
  const sink = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : (typeof k === 'symbol' ? undefined : sink)), apply: () => sink, construct: () => sink });
  return new Proxy({ analysisLifecycle: (fn) => fn }, { get: (t, k) => (k in t ? t[k] : (typeof k === 'symbol' ? undefined : sink)) });
};
function dtaSroc(name, mark) {
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js', 'dta-sroc/example-datasets.js'], pick: (s) => s.includes('function statCard'), globals: { alm: passAlm() } });
  if (mark) { const real = p.ctx.AlmDTABivariate.fit; p.ctx.AlmDTABivariate.fit = function () { const f = real.apply(this, arguments); if (f && f.auc && f.auc.exact) f.auc.exact.rg = mark; return f; }; }
  p.ctx.__almRestore({ data: EX[name].data, title: 't', method: 'reml', cc: '', cov: '' });
  return text(p.el('stats-wrap').innerHTML);
}

for (const [name, card, exact] of [['AuditC', '0.887 (0.861)', ['0.888', '0.870']], ['IAQ', '0.974 (0.968)', ['0.981', '0.978']], ['skin_tests', '0.810 (0.635)', ['0.812', '0.641']]]) {
  test(`dta-sroc page, ${name}: a visible line gives "AUC (mada rule) ...; exact area ..." and the same for the partial AUC`, () => {
    const f = B.fit(rowsOf(name), { method: 'reml' }), ref = reference(f);
    // the expected exact figures come from the independent midpoint rule, not from the engine
    assert.deepEqual([ref.full.toFixed(3), ref.part.toFixed(3)], exact);
    const shown = dtaSroc(name), [mada, pmada] = card.replace(')', '').split(' (');
    assert.ok(shown.includes('AUC (partial AUC) ' + card), 'the card keeps the numbers mada prints: ' + shown.slice(0, 300));
    assert.match(shown, new RegExp(esc(`AUC (mada rule) ${mada}; exact area ${exact[0]}.`)), shown);
    assert.match(shown, new RegExp(esc(`Partial AUC (mada rule) ${pmada}; exact ${exact[1]}`)), shown);
  });
}

test('dta-sroc page: the visible exact figures are fit.auc.exact.rg (a marked engine value appears; mada\'s numbers do not move)', () => {
  const shown = dtaSroc('AuditC', [0.123456, 0.654321]);
  assert.match(shown, /AUC \(mada rule\) 0\.887; exact area 0\.123\./, shown);
  assert.match(shown, /Partial AUC \(mada rule\) 0\.861; exact 0\.654/, shown);
  assert.ok(shown.includes('AUC (partial AUC) 0.887 (0.861)'));
});

test('dta-sroc page: no AUC line when there is no curve (fixed-effect fit), and the line is not inside the frozen extras panel', () => {
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js', 'dta-sroc/example-datasets.js'], pick: (s) => s.includes('function statCard'), globals: { alm: passAlm() } });
  p.ctx.__almRestore({ data: EX.AuditC.data, title: 't', method: 'fixed', cc: '', cov: '' });
  const shown = text(p.el('stats-wrap').innerHTML);
  assert.match(shown, /Summary Se/); assert.doesNotMatch(shown, /mada rule|exact area/);
  // the note is written by the main page script into #stats-wrap; plus-bivariate.js / plus-ui.js (pixel-frozen) know nothing of it
  for (const f of ['dta-sroc/plus-bivariate.js', 'dta-sroc/plus-ui.js']) assert.doesNotMatch(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), /exact area|auc-exact/);
});

// Second review (REVIEW_C #1635, nits 1 and 2). mada's AUC.reitsma cuts the observed false-positive range to
// 0.01 .. 0.99 (obsfprrange[1] <- max(0.01, .), obsfprrange[2] <- min(0.99, .)), and so does the exact partial figure.
// The cut applies in four of the six mada examples, so the visible line must say so.
test('dta-sroc page: the visible line says the partial range is cut to FPR 0.01 to 0.99 as in mada', () => {
  const cutApplies = Object.keys(EX).filter((n) => { const r = B.fit(rowsOf(n), { method: 'reml' }).rawFpr; return Math.min(...r) < 0.01 || Math.max(...r) > 0.99; });
  assert.deepEqual(cutApplies.sort(), ['Dementia', 'IAQ', 'skin_tests', 'smoking']);
  for (const name of ['AuditC', 'IAQ']) {
    const shown = dtaSroc(name);
    assert.ok(shown.includes('(mean sensitivity over the observed false-positive range, cut to 0.01 to 0.99 as in mada).'), shown);
  }
  // the cut matters for the number: without it the IAQ mean is taken from the smallest observed FPR and differs in the 3rd decimal
  const f = B.fit(rowsOf('IAQ'), { method: 'reml' }), lo = Math.min(...f.rawFpr), hi = Math.max(...f.rawFpr);
  assert.ok(lo < 0.01 && hi < 0.99);
  const mean = (a, b) => { let t = 0; const N = 2e5; for (let i = 0; i < N; i++) { const x = a + (b - a) * (i + 0.5) / N; t += 1 / (1 + Math.exp(-(f.srocIntercept + f.srocSlope * Math.log(x / (1 - x))))); } return t / N; };
  assert.ok(Math.abs(f.auc.exact.rg[1] - mean(0.01, hi)) < 1e-6 && Math.abs(mean(lo, hi) - mean(0.01, hi)) > 5e-4, `${f.auc.exact.rg[1]} ${mean(0.01, hi)} ${mean(lo, hi)}`);
});

test('dta-sroc page: when there is no exact partial figure (all observed FPR below 0.01) the tooltip does not print a dash for it', () => {
  // FP 1 to 3 of about 1000: the observed range lies below the cut, so lo > hi and the exact partial mean is NaN
  const rows = [[40, 1, 10, 999], [35, 2, 15, 998], [45, 3, 5, 997], [30, 1, 20, 1199], [42, 2, 8, 1098], [38, 3, 12, 1297]];
  const f = B.fit(rows.map((a) => ({ tp: a[0], fp: a[1], fn: a[2], tn: a[3] })), { method: 'reml' });
  assert.ok(Math.max(...f.rawFpr) < 0.01 && Number.isNaN(f.auc.exact.rg[1]) && Number.isFinite(f.auc.exact.rg[0]));
  const p = loadPage('dta-sroc/index.html', { shared: ['shared/dta-bivariate.js', 'dta-sroc/example-datasets.js'], pick: (s) => s.includes('function statCard'), globals: { alm: passAlm() } });
  p.ctx.__almRestore({ data: rows.map((a, i) => `S${i + 1}, ${a.join(', ')}`).join('\n'), title: 't', method: 'reml', cc: '', cov: '' });
  const html = p.el('stats-wrap').innerHTML, title = (html.match(/title="(As R prints them[^"]*)"/) || [])[1] || '';
  assert.match(title, /Exact area under the fitted curve over FPR 0 to 1: 0\.\d{3}/, html.slice(0, 1500));
  assert.doesNotMatch(title, /range: (--|—|–|NaN)/, title);
  assert.match(title, /no exact partial figure: every observed false-positive rate is below 0\.01 or above 0\.99/i, title);
  const shown = text(html);
  assert.match(shown, /AUC \(mada rule\) 0\.\d{3}; exact area 0\.\d{3}\./);
  assert.doesNotMatch(shown, /Partial AUC \(mada rule\)/);
});

test('hsroc page: row and chips show both figures, labelled, from fit.auc.exact; the DL fallback (k = 3) shows neither', () => {
  const data = 'Smith 2018, 80, 40, 20, 160\nJones 2019, 95, 5, 5, 95\nKhan 2020, 60, 30, 40, 170\nLee 2021, 88, 12, 12, 88\nPark 2022, 70, 50, 30, 150\nGarcia 2022, 92, 8, 8, 192\nAhmed 2023, 55, 45, 45, 155';
  const load = (d, mark) => {
    const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: (s) => s.includes('"hsroc-v1"') });
    if (mark) { const real = p.ctx.AlmDTABivariate.fit; p.ctx.AlmDTABivariate.fit = function () { const f = real.apply(this, arguments); if (f && f.auc && f.auc.exact) f.auc.exact.rg = mark; return f; }; }
    p.ctx.__almRestore({ data: d, title: 't' });
    return { summary: text(p.el('summary-wrap').innerHTML), chips: text(p.el('stats-wrap').innerHTML) };
  };
  // independent value: midpoint rule on the Rutter-Gatsonis line of the ML fit the page uses
  const rows = data.split('\n').map((l) => { const q = l.split(',').map((v) => v.trim()); return { tp: +q[1], fp: +q[2], fn: +q[3], tn: +q[4] }; });
  const ref = reference(B.fit(rows, { method: 'ml' }));
  assert.equal(ref.full.toFixed(3), '0.910');
  const a = load(data);
  assert.match(a.summary, /AUC \(mada rule\) 0\.909; exact area 0\.910\./, a.summary);
  assert.match(a.chips, /SROC AUC 0\.909/); assert.match(a.chips, /Exact SROC area 0\.910/, a.chips);
  const m = load(data, [0.123456, 0.5]);
  assert.match(m.summary, /AUC \(mada rule\) 0\.909; exact area 0\.123\./); assert.match(m.chips, /Exact SROC area 0\.123/);
  const k3 = load(data.split('\n').slice(0, 3).join('\n'));
  assert.doesNotMatch(k3.summary + k3.chips, /mada rule|[Ee]xact (SROC )?area/);
});

test('HTA diagnostic screen: "AUC (mada rule) ...; exact area ..." is shown under the AUC for the bivariate and HSROC models', async () => {
  const htaHtml = readFileSync(new URL('../../../../HTA/index.html', import.meta.url), 'utf8');
  assert.match(htaHtml, /id="dta-auc"[\s\S]{0,400}id="dta-auc-exact"/, 'HTA/index.html needs a visible #dta-auc-exact line inside the AUC card');
  const els = {}; const el = (id) => (els[id] = els[id] || { id, textContent: '', value: '', hidden: true, style: {}, addEventListener() {} });
  globalThis.document = { getElementById: el, addEventListener() {}, querySelectorAll: () => [] };
  globalThis.AlmDTABivariate = B;
  const { AdvancedFeaturesUI } = require('../../../../HTA/src/ui/advancedUI.js');
  const F = require('../../../../HTA/src/engine/frontierMeta.js');
  const csv = 'study,tp,fp,fn,tn\n' + rowsOf('AuditC').map((r, i) => `s${i},${r.tp},${r.fp},${r.fn},${r.tn}`).join('\n');
  const run = async (model, engine, input = csv) => {
    // Keep the same DOM so a model switch or invalid input must clear the previous label.
    el('dta-data-input').value = input; el('dta-model').value = model;
    const ui = Object.create(AdvancedFeaturesUI.prototype);
    Object.assign(ui, { app: { showToast(msg, kind) { if (kind === 'error') throw new Error(msg); } }, dtaEngine: engine || new F.DTAMetaAnalysis(), showMethodNote() {}, renderDTASROCChart() {} });
    await ui.runDTAMetaAnalysis();
    return { auc: el('dta-auc').textContent, exact: el('dta-auc-exact').textContent, hidden: el('dta-auc-exact').hidden };
  };
  for (const model of ['bivariate', 'hsroc']) {
    const r = await run(model);
    assert.equal(r.auc, '0.887', model);                                    // mada: 0.8867 (hta-frontier-dta-r-validation.json)
    assert.equal(r.exact, 'AUC (mada rule) 0.887; exact area 0.888', model); // 0.888 = midpoint rule above (AuditC)
    assert.equal(r.hidden, false, model);
  }
  // produced from the engine's aucExact field, not recomputed in the screen
  const real = new F.DTAMetaAnalysis();
  const marked = { bivariate: (d) => { const o = real.bivariate(d); o.sroc.aucExact = 0.123456; return o; }, hsroc: (d) => real.hsroc(d), networkDTA: (d, o) => real.networkDTA(d, o) };
  assert.equal((await run('bivariate', marked)).exact, 'AUC (mada rule) 0.887; exact area 0.123');
  // no exact area available (engine gives none): the line is hidden, never "N/A" beside a number
  const none = { bivariate: (d) => { const o = real.bivariate(d); o.sroc.aucExact = NaN; return o; } };
  const n = await run('bivariate', none);
  assert.equal(n.hidden, true); assert.equal(n.exact, '');
  for (const model of ['bivariate', 'hsroc', 'network-dta']) {
    await run('bivariate');
    const fallback = await run(model, undefined, csv.split('\n').slice(0, 4).join('\n'));
    assert.equal(fallback.hidden, true, model);
    assert.equal(fallback.exact, '', model);
  }
  await run('bivariate');
  const network = await run('network-dta');
  assert.equal(network.hidden, true); assert.equal(network.exact, '');
  await run('bivariate');
  const invalid = await run('bivariate', undefined, 'study,tp,fp,fn,tn\nbad,-1,0,0,0');
  assert.equal(invalid.auc, '-'); assert.equal(invalid.hidden, true); assert.equal(invalid.exact, '');
});
