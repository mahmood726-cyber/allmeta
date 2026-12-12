// node mapriors/tests/pdc_predictive_variance.test.js [page]
// Requirement: the "Prior-Data Conflict Check" asks for an observed mean (or rate) of a NEW trial of size N and
// compares it with the MAP prior. Under the prior (Box 1980) that observed value is distributed as its prior
// predictive: theta ~ N(map_mu, map_var) and y | theta ~ N(theta, s^2 / N), so y ~ N(map_mu, map_var + s^2 / N)
// (RBesT: preddist(map, n = N, sigma = s); for a normal MAP this is exact). Tail probability, Box measure,
// Bayesian p-value and standardized residual must use that predictive variance; the page's own "Posterior MAP
// Weight" row already did. Before this test the first four used map_var alone and ignored N: on the built-in UC
// example an observed mean of 5.6 from 50 patients was a red "Prior-Data Conflict" (tail probability < 0.01%),
// whereas its prior-predictive p is 0.218 (R, below).
// R oracle (real Rscript): continuous -- metafor rma(REML) on the same studies gives map_mu and map_var, s^2 is the
// mean of the study SD^2 (the page's convention), then pnorm/dnorm. Binary (Codex/agy review of #841): the observed
// rate times N is an event count x, and its prior predictive is the logit-normal binomial
// P(X = k) = integral of dbinom(k, N, plogis(t)) dnorm(t, map_mu, sqrt(map_var)) dt (logit-normal prior; RBesT's binary preddist uses a beta mixture instead),
// computed in R with integrate(); tail probability = min(1, 2 min(P(X <= x), P(X >= x))), Box measure from the
// predictive pmfs under the MAP and the vague component, standardized residual (x - E X) / SD X, MAP weight from the
// pmfs. A variance at the observed rate depended on the observation and was non-monotone (0/5 at p = 0.5 was green).
// The MAP and vague parameters are taken from the page, so this test does not depend on how they are derived.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const RSCRIPT = process.env.RSCRIPT || 'Rscript';

function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load(values) {
  const els = new Map();
  const el = id => { if (!els.has(id)) { const o = { value: values[id] ?? '', textContent: '', innerHTML: '', style: {}, disabled: false };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert() {}, console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, TextEncoder, crypto: require('crypto').webcrypto,
    Blob: function () {}, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  return { sandbox, el, run: s => vm.runInContext(s, sandbox) };
}



let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); } };

const UC = [[5.2, 2.1, 121], [4.8, 2.3, 123], [5.5, 1.9, 149], [5.1, 2.0, 112], [4.9, 2.2, 189], [5.3, 1.8, 158]];
const CROHN = [[15, 80], [22, 120], [18, 95], [25, 150], [12, 70], [30, 175], [20, 110], [28, 160]];
// [name, type, observed, new N]
const FOUR50 = [[50, 100], [50, 100], [50, 100], [50, 100]];
const CASES = [['C1 UC, observed 5.6, N 50', 'continuous', 5.6, 50], ['C2 UC, observed 4.2, N 30', 'continuous', 4.2, 30],
  ['C3 UC, observed 5.2, N 400', 'continuous', 5.2, 400], ['C4 UC, observed 6.5, N 100', 'continuous', 6.5, 100],
  ['B1 Crohn, observed 0.25, N 50', 'binary', 0.25, 50], ['B2 Crohn, observed 0.10, N 80', 'binary', 0.10, 80],
  ['B3 Crohn, observed 0.40, N 60', 'binary', 0.40, 60],
  ['B4 Crohn, observed 1 of 5 (Codex: 0.037% two-sided)', 'binary', 1, 5],
  ['B5 four trials of 50/100, observed 0.10, N 20', 'binary', 0.10, 20, FOUR50],
  ['B6 four trials of 50/100, observed 0.01 (0 of 20)', 'binary', 0.01, 20, FOUR50],
  ['B7 four trials of 50/100, observed 0 of 5 (was green)', 'binary', 0.01, 5, FOUR50],
  ['B8 Crohn, observed 0.002, N 500 (rare)', 'binary', 0.002, 500],
  ['B9 Crohn, observed 0.30, N 2000', 'binary', 0.30, 2000]];

function pageRun(type, obs, N, data) {
  const a = load({ endpointType: type, engineMode: 'quick', wSlider: '20', confLevel: '0.95', pdcObserved: String(obs), pdcNewN: String(N) });
  a.sandbox.__data = type === 'binary' ? (data || CROHN).map(([events, n], i) => ({ trial: 'S' + i, events, n, rate: events / n }))
    : UC.map(([mean, sd, n], i) => ({ trial: 'S' + i, mean, sd, n }));
  a.run('studies = __data; mapResult = ' + (type === 'binary' ? 'deriveMAPBinary' : 'deriveMAPContinuous') + '(0.8, 0.95); runPDC();');
  const html = a.run("document.getElementById('pdcContent').innerHTML");
  const cell = label => { const m = new RegExp('>' + label + '</td><td>([^<]+)</td>').exec(html); assert.ok(m, 'no row ' + label + ' in ' + html.slice(0, 200)); return parseFloat(m[1]); };
  const light = /traffic-light (traffic-\w+)/.exec(html)[1];
  const r = a.run('({ map_mu: mapResult.map_mu, map_var: mapResult.map_var, vague_mu: mapResult.vague_mu, vague_se: mapResult.vague_se, w: mapResult.w })');
  return { r, light, tail: cell('Tail Probability') / 100, box: cell('Box Conflict Measure'), bayes: cell('Bayesian p-value'),
    resid: cell('Standardized Residual'), postw: cell('Posterior MAP Weight') / 100 };
}

const runs = CASES.map(([name, type, obs, N, data]) => pageRun(type, obs, N, data));
const rCode = ['suppressPackageStartupMessages(library(metafor))',
  'uc <- rbind(' + UC.map(r => 'c(' + r.join(',') + ')').join(',') + ')',
  'f <- rma(uc[,1], uc[,2]^2 / uc[,3], method = "REML", control = list(threshold = 1e-12, maxiter = 1000))',
  'uc_mu <- as.numeric(f$b); uc_var <- f$tau2 + f$se^2; uc_s2 <- mean(uc[,2]^2)',
  'out <- function(nm, y, m, v, s2n, vm, vv, w) { V <- v + s2n; Vv <- vv + s2n',
  '  box <- -2 * (dnorm(y, m, sqrt(V), log = TRUE) - dnorm(y, vm, sqrt(Vv), log = TRUE))',
  '  lm <- w * dnorm(y, m, sqrt(V)); lv <- (1 - w) * dnorm(y, vm, sqrt(Vv))',
  '  cat(nm, sprintf("%.17g", c(2 * pnorm(-abs(y - m) / sqrt(V)), box, (y - m) / sqrt(V), lm / (lm + lv))), "\\n") }',
  'pmf <- function(k, n, m, s) integrate(function(t) dbinom(k, n, plogis(t)) * dnorm(t, m, s), -Inf, Inf, rel.tol = 1e-12, abs.tol = 0, subdivisions = 2000L)$value',
  'bout <- function(nm, x, n, m, v, vm, vv, w) { P <- sapply(0:n, pmf, n = n, m = m, s = sqrt(v)); P <- P / sum(P)',
  '  le <- sum(P[1:(x + 1)]); ge <- sum(P[(x + 1):(n + 1)]); tail <- min(1, 2 * min(le, ge))',
  '  E <- sum(0:n * P); SD <- sqrt(sum((0:n - E)^2 * P)); pv <- pmf(x, n, vm, sqrt(vv))',
  '  box <- -2 * (log(P[x + 1]) - log(pv)); lm <- w * P[x + 1]; lv <- (1 - w) * pv',
  '  cat(nm, sprintf("%.17g", c(tail, box, (x - E) / SD, lm / (lm + lv))), "\\n") }'];
CASES.forEach(([name, type, obs, N], i) => {
  const r = runs[i].r, vv = r.vague_se * r.vague_se;
  if (type === 'continuous') rCode.push(`out("c${i}", ${obs}, uc_mu, uc_var, uc_s2 / ${N}, ${r.vague_mu}, ${vv}, ${r.w})`);
  else rCode.push(`bout("c${i}", ${Math.round(obs * N)}, ${N}, ${r.map_mu}, ${r.map_var}, ${r.vague_mu}, 100, ${r.w})`);
});
const rf = path.join(os.tmpdir(), 'mapriors_pdc_' + process.pid + '.R');
fs.writeFileSync(rf, rCode.join('\n'));
const rr = spawnSync(RSCRIPT, ['--vanilla', rf], { encoding: 'utf8', timeout: 300000 }); fs.unlinkSync(rf);
if (rr.status !== 0) { console.log('FAIL Rscript/metafor not available (set RSCRIPT): ' + (rr.stderr || rr.error)); process.exit(1); }
const R = {};
for (const line of rr.stdout.split(/\r?\n/)) { const p = line.trim().split(/\s+/); if (/^c\d+$/.test(p[0])) R[p[0]] = p.slice(1).map(Number); }

// Each displayed value must equal R's to the decimals shown (half a unit, plus rounding slack).
CASES.forEach(([name], i) => check(name + ': tail probability, Box measure, Bayesian p, standardized residual, MAP weight and light = R', () => {
  const p = runs[i], [tail, box, resid, postw] = R['c' + i];
  const bad = [];
  const near = (lbl, got, want, half) => { if (!(Math.abs(got - want) <= half * 1.001 + 1e-12)) bad.push(lbl + ' page ' + got + ' R ' + want); };
  near('tail', p.tail, tail, 0.5e-4); near('box', p.box, box, 0.5e-3); near('bayes p', p.bayes, tail, 0.5e-4);
  near('resid', p.resid, resid, 0.5e-3); near('MAP weight', p.postw, postw, 0.5e-3);
  const light = tail >= 0.20 && box < 3 ? 'traffic-green' : (tail >= 0.05 || (box < 6 && tail >= 0.01)) ? 'traffic-yellow' : 'traffic-red';
  if (p.light !== light) bad.push('light page ' + p.light + ' R ' + light);
  assert.ok(!bad.length, bad.join('; '));
}));
// agy review of #841: the check must be monotone in the observation (0/20 is farther from 50% than 2/20).
check('B5/B6 a farther observation is never less in conflict (monotone tail probability)', () => {
  const b5 = runs[CASES.findIndex(c => c[0].startsWith('B5'))], b6 = runs[CASES.findIndex(c => c[0].startsWith('B6'))];
  assert.ok(b6.tail <= b5.tail, '0/20 tail ' + b6.tail + ' vs 2/20 tail ' + b5.tail);
});
// Codex/agy review of #841: an extreme count is compared on the log scale (it underflowed: Box Infinity, MAP weight NaN%)
// and the largest trial the input allows does not freeze the page. R oracle: log P(X = k) by integrate() of the
// integrand divided by its peak, around the peak.
const EXT = [[0, 3000], [0, 5000], [1, 3000], [0.5, 10000]];
const rext = runs[CASES.findIndex(c => c[0].startsWith('B5'))].r;
const erf = path.join(os.tmpdir(), 'mapriors_pdc_ext_' + process.pid + '.R');
fs.writeFileSync(erf, ['lpmf <- function(k, n, m, s) { L <- function(t) dbinom(k, n, plogis(t), log = TRUE) + dnorm(t, m, s, log = TRUE)',
  '  o <- optimize(L, c(min(m, qlogis((k + .5) / (n + 1))) - 1, max(m, qlogis((k + .5) / (n + 1))) + 1), maximum = TRUE, tol = 1e-10)',
  '  h <- function(t) exp(L(t) - o$objective); m0 <- o$maximum; w <- 1 / sqrt(n * plogis(m0) * plogis(-m0) + 1 / s^2)',
  '  o$objective + log(integrate(h, m0 - 40 * w, m0, rel.tol = 1e-10, subdivisions = 5000L)$value + integrate(h, m0, m0 + 40 * w, rel.tol = 1e-10, subdivisions = 5000L)$value) }',
  ...EXT.map(([o, n]) => `cat(sprintf("%.17g", -2 * (lpmf(${Math.round(o * n)}, ${n}, ${rext.map_mu}, sqrt(${rext.map_var})) - lpmf(${Math.round(o * n)}, ${n}, ${rext.vague_mu}, 10))), "\\n")`)].join('\n'));
const er = spawnSync(RSCRIPT, ['--vanilla', erf], { encoding: 'utf8', timeout: 300000 }); fs.unlinkSync(erf);
const ebox = (er.stdout || '').trim().split(/\s+/).map(Number);
EXT.forEach(([o, n], i) => check('extreme count ' + o + ' of ' + n + ': Box measure = R, MAP weight finite, within 3 s', () => {
  const t0 = Date.now(), p = pageRun('binary', o, n, FOUR50), ms = Date.now() - t0;
  assert.ok(Math.abs(p.box - ebox[i]) < 6e-4, 'box page ' + p.box + ' R ' + ebox[i] + (er.stderr || ''));
  assert.ok(Number.isFinite(p.postw), 'MAP weight ' + p.postw);
  assert.ok(ms < 3000, ms + ' ms');
}));
check('MAP weight 100%: an extreme count keeps it at 100%', () => {
  const a = load({ endpointType: 'binary', engineMode: 'quick', wSlider: '0', confLevel: '0.95', pdcObserved: '0', pdcNewN: '5000' });
  a.sandbox.__data = FOUR50.map(([events, n], i) => ({ trial: 'S' + i, events, n, rate: events / n }));
  a.run('studies = __data; mapResult = deriveMAPBinary(1, 0.95); runPDC();');
  assert.match(a.run("document.getElementById('pdcContent').innerHTML"), />Posterior MAP Weight<\/td><td>100/);
});
// A refused observation must never leave the previous verdict on screen as if it answered the new input: a rate typed
// as a percentage (30 for 30%) returned early and kept the last table and traffic light.
for (const [what, type, first, bad] of [['rate typed as 30 (%)', 'binary', 0.9, '30'], ['negative rate', 'binary', 0.9, '-0.1'],
  ['blank rate', 'binary', 0.9, ''], ['blank mean', 'continuous', 6.5, '']]) {
  check(what + ': refused, the previous verdict is withdrawn', () => {
    const a = load({ endpointType: type, engineMode: 'quick', wSlider: '20', confLevel: '0.95', pdcObserved: String(first), pdcNewN: '50' });
    a.sandbox.__data = type === 'binary' ? CROHN.map(([events, n], i) => ({ trial: 'S' + i, events, n, rate: events / n }))
      : UC.map(([mean, sd, n], i) => ({ trial: 'S' + i, mean, sd, n }));
    a.run('studies = __data; mapResult = ' + (type === 'binary' ? 'deriveMAPBinary' : 'deriveMAPContinuous') + '(0.8, 0.95); runPDC();');
    const html = () => a.run("document.getElementById('pdcContent').innerHTML");
    assert.match(html(), /traffic-light/);
    a.el('pdcObserved').value = bad;
    a.run('runPDC()');
    assert.doesNotMatch(html(), /traffic-light|Tail Probability/);
    assert.match(html(), type === 'binary' ? /rate from 0 to 1/ : /observed mean/i);
  });
}
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
