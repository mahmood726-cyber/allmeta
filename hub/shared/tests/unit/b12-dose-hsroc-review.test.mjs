// Review b12: dosehtml, dose-response-ma and the hsroc zero-cell footnote.
// Drives the shipped pages. R values: R 4.6.0, dosresmeta 2.2.0, mada; the call is beside each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = p => readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) < tol, `${what}: ${got}, R gives ${want}`);

// ---------------------------------------------------------------- dosehtml
const PRO = 'dosehtml/dose-response-pro.html';
// Report case: flat effect 0.30 at one exposed dose per study.
// R: dosresmeta(logRR~dose, type="ci", method="mm") -> RR per unit 1.0148 [1.0063, 1.0235]; the page gave 1.0000.
const ONE_DOSE = 'id,author,type,dose,cases,n,logRR,se\n' + [[1, 10], [2, 20], [3, 30]]
  .map(([i, d]) => `${i},S${i},ci,0,100,1000,0,NA\n${i},S${i},ci,${d},130,1000,0.30,0.1`).join('\n');

function pro(data) {
  const p = loadPage(PRO, { shared: ['shared/upper-tail.js'], pick: s => s.includes('function solveGLS(') });
  p.el('dataInput').value = data;
  p.run = s => vm.runInContext(s, p.ctx);
  return p;
}

test('dosehtml: running an analysis refuses, keeps no result and shows no number', () => {
  const p = pro(ONE_DOSE);
  p.run("currentMainModel = 'linear'; analysisResults = { points: [], results: {} }");
  p.el('statStudies').textContent = '3';
  p.run('runAnalysis()');
  assert.equal(p.run('analysisResults'), null);
  assert.equal(p.el('statStudies').textContent, '-');
  assert.match(p.el('analysisStatusBadge').textContent, /does not fit curves/i);
});

test('dosehtml: the page says it does not fit, links to dose-response-ma, and has no control that fits', () => {
  const body = read(PRO).split('<body>')[1].split('<script')[0];
  assert.match(text(body), /This page does not fit curves/);
  const link = body.match(/href="(\.\.\/dose-response-ma\/)"/);
  assert.ok(link, 'no link to ../dose-response-ma/');
  assert.ok(existsSync(path.join(ROOT, 'dosehtml', link[1], 'index.html')));
  const calls = [...body.matchAll(/on(?:click|change|input)="([A-Za-z]+)/g)].map(m => m[1]);
  const harmless = ['switchTab', 'showAuditLog', 'toggleTheme', 'loadSampleData', 'clearData', 'importCSV', 'document'];
  assert.deepEqual(calls.filter(c => !harmless.includes(c)), []);
});

test('dosehtml: no parity or published-validation claim', () => {
  const src = read(PRO);
  for (const claim of ['External dosresmeta parity', 'dosresmeta vignette', 'VALIDATION_CASES', 'Corrected GLS', 'validated R code'])
    assert.ok(!src.includes(claim), claim);
  for (const p of ['dosehtml/index.html', 'dosehtml/e156-submission/assets/index.html', 'dosehtml/README.md'])
    assert.doesNotMatch(read(p), /120\/120|matching r accuracy|beats_r/i, p);
  const hub = read('hub/projects.js'), at = hub.indexOf('"./dosehtml/dose-response-pro.html"');
  assert.ok(at > 0);
  assert.doesNotMatch(hub.slice(at, hub.indexOf('\n  }', at)), /validat/i);
});

test('dosehtml: a dose-0 row with its own effect keeps it', () => {
  // R: dose 10 is the reference; RR(0 v 10) = exp(0.40) = 1.4918, so the row is not a reference row.
  const p = pro('');
  const rows = p.ctx.parseCSV('id,author,type,dose,cases,n,logRR,se\n1,A,ci,0,60,400,0.40,0.15\n1,A,ci,10,50,500,0,0\n1,A,ci,30,70,480,0.35,0.16\n2,B,ci,0,60,400,,\n2,B,ci,10,50,500,0.2,0.1');
  assert.equal(rows[0].logRR, 0.4);
  assert.equal(rows[0].se, 0.15);
  assert.equal(rows[3].logRR, 0); // a blank dose-0 row is still the reference
  assert.equal(rows[3].se, 0);
});

test('dosehtml: the data preview shows only typed effects', () => {
  const p = pro('id,author,type,dose,cases,n,logRR,se\n1,A,cc,0,20,100,0,NA\n1,A,cc,10,40,100,,');
  p.run('updateDataPreview()');
  // log(0.4/0.2) = 0.693 is a log risk ratio, but the row says case-control (log odds ratio 0.981).
  assert.doesNotMatch(p.el('dataPreview').innerHTML, /0\.693/);

  // equal rates: the count-derived effect is 0, so a test on the value let it through with its SE
  // sqrt(1/40 - 1/200 + 1/20 - 1/100) = 0.2449, neither of them typed and the SE from a risk ratio
  const eq = pro('id,author,type,dose,cases,n,logRR,se\n1,A,cc,0,20,100,0,0\n1,A,cc,10,40,200,,\n2,B,cc,0,20,100,0,0\n2,B,cc,10,40,200,,');
  eq.run('updateDataPreview()');
  const cells = r => [...eq.el('dataPreview').innerHTML.split('<tr>')[r + 2].matchAll(/<td>([^<]*)<\/td>/g)].map(m => m[1]);
  assert.doesNotMatch(eq.el('dataPreview').innerHTML, /0\.2449/);
  for (const r of [1, 3]) assert.deepEqual(cells(r).slice(6), ['', ''], 'row ' + (r + 1));
  for (const r of [0, 2]) assert.deepEqual(cells(r).slice(6), ['0', '0'], 'typed reference row ' + (r + 1));
  // a reference row the page identified itself (dose 0, effect left blank) is shown as the reference, 0 and 0;
  // without a dose-0 row the page's stand-in reference is not identified, so it is not shown as one
  const ref = pro('id,author,type,dose,cases,n,logRR,se\n1,A,ci,0,20,100,,\n1,A,ci,10,40,200,,\n2,B,ci,5,20,100,,\n2,B,ci,10,40,200,,');
  ref.run('updateDataPreview()');
  const rcells = r => [...ref.el('dataPreview').innerHTML.split('<tr>')[r + 2].matchAll(/<td>([^<]*)<\/td>/g)].map(m => m[1]);
  assert.deepEqual(rcells(0).slice(6), ['0', '0']);
  for (const r of [1, 2, 3]) assert.deepEqual(rcells(r).slice(6), ['', ''], 'row ' + (r + 1));
});

test('dosehtml: every old copy shows only the notice (v19 printed the same made-up result for any data)', () => {
  const names = ['v18.1-ultimate', 'v18.2-ultimate', 'v18.3-fixed', 'v19.0'].map(v => `dose-response-pro-${v}.html`);
  const pages = [...names.map(n => 'dosehtml/' + n), ...[...names, 'dose-response-pro.html'].map(n => 'dosehtml/e156-submission/assets/' + n)];
  for (const p of pages) {
    const top = read(p).split('<body>')[1].slice(0, 1200);
    assert.ok(top.includes('body > *:not(#fit-notice) { display: none !important; }'), p);
    const href = top.match(/href="([^"]*dose-response-ma\/)"/);
    assert.ok(href && existsSync(path.join(ROOT, path.dirname(p), href[1], 'index.html')), p + ': link');
  }
});

// ---------------------------------------------------------------- dose-response-ma
const AGE = { 1: 50, 2: 55, 3: 60, 4: 62, 5: 65, 6: 70 };
function drma(edit = () => {}, modval = '') {
  const html = read('dose-response-ma/index.html');
  const els = new Map();
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) els.set(id, {
    id, value: '', checked: false, hidden: true, innerHTML: '', textContent: '', options: [],
    matches: () => id.startsWith('f-'), addEventListener() {}, dispatchEvent: () => true, querySelector: () => null,
  });
  const $ = id => { assert.ok(els.has(id), 'no element ' + id); return els.get(id); };
  Object.assign($('f-shape'), { value: 'linear' }); $('f-cov').value = 'gl'; $('f-proc').value = '2stage'; $('f-method').value = 'REML';
  $('f-method').options = ['REML', 'ML', 'MM', 'FE', 'PM', 'DL'].map(value => ({ value }));
  const c = vm.createContext({
    document: { readyState: 'complete', getElementById: $, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    Event: class { constructor(type) { this.type = type; } },
  });
  c.window = c;
  let run;
  c.alm = { plotExport() {}, analysisLifecycle(fn) { run = fn; return fn; } };
  for (const f of ['shared/ma-core.js', 'shared/dose-response.js']) vm.runInContext(read(f), c, { filename: f });
  const src = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].find(m => !/src=/.test(m[1]) && m[2].includes('function analyse()'))[2];
  vm.runInContext(src, c, { filename: 'dose-response-ma/index.html' });
  $('f-data').value = $('f-data').value.split('\n').map(l => l.startsWith('#') ? l : `${l}, ${AGE[l.split(',')[0]]}`).join('\n');
  $('f-mod').checked = true; $('f-modval').value = modval; $('f-pdoses').value = '50.1';
  edit($);
  run();
  return { $, last: () => c._almLastDoseResponse() };
}

test('dose-response-ma: a blank covariate value predicts at the mean covariate and says so', () => {
  const p = drma(), r = p.last();
  assert.ok(r, text(p.$('msgs').innerHTML));
  // r <- dosresmeta(logrr~dose, id=id, type=type, cases=cases, n=n, data=alcohol_cvd, se=se, mod=~age, method="reml")
  // age = 50,55,60,62,65,70 by study; X = cbind(50.1, 50.1*mean(age)); exp(X %*% coef(r) -/+ qnorm(.975)*se)
  near(r.covariateValue, 60.3333333, 1e-6, 'covariate');
  near(r.predictions[0].rr, 0.7423209512, 2e-3, 'RR');
  near(r.predictions[0].lo, 0.4172957371, 2e-3, 'lower');
  near(r.predictions[0].hi, 1.3205032918, 4e-3, 'upper');
  assert.match(p.$('pred-cov').textContent, /at covariate = 60\.3333 \(the mean of the studies/);
});

test('dose-response-ma: a typed covariate value (0 included) is used and named; no covariate, no line', () => {
  const z = drma(() => {}, '0');
  assert.equal(z.last().covariateValue, 0);
  assert.match(z.$('pred-cov').textContent, /at covariate = 0\.$/);
  const plain = drma($ => { $('f-mod').checked = false; });
  assert.equal(plain.$('pred-cov').textContent, '');
  assert.equal(plain.last().covariateValue, null);
});

// ---------------------------------------------------------------- hsroc
const ZERO = 'A,20,0,5,60\nB,30,4,6,80\nC,45,9,5,90\nD,18,3,9,50\nE,60,12,8,120';
function hsroc(data) {
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js', 'shared/upper-tail.js', 'shared/threshold-screen.js'], pick: s => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  return { r: p.ctx.__almResults(), table: text(p.el('per-study-wrap').innerHTML) };
}

test('hsroc: with a zero cell, the listed logits and the footnote match the model (0.5 in every study)', () => {
  const { r, table } = hsroc(ZERO);
  // reitsma(d, method="ml"), correction.control="all": sensitivity 0.82005500105, FPR 0.07494320602 ("single": 0.8260, 0.0696)
  near(r.pool_se, 0.82005500105, 1e-5, 'Se');
  near(1 - r.pool_sp, 0.07494320602, 1e-5, 'FPR');
  // log((TP+.5)/(FN+.5)), log((FP+.5)/(TN+.5))
  const se = [1.3156767939, 1.5459245067, 2.1129642337, 0.6664789335, 1.9625772015];
  const fpr = [-4.795790546, -2.884179788, -2.254058052, -2.669210368, -2.265921109];
  r.rows.forEach((row, i) => { near(row.logitSe, se[i], 1e-6, 'logit Se'); near(row.logitFPR, fpr[i], 1e-6, 'logit FPR'); assert.equal(row.corrected, 1); });
  assert.match(table, /A\*/); assert.doesNotMatch(table, /B\*/);
  assert.match(table, /0\.5 is added to every cell of every study/);
});

test('hsroc: without a zero cell nothing is corrected; the k = 3 fallback still corrects only its zero study', () => {
  const none = hsroc(ZERO.replace('A,20,0,', 'A,20,1,'));
  assert.ok(none.r.rows.every(x => x.corrected === 0));
  assert.doesNotMatch(none.table, /zero cell/);
  const k3 = hsroc(ZERO.split('\n').slice(0, 3).join('\n'));
  assert.deepEqual([...k3.r.rows].map(x => x.corrected), [1, 0, 0]);
  assert.match(k3.table, /every cell of that study/);
});

test('hsroc: SROC study points use the same correction as the table (every study once any cell is zero)', () => {
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js', 'shared/upper-tail.js', 'shared/threshold-screen.js'], pick: s => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data: ZERO, title: 't' });
  const tips = [...p.el('sroc-host').innerHTML.matchAll(/<title>([^<]*): Se=([\d.]+)%, Sp=([\d.]+)%<\/title>/g)].map(m => [m[1], +m[2], +m[3]]).filter(t => !t[0].startsWith("Summary"));
  assert.equal(tips.length, 5);
  // (TP+.5)/(TP+FN+1) and (TN+.5)/(TN+FP+1): B 30.5/37 = 82.4%, 80.5/85 = 94.7% (uncorrected: 83.3%, 95.2%)
  assert.deepEqual(tips[1], ['B', 82.4, 94.7]);
  const r = p.ctx.__almResults();
  tips.forEach(([, se, sp], i) => { near(se, 100 * r.rows[i].Se, 0.051, 'Se'); near(sp, 100 * r.rows[i].Sp, 0.051, 'Sp'); });
});
