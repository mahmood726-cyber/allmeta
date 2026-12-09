// A11 (KNOWN_BUGS_FOR_ALLMETA_LANE, 2 Dec 2026): for studies with very small standard errors the tau integrals
// missed their tolerance (yi = (1, 1), se = 2^-30: H1RE log marginal 0.1583051 against R 0.1583012), because
// adaptive Simpson on the tau scale used a tolerance relative to the integrand's PEAK, while the integral is a
// spike of width ~se at tau = 0 plus a ~se/tau tail over ten decades, so it is ~1e-8 of the peak.
// Requirements:
//  1. every log marginal likelihood, both inclusion log Bayes factors and both model-averaged effects agree with the
//     independent R oracle (robma/tests/A11-oracle.R -> A11-oracle.json) to 1e-9 of max(1, |R|), including N1 (a
//     tau posterior far above 10 x the prior scale);
//  2. no input hangs: EVERY analysis here runs in a child Node process with an external timeout, so a hang fails the
//     test instead of freezing the suite, and the child must exit 0 (an exception is a failure, not a pass);
//  3. no silent truncation: a tau posterior far beyond the prior scale is integrated to where it is negligible (case
//     'far', tau mode ~32, checked against R integrating to Inf); where double precision cannot resolve the
//     integral (effects of +-1e60, tau mode ~1e30) the result is NaN, refused by the page, never a finite value.
const { test } = require('node:test'), a = require('node:assert/strict'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const R = require(path.join(__dirname, 'A11-oracle.json'));
const ENGINE = path.join(__dirname, '..', '..', 'shared', 'robma.js');
const KEYS = ['logMarginal', 'logBfEffect', 'logBfHetero', 'muH1RE', 'muMA'];
// Run analysis(yi, sei) in a child process; returns { ok, ms, r } or { ok: false, why }.
function inChild(yiExpr, seiExpr, timeoutMs) {
  const code = 'const {analysis}=require(' + JSON.stringify(ENGINE) + ');const t0=Date.now();const r=analysis(' + yiExpr + ',' + seiExpr + ');'
    + 'const o={};for(const k of ' + JSON.stringify(KEYS) + ')o[k]=r[k];'
    // JSON cannot carry NaN or Infinity: send them as strings
    + 'process.stdout.write(JSON.stringify({ms:Date.now()-t0,r:o},(k,v)=>typeof v==="number"&&!isFinite(v)?String(v):v));';
  const c = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: timeoutMs });
  if (c.error) return { ok: false, why: 'child ' + c.error.code + ' after ' + timeoutMs + ' ms' };
  if (c.status !== 0) return { ok: false, why: 'child exit ' + c.status + ': ' + String(c.stderr).slice(0, 300) };
  const o = JSON.parse(c.stdout);
  return { ok: true, ms: o.ms, r: o.r };
}
const num = v => (typeof v === 'string' ? Number(v) : v);
const INPUT = { // inputs typed here exactly (the JSON copy of sei is rounded to 15 digits)
  a11: ['[1, 1]', '[2 ** -30, 2 ** -30]'], tiny_1e9: ['[0.4, 0.5]', '[1e-9, 2e-9]'], tiny_diff: ['[0.1, 0.9]', '[1e-8, 1e-8]'],
  mixed: ['[0.2, 0.25, 0.6]', '[1e-7, 0.1, 0.3]'], tiny_1e6: ['[1, 1, 1]', '[1e-6, 1e-6, 1e-6]'],
  ordinary: ['[0.2, 0.5, -0.1, 0.35]', '[0.1, 0.2, 0.15, 0.12]'], k1: ['[0.3]', '[0.2]'], wide: ['[0.5, -0.4]', '[2, 3]'],
  null_tight: ['[0, 0]', '[1e-5, 1e-5]'],
  raw_scale: ['[-120, 150, 80, -90, 200, -140, 110, 30]', '[5, 5, 5, 5, 5, 5, 5, 5]'],   // N1: tau mode ~18
  far: ['[-1000, 1000]', '[1, 1]'],   // tau mode ~ sqrt(1000) ~ 32, R integrates to Inf: a truncated integral fails
};
const TOL = 1e-9;
const close = (app, ref, what) => {
  const d = Math.abs(app - ref) / Math.max(1, Math.abs(ref));
  a.ok(Number.isFinite(app) && d <= TOL, `${what}: page ${app} vs R ${ref} (scaled difference ${d.toExponential(2)})`);
};
test('oracle and the case list match', () => a.deepEqual(Object.keys(R).sort(), Object.keys(INPUT).sort()));
for (const [name, [yiExpr, seiExpr]] of Object.entries(INPUT)) {
  test(`A11 ${name}: agrees with R to 1e-9 (run in a child process, 60 s limit)`, () => {
    const c = inChild(yiExpr, seiExpr, 60000);
    a.ok(c.ok, `${name}: ${c.why}`);
    const r = c.r, ref = R[name];
    for (const m of ['H0FE', 'H1FE', 'H0RE', 'H1RE']) close(num(r.logMarginal[m]), ref.logMarginal[m], `${name} log marginal ${m}`);
    close(num(r.logBfEffect), ref.logBfEffect, `${name} log BF effect`);
    close(num(r.logBfHetero), ref.logBfHetero, `${name} log BF heterogeneity`);
    close(num(r.muH1RE), ref.muH1RE, `${name} E[mu | H1RE]`);
    close(num(r.muMA), ref.muMA, `${name} model-averaged mu`);
  });
}
test('large k (5,000 studies) returns finite results within 60 s', () => {
  const c = inChild('Array.from({length:5000},(_, i)=>0.1+0.001*(i%7))', 'Array(5000).fill(0.3)', 60000);
  a.ok(c.ok, c.why);
  for (const m of ['H0FE', 'H1FE', 'H0RE', 'H1RE']) a.ok(Number.isFinite(num(c.r.logMarginal[m])), `logMarginal ${m} = ${c.r.logMarginal[m]}`);
});
for (const [name, yiExpr, seiExpr] of [
  ['SE that squares to 0', '[0.1, 0.2]', '[1e-200, 1e-200]'],
  ['SE that squares to Infinity', '[0.1, 0.2]', '[1e200, 1e200]'],
  ['NaN effect', '[NaN, 0.2]', '[0.1, 0.1]'],
  ['effects of +-1e300 (tau beyond the double range)', '[-1e300, 1e300]', '[1, 1]'],
]) {
  test(`hostile input returns within 60 s without throwing: ${name}`, () => {
    const c = inChild(yiExpr, seiExpr, 60000);
    a.ok(c.ok, `${name}: ${c.why}`);
  });
}
test('fail closed: effects of +-1e60 (tau mode ~1e30; double precision cannot resolve the integral) give NaN, not a finite value', () => {
  // The log integrand there is ~1e60 in size, so its rounding noise alone exceeds any usable tolerance; the only
  // honest output is a refusal. (A truncated or unconverged finite value is what the page must never show.)
  const c = inChild('[-1e60, 1e60]', '[1, 1]', 60000);
  a.ok(c.ok, c.why);
  for (const m of ['H0RE', 'H1RE']) a.ok(Number.isNaN(num(c.r.logMarginal[m])), `logMarginal ${m} = ${c.r.logMarginal[m]}: must be NaN`);
});
// A small tau prior scale (opts.tauSD, part of the exported API) puts all the prior mass of tau below the start of the
// u range, which was fixed by the smallest SE only (u0 = log(min(se, 1e-6)) - 40): tauSD = 1e-30 gave a log marginal
// of -Infinity and E[mu] NaN where main gave the right value. As tauSD -> 0 the RE models tend to the FE models
// exactly (the likelihood is flat in tau over the prior), which gives a reference without R.
for (const tauSD of [1e-12, 1e-30, 1e-100]) {
  test(`tauSD = ${tauSD}: the RE models equal the FE models (the tau prior is below every structural scale)`, () => {
    const { analysis } = require(ENGINE);
    const r = analysis([0.10, 0.30, 0.50, 0.20, 0.90, 0.40, 1.10, 0.05], [0.20, 0.25, 0.18, 0.30, 0.22, 0.28, 0.35, 0.15], { tauSD });
    close(r.logMarginal.H0RE, r.logMarginal.H0FE, `tauSD ${tauSD} H0RE vs H0FE`);
    close(r.logMarginal.H1RE, r.logMarginal.H1FE, `tauSD ${tauSD} H1RE vs H1FE`);
    close(r.muH1RE, r.muH1FE, `tauSD ${tauSD} E[mu | H1RE] vs E[mu | H1FE]`);
  });
}

// Codex review of #757: prior scales at the ends of the double range.
function withOpts(yi, sei, opts, timeoutMs) {
  const code = 'const {analysis}=require(' + JSON.stringify(ENGINE) + ');const r=analysis(' + JSON.stringify(yi) + ',' + JSON.stringify(sei) + ',' + JSON.stringify(opts) + ');'
    + 'process.stdout.write(JSON.stringify({muMA:r.muMA,lm:r.logMarginal,bfE:r.logBfEffect},(k,v)=>typeof v==="number"&&!isFinite(v)?String(v):v));';
  const c = spawnSync(process.execPath, ['-e', code], { encoding: 'utf8', timeout: timeoutMs });
  a.ok(!c.error, 'child ' + (c.error && c.error.code) + ' after ' + timeoutMs + ' ms (hang)');
  a.equal(c.status, 0, String(c.stderr).slice(0, 300));
  return JSON.parse(c.stdout);
}
test('Codex #757: tauSD = 1e308 (10 x tauSD overflows) returns, with the analytic H0RE', () => {
  const r = withOpts([0.1, 0.2], [0.1, 0.1], { tauSD: 1e308 }, 30000);
  // For tau << tauSD the prior density is flat, so H0RE = log(2 / (sqrt(2 pi) 1e308) * int_0^Inf L(tau) dtau);
  // R: integrate(L, 0, Inf, rel.tol = 1e-12) (and the same in u = log tau) gives -709.3977070977.
  close(num(r.lm.H0RE), -709.3977070977, 'H0RE');
  a.ok(Number.isFinite(num(r.muMA)), 'muMA ' + r.muMA);
});
test('Codex #757: tauSD = 1e-30 with effects of 1000 is not refused (main: muMA 666.67)', () => {
  const r = withOpts([1000, 1000], [1, 1], { tauSD: 1e-30 }, 30000);
  // tau ~ 1e-30 is tau = 0 to double precision, so the RE models equal the FE ones: muMA = muH1FE = 2000/3.
  close(num(r.muMA), 2000 / 3, 'muMA');
  close(num(r.lm.H0RE), num(r.lm.H0FE), 'H0RE = H0FE'); close(num(r.lm.H1RE), num(r.lm.H1FE), 'H1RE = H1FE');
});
// Codex review of #757 @868ea3c6: tauSD = 1e-5 with effects of 1000 gave H0RE NaN. The log-likelihood (~-1e6) minus
// its value at the mode carried rounding noise of ~1e-10, which failed the noise check; the difference is now formed
// term by term. References: 60-digit Python decimal (Simpson, 4000 panels over [0, 12 tauSD]) and, for the first
// case, R integrate() of the difference written with log1p: H0RE -1000001.8377770565.
for (const [yi, sei, opts, h0re, h1re] of [
  [[1000, 1000], [1, 1], { tauSD: 1e-5 }, -1000001.8377770565, null],
  [[1000, -1000], [1, 1], { tauSD: 1e-5 }, -1000001.8377770565, -1000002.3870832009],
  [[3000, -3000, 10], [1, 1, 1], { tauSD: 1e-4 }, -9000052.657589544, -9000040.850736909],
  [[1000, 1000], [1, 1], { tauSD: 1e-5, muSD: 1e-3 }, -1000001.8377770565, -999999.8377820569],
]) {
  test(`Codex #757: tauSD ${opts.tauSD}, effects ${JSON.stringify(yi)} give finite marginals matching the 60-digit reference`, () => {
    const r = withOpts(yi, sei, opts, 30000);
    a.ok(Math.abs(num(r.lm.H0RE) - h0re) <= 1e-13 * Math.abs(h0re), 'H0RE ' + r.lm.H0RE + ' vs ' + h0re);
    if (h1re !== null) a.ok(Math.abs(num(r.lm.H1RE) - h1re) <= 1e-13 * Math.abs(h1re), 'H1RE ' + r.lm.H1RE + ' vs ' + h1re);
    a.ok(Number.isFinite(num(r.muMA)), 'muMA ' + r.muMA);
  });
}
