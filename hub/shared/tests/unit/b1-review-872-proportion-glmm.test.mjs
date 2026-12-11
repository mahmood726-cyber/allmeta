// Independent review of PR #872 (proportion-ma GLMM fitted in the browser).
//
// 1. Very large studies (n ~ 5e5 - 1e7 per study) were refused as "The optimiser did not reach a stationary point".
//    The Newton optimiser and the final stationarity check used finite differences with a fixed step of 1e-3 in
//    tau and mu. With n ~ 1e6 the natural scale of the deviance in tau ((sum W^2)^(-1/4), W = n p (1 - p)) and in mu
//    (1 / sqrt(sum W)) is ~1e-3 or less, so the stencil no longer sees a quadratic and the gradient was wrong by
//    O(1-10). The step now shrinks to a tenth of those scales (unchanged, 1e-3, below n ~ 4e4).
//    R 4.5.1, meta 8.3-0, metafor 4.8-0, lme4 2.0-1 (webR):
//    (a) rma.glmm(measure = "PLO", xi, ni, nAGQ, control = list(glmerCtrl = list(optimizer = "bobyqa", tolPwrss = tp,
//        optCtrl = list(maxfun = 1e5, rhoend = 1e-10)))), tp the smallest of 1e-12, 1e-10, 1e-8, 1e-7 that fits:
//        N5E5 nAGQ 7 (tp 1e-7): b -0.91258692362959881  se 0.00078093931989495441  tau2 2.8468783061508765e-07
//        N5E5 nAGQ 1 (tp 1e-7): b -0.91258692367171068  se 0.00078093882628780848  tau2 2.8467065900437326e-07
//        N1E7 nAGQ 7 (tp 1e-8): b -0.011250667931612227 se 0.10953167996706195     tau2 0.14456807427462376
//        N1E7 nAGQ 1 (tp 1e-8): b -0.011252853604901603 se 0.1097607111533476      tau2 0.14456849476171696
//        lme4's devfun (glmer(..., nAGQ, devFunOnly = TRUE, control = glmerControl(tolPwrss = tp))) at R's and at the
//        page's (tau, mu): N5E5 nAGQ 7: 16.106169313116173 / 16.106169313650614; N1E7 nAGQ 7: 164.26183595341578 /
//        164.26183595608563 (gap 3e-11 and 2e-11 relative, inside the PIRLS tolerance of the evaluation).
//        lme4's SE is deriv12 (delta 1e-4) of a deviance built from terms of size n ~ 1e7: rounding of ~1e-9 over
//        delta^2 is ~0.1 against a curvature of ~170, so R's own SE moves by ~1e-3 between nAGQ 7 and 1 at N1E7.
//    (b) The four inputs below where rma.glmm stops for every tolPwrss ("Cannot fit ML model") and metaprop(event, n,
//        method = "GLMM") falls back to the common effect (tau^2 = 0). The exact marginal log-likelihood (R integrate(),
//        rel.tol 1e-13, of dbinom(x, n, plogis(mu + tau u)) dnorm(u) per study) at the page's (tau, mu) and at
//        metaprop's (0, TE.random):
//        N1E6  -101.51766850727981 vs -101.51903944124209  (gain 0.0013710; page deviance gain / 2: 0.0013709)
//        N3E6  -124.72547397760523 vs -124.76664431332922  (gain 0.0411703; page: 0.0411703)
//        N3E6B  -33.03295804729499 vs  -33.074863380699426 (gain 0.0419053; page: 0.0419053)
//        N1E7B  -59.918479011424864 vs -60.834557348208364 (gain 0.9160783; page: 0.9160783)
//        so the page's tau^2 > 0 is the better maximum; the old code refused all of them.
//    (c) N1E6H, homogeneous (rma.glmm stops for every tolPwrss): the exact profile -log-likelihood (as in (b), mu
//        optimised) is 82.689976401796898 at tau = 0, 82.689981563144883 at 1e-5, 82.690500228333363 at 1e-4, so tau^2 = 0;
//        metaprop's fallback: TE.random -0.66320329616460105, seTE.random 0.00068692798734146005. (A regression guard: with
//        the scale-aware step alone, the last check compared a predicted deviance gain of 6e-13 with a deviance whose
//        rounding at sum n = 9.4e6 is ~1e-9 and refused it; a predicted gain below 64 eps sum n is now taken as converged.)
// 2. The panel read the input with the R panel's parser (AlmPropPlusCore.parse), which refuses a blank line between
//    studies; the main table (index.html parseTable) skips it. The panel now reads the input as parseTable does.
// 3. Autosave: the panel's <select> was saved into the page's draft and shifted main's positional keys. The section
//    is data-alm-noautosave and the page's AlmAutosave.install selectors exclude it (Playwright spec checks the keys).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
const G = require('../../../../proportion-ma/glmm-browser.js');
const html = readFileSync(new URL('../../../../proportion-ma/index.html', import.meta.url), 'utf8');
const rows = (a) => a.map(([x, n]) => ({ x, n }));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

const N5E5 = [[142297, 497371], [292517, 1023348], [173890, 605944], [167592, 582878], [84944, 296334], [228521, 798827], [218371, 763230],
  [57853, 202020], [187514, 655060], [130012, 452595], [96973, 340503], [131326, 457758], [257843, 899684], [146532, 511235], [126111, 438745]];
const N1E7 = [[7146603, 11275792], [5607165, 13479764], [1822940, 5414264], [7946155, 13401538], [6438674, 12162135], [4047045, 8898781],
  [5307932, 12500185], [8085412, 12835896], [2074487, 5170574], [3397647, 6054928], [6246169, 11527758], [2665761, 5986752]];
const TIGHT = [
  [N5E5, 7, -0.91258692362959881, 0.00078093931989495441, 2.8468783061508765e-07, 1e-5],
  [N5E5, 1, -0.91258692367171068, 0.00078093882628780848, 2.8467065900437326e-07, 1e-5],
  [N1E7, 7, -0.011250667931612227, 0.10953167996706195, 0.14456807427462376, 5e-3],
  [N1E7, 1, -0.011252853604901603, 0.1097607111533476, 0.14456849476171696, 5e-3]
];
for (const [data, nAGQ, mu, se, tau2, seTol] of TIGHT) {
  test(`studies of 2e5 - 1.3e7 are fitted and equal rma.glmm (tight control), nAGQ ${nAGQ}, k ${data.length}`, () => {
    const r = G.fit(rows(data), { nAGQ });
    assert.equal(r.status, 'ok', r.message);
    assert.ok(rel(r.mu, mu) < 1e-5, `mu ${r.mu} vs R ${mu}`);
    assert.ok(rel(r.tau2, tau2) < 1e-5, `tau2 ${r.tau2} vs R ${tau2}`);
    assert.ok(Math.abs(r.se - se) / se < seTol, `se ${r.se} vs R ${se}`);
  });
}

const R_FAILS = [
  ['N1E6', [[1274637, 1465867], [526754, 605697], [599714, 690674], [764017, 879136], [742444, 854762], [1009246, 1161496], [1100576, 1266696],
    [1043770, 1201309], [868515, 999761], [968212, 1114506], [438545, 504217], [865919, 996574], [520745, 599080], [1155882, 1329946]],
  1.8921383805509551, -101.51766850727981 - -101.51903944124209],
  ['N3E6', [[1390415, 3140019], [1280095, 2886983], [2064714, 4660675], [1338764, 3023330], [1402620, 3166824], [1755155, 3965931], [1642620, 3707190],
    [1087858, 2454342], [998531, 2255697], [2049991, 4624734], [1977850, 4465404], [1449835, 3277457], [1832335, 4137662], [962751, 2170327], [1363305, 3078697]],
  -0.22922795468227053, -124.72547397760523 - -124.76664431332922],
  ['N3E6B', [[712802, 2115473], [1384587, 4114527], [933827, 2772977], [1341604, 3991156]], -0.67882928335196424, -33.03295804729499 - -33.074863380699426],
  ['N1E7B', [[5697646, 6643322], [5334982, 6221087], [6914670, 8065780], [11400130, 13291647], [8730795, 10177592], [5398131, 6293805], [4525173, 5276569]],
    1.7957647901629401, -59.918479011424864 - -60.834557348208364]
];
for (const [id, data, muMetaprop, llGain] of R_FAILS) {
  test(`${id}: rma.glmm cannot fit; the page fits tau^2 > 0 with the log-likelihood gain R's integration confirms`, () => {
    const d = rows(data), r = G.fit(d, { nAGQ: 7 });
    assert.equal(r.status, 'ok', r.message);
    assert.ok(r.tau2 > 0);
    const gain = (G.deviance(d, 0, muMetaprop, 7) - r.deviance) / 2;
    assert.ok(Math.abs(gain - llGain) < 1e-6 * Math.max(1, llGain), `deviance gain / 2 ${gain} vs exact ${llGain}`);
    assert.equal(G.fit(d, { nAGQ: 1 }).status, 'ok');
  });
}

const N1E6H = [[464740, 1367803], [282703, 831453], [356677, 1047326], [174926, 512596], [319287, 938203], [316551, 932681], [215470, 634832],
  [244022, 716268], [273237, 804891], [219071, 643704], [344366, 1013941]];
test('N1E6H: homogeneous studies of ~1e6 are fitted at tau^2 = 0 and equal metaprop\'s fallback', () => {
  for (const nAGQ of [7, 1]) {
    const r = G.fit(rows(N1E6H), { nAGQ });
    assert.equal(r.status, 'ok', r.message);
    assert.equal(r.tau2, 0);
    assert.ok(rel(r.mu, -0.66320329616460105) < 1e-8, 'mu ' + r.mu);
    assert.ok(Math.abs(r.se / 0.00068692798734146005 - 1) < 1e-8, 'se ' + r.se);
  }
});

test('typical studies (n < 4e4) keep the finite-difference step of 1e-3: corpus fits are unchanged', () => {
  // Every study n p (1 - p) below 1e4: the step formula gives 1e-3 exactly, as before.
  const r = G.fit(rows([[0, 20], [3, 40], [10, 50], [25, 60]]), { nAGQ: 7 });
  assert.equal(r.status, 'ok');
  assert.equal(r.tau2.toFixed(4), '1.4572');
});

// index.html parseTable, executed as the page has it.
const parseTable = (() => {
  const src = html.match(/function parseTable\(text\) \{[\s\S]*?\r?\n    \}\r?\n/)[0];
  const csv = html.match(/function csvRecords\(text\) \{[\s\S]*?\r?\n    \}\r?\n/);   // parseTable calls it once #755 is in
  const ctx = vm.createContext({}); vm.runInContext((csv ? csv[0] : '') + src, ctx); return ctx.parseTable;
})();
const readAs = (f, t) => { try { return JSON.stringify(f(t)); } catch (e) { return 'Error: ' + e.message; } };
test('the panel reads the input exactly as the main table does (blank lines, CRLF, signs, labels, row numbers)', () => {
  const inputs = ['12, 150, Study A\n8, 90, Study B', '0, 20, A\n3, 40, B\n\n10, 50, C\n25, 60, D\n', '\n\n1, 10\n  \n2, 20\n', '1, 10\r\n2, 20\r\n',
    '+3, 10, a, b', '5, 4', '1.5, 10', '1, 10\nx, 10', '', '   ', '-0, 5', '3,10,', '9007199254740993, 9007199254740993', '3 , 10 , L'];
  for (const t of inputs) assert.equal(readAs(G.parse, t), readAs(parseTable, t), JSON.stringify(t));
  assert.equal(G.parse('0, 20, A\n3, 40, B\n\n10, 50, C').length, 3);
  const ui = readFileSync(new URL('../../../../proportion-ma/glmm-browser-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /G\.parse\(el\('src'\)\.value\)/);
  assert.doesNotMatch(ui, /AlmPropPlusCore\.parse/);
});

test('autosave: the panel is data-alm-noautosave and the page\'s install selectors exclude marked panels', () => {
  assert.match(html, /<section id="alm-glmm-browser" data-alm-noautosave /);
  const install = html.match(/AlmAutosave\.install\(\{ appKey: 'proportion-ma'[\s\S]*?\}\);/)[0];
  assert.match(install, /:not\(\[data-alm-noautosave\] \*\)/);
  assert.doesNotMatch(install, /alm-glmm-browser|gb-/);
});
