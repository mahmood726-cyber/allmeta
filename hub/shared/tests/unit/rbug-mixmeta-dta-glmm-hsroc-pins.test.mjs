// Pins from the bench of allmeta against the mixmeta 1.2.2 fault register (lane dta): behaviour of
// dta-glmm (bivariate binomial model, copula panel) and hsroc that did not show the register's faults
// on the tested inputs. References: R 4.5.1 in webR, mada 0.5.12. hsroc rows are TP, FP, FN, TN.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const G = require(path.join(ROOT, 'shared/dta-glmm.js'));
const Cop = require(path.join(ROOT, 'dta-glmm/copula.js'));
const r = (tp, fn, fp, tn) => ({ tp, fn, fp, tn });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const BASE = [r(40, 10, 10, 90), r(80, 30, 5, 95), r(20, 2, 30, 70), r(60, 25, 12, 188), r(100, 9, 40, 60)];

// ---- class B (rows 2, 3): a study that reports one group only -----------------------------------------
// Its unreported specificity must not enter as an observed value. With the random effect of the missing
// outcome integrated out, the study contributes the one-dimensional marginal
//   log Integral Binomial(45; 50, expit(muA + sdA z)) phi(z) dz,
// computed here by Simpson's rule on 40,001 points, whatever muB and the covariance are.
test('B: a sensitivity-only study adds exactly its one-outcome marginal likelihood', () => {
  const par = { muA: 1.2, muB: 2.0, l11: 0.7, l21: -0.3, l22: 0.5 }, extra = r(45, 5, 0, 0);
  const lchoose = (n, k) => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i); return s; };
  const N = 40000, a = -10, b = 10, h = (b - a) / N; let sum = 0;
  for (let i = 0; i <= N; i++) {
    const z = a + i * h, eta = par.muA + par.l11 * z, lp = -Math.log1p(Math.exp(-eta)), lq = -Math.log1p(Math.exp(eta));
    const v = Math.exp(lchoose(50, 45) + 45 * lp + 5 * lq - 0.5 * z * z) / Math.sqrt(2 * Math.PI);
    sum += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * v;
  }
  const marginal = Math.log(sum * h / 3);
  const diff = G.logLikAt(BASE.concat([extra]), par, 25) - G.logLikAt(BASE, par, 25);
  near(diff, marginal, 1e-9, 'contribution of the one-group study');
  // and it does not depend on the parameters of the outcome it did not report
  const par2 = Object.assign({}, par, { muB: -1, l22: 2 });
  near(G.logLikAt(BASE.concat([extra]), par2, 25) - G.logLikAt(BASE, par2, 25), marginal, 1e-9, 'independent of muB and l22');
  const f = G.fit(BASE.concat([extra]));
  assert.equal(f.nobs, 11); assert.equal(f.studies[5].spec, null);
});

test('B: copula panel, a one-group study does not depend on the unreported margin or on Kendall tau', () => {
  const d = { TP: [40, 80, 20, 60, 100, 45], FN: [10, 30, 2, 25, 9, 5], FP: [10, 5, 30, 12, 40, 0], TN: [90, 95, 70, 188, 60, 0] };
  const d5 = { TP: d.TP.slice(0, 5), FN: d.FN.slice(0, 5), FP: d.FP.slice(0, 5), TN: d.TN.slice(0, 5) };
  const c1 = Cop.negLogLik('norm', 'bvn', [0.8, 0.85, 0.7, 0.9, -0.4], d) - Cop.negLogLik('norm', 'bvn', [0.8, 0.85, 0.7, 0.9, -0.4], d5);
  const c2 = Cop.negLogLik('norm', 'bvn', [0.8, 0.6, 0.7, 0.3, 0.5], d) - Cop.negLogLik('norm', 'bvn', [0.8, 0.6, 0.7, 0.3, 0.5], d5);
  near(c1, c2, 1e-10, 'one-group contribution');
});

// ---- class H (rows 14, 42): degenerate input ------------------------------------------------------------
test('H: dta-glmm refuses one study, a row of four zeros, and fewer than two studies per group', () => {
  assert.throws(() => G.fit([r(40, 10, 10, 90)]), /At least two studies with diseased participants and two with non-diseased/);
  assert.throws(() => G.fit([r(40, 10, 10, 90), r(80, 20, 5, 95), r(0, 0, 0, 0)]), /Study 3: all four cells are 0/);
  assert.throws(() => G.fit([r(40, 10, 10, 90), r(0, 0, 5, 95), r(0, 0, 8, 80)]), /At least two studies/);
  assert.throws(() => G.fit([r(40, 10, 10, 90), r(80, 20, 5.5, 95)]), /whole number/);
  assert.throws(() => Cop.fit({ TP: [40, 80], FN: [10, 20], FP: [10, 5], TN: [90, 95] }, 'norm', 'bvn'), /At least 3 studies/);
  assert.throws(() => Cop.fit({ TP: [40, 80, 0, 0], FN: [10, 20, 0, 0], FP: [0, 0, 5, 9], TN: [0, 0, 95, 80] }, 'norm', 'bvn'), /no study observes both outcomes/);
});

test('H: with two or three studies dta-glmm reports the boundary and never a variance left at its starting value', () => {
  for (const s of [[r(40, 10, 10, 90), r(80, 20, 5, 95)], [r(40, 10, 10, 90), r(80, 20, 5, 95), r(20, 5, 30, 70)]]) {
    const f = G.fit(s);
    assert.equal(f.between.onBoundary, true);
    assert.ok(f.between.varSens < 1e-10, 'equal sensitivities: variance 0, not the start value 0.09');
    near(f.sens.estimate, 0.8, 1e-6, 'sensitivity');
  }
});

// ---- class G (rows 11, 13): information criteria --------------------------------------------------------
test('G: dta-glmm AIC and BIC use 5 parameters and log(number of binomial observations), as lme4', () => {
  const f = G.fit(BASE);
  near(f.AIC, -2 * f.logLik + 10, 1e-12, 'AIC'); near(f.BIC, -2 * f.logLik + 5 * Math.log(10), 1e-12, 'BIC'); assert.equal(f.nobs, 10);
  const g = G.fit(BASE.concat([r(45, 5, 0, 0)]));
  near(g.BIC, -2 * g.logLik + 5 * Math.log(11), 1e-12, 'BIC with a one-group study');
});

// ---- class J (row 25): confidence level labels -----------------------------------------------------------
// The page's own inline script, run at one confidence level; returns what it wrote into the result area.
function glmmPage(level) {
  const els = new Map(), get = id => { if (!els.has(id)) els.set(id, { value: '', innerHTML: '', textContent: '', disabled: false, on: {},
    addEventListener(k, fn) { this.on[k] = fn; } }); return els.get(id); };
  const ctx = vm.createContext({ console, document: { getElementById: get, addEventListener() {}, dispatchEvent() {}, querySelectorAll: () => [] }, Event: function () {}, setTimeout: () => 0 });
  ctx.window = ctx; ctx.alm = { analysisLifecycle: fn => fn };
  for (const f of ['shared/dta-glmm.js', 'dta-glmm/page-kit.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
  const html = fs.readFileSync(path.join(ROOT, 'dta-glmm/index.html'), 'utf8');
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(x => x.includes('__almDtaGlmm'));
  get('f-data').value = 'study,TP,FN,FP,TN\n' + BASE.map((d, i) => `s${i},${d.tp},${d.fn},${d.fp},${d.tn}`).join('\n');
  get('f-nagq').value = '1'; get('f-level').value = level;
  vm.runInContext(script, ctx);
  get('btn-run').on.click();
  return { out: get('result').innerHTML + get('studies').innerHTML, level: ctx.__almDtaGlmm && ctx.__almDtaGlmm.fit.level };
}

test('J: dta-glmm offers 90%, 95% and 99% only, and each is the level its labels show', () => {
  const html = fs.readFileSync(path.join(ROOT, 'dta-glmm/index.html'), 'utf8');
  const sel = html.match(/<select id="f-level">([\s\S]*?)<\/select>/)[1];
  assert.deepEqual([...sel.matchAll(/value="([^"]+)"[^>]*>([^<]+)</g)].map(m => m[1] + '=' + m[2]), ['0.9=90%', '0.95=95%', '0.99=99%']);
  for (const [value, label] of [['0.9', '90'], ['0.95', '95'], ['0.99', '99']]) {
    const r = glmmPage(value);
    assert.equal(r.level, +value, 'the fit used the chosen level');
    const shown = [...r.out.matchAll(/(\d+(?:\.\d+)?)% (?:confidence interval|CI\b)|(\d+(?:\.\d+)?)% intervals/g)].map(m => m[1] || m[2]);
    assert.ok(shown.length >= 3, 'the result area labels its intervals: ' + shown);
    for (const s of shown) assert.equal(s, label, 'a label says ' + s + '% when ' + label + '% was chosen');
  }
});

// ---- hsroc -----------------------------------------------------------------------------------------------
function hsroc(data) {
  const p = loadPage('hsroc/index.html', { shared: ['shared/upper-tail.js', 'shared/threshold-screen.js', 'shared/dta-bivariate.js'], pick: s => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  return { r: p.ctx.__almResults(), summary: text(p.el('summary-wrap').innerHTML), table: text(p.el('per-study-wrap').innerHTML) };
}
const K4A = 'A, 20, 2, 1, 52\nB, 34, 2, 12, 50\nC, 37, 3, 0, 75\nD, 74, 25, 17, 43';
const EXAMPLE = 'Smith 2018, 80, 40, 20, 160\nJones 2019, 95, 5, 5, 95\nKhan 2020, 60, 30, 40, 170\nLee 2021, 88, 12, 12, 88\nPark 2022, 70, 50, 30, 150\nGarcia 2022, 92, 8, 8, 192\nAhmed 2023, 55, 45, 45, 155';

// class A (row 1): hsroc shows the ML fit. On K4A the REML fit of the same engine stops 0.41 below its
// maximum; the ML fit is at its maximum (mada ML = mixmeta 27-start maximum, logLik 9.99047).
test('A: hsroc (ML) equals mada::reitsma(method = "ml") on its example and on a 4-study set that traps REML', () => {
  const a = hsroc(EXAMPLE).r; near(a.pool_se, 0.80580854, 2e-6, 'example sensitivity'); near(a.pool_sp, 1 - 0.13109974, 2e-6, 'example specificity');
  const b = hsroc(K4A).r; near(b.pool_se, 0.80046156, 2e-6, 'K4A sensitivity'); near(b.pool_sp, 1 - 0.090894531, 2e-6, 'K4A specificity');
  assert.equal(b.model, 'bivariate-ML');
});

// class H (rows 14, 15): one or two studies give no result; three give a labelled fallback, not the bivariate model
test('H: hsroc shows nothing for one or two studies and names the fallback model for three', () => {
  for (const k of [1, 2]) {
    const o = hsroc(EXAMPLE.split('\n').slice(0, k).join('\n'));
    assert.equal(o.summary, ''); assert.match(o.table, /Need at least 3 studies/); assert.equal(o.r.pool_se, null); assert.equal(o.r.model, null);
  }
  const three = hsroc(EXAMPLE.split('\n').slice(0, 3).join('\n'));
  assert.match(three.summary, /univariate DerSimonian-Laird per margin .* not the bivariate model/);
  assert.equal(three.r.model, 'univariate-DL'); assert.equal(three.r.auc, null);
});
