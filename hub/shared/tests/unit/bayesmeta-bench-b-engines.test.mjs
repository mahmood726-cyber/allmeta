// Bench against the 2026-12-24 audit of the R package bayesmeta 3.5 (lane B: bma-tau-priors, its live prior
// sensitivity panel, robma, bayesian-mcmc). pc2 (R 4.6.0, CRAN bayesmeta 3.5) reproduced all 13 critical checks.
// These tests pin that, ON THE INPUTS BELOW, the page engines do not show the fault classes that apply to them:
//   finding 1   study-level estimates with an outlying study        -> posteriors with an outlier equal the truth
//   findings 3, 5, 6 (C2-C4)  results change when every effect is shifted far from zero
//   finding 10  a prior density that does not integrate to 1 corrupts densities (here: would corrupt model weights)
//   findings 14, 27, 28  results depend on the unit of the outcome, or the fit stops at 1e-4 / 1e5
//   finding 29  600 studies: likelihood underflow, the fit stops
//   findings 11, 12, 31-35  a study with standard error 0, k = 1
// Truth: bayesmeta-bench-b-truth.R -> bayesmeta-bench-b-truth.json, an independent base-R quadrature that calls
// no package. It is not bayesmeta output.
// Not pinned here because the main branch still shows it (fixed in open drafts): posterior SD for effects beyond
// about 1e4 (bma-tau: #1609; prior sensitivity panel: #1692), bayesian-mcmc effect prior for effects beyond 1e4 (#1522).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '../../../..');
const require = createRequire(import.meta.url);
const BMA = require(path.join(root, 'shared/bma-tau.js'));
const PS = require(path.join(root, 'shared/prior-sensitivity.js'));
const RB = require(path.join(root, 'shared/robma.js'));
const T = JSON.parse(fs.readFileSync(path.join(here, 'bayesmeta-bench-b-truth.json'), 'utf8'));

// the 600 studies of bayesmeta-bench-b-truth.R (formula, not stored)
const K600 = { y: [], se: [] };
for (let i = 1; i <= 600; i++) { K600.y.push(5 + 6 * Math.sin(i) + 2 * Math.cos(3 * i)); K600.se.push(3 + 3 * Math.abs(Math.cos(2 * i))); }
const data = (c) => (c.gen === 'k600' ? K600 : c);
const six = (sc) => [['halfNormal(0.5)', BMA.halfNormal(0.5 * sc)], ['halfNormal(1.0)', BMA.halfNormal(sc)], ['halfCauchy(0.5)', BMA.halfCauchy(0.5 * sc)],
  ['halfCauchy(1.0)', BMA.halfCauchy(sc)], ['invGamma(0.1, 0.1)', BMA.invGamma(0.1, 0.1 * sc * sc)], ['uniform(5)', BMA.uniform(5 * sc)]].map(([name, prior]) => ({ name, prior }));
const near = (got, want, tol, scale, what) => assert.ok(Math.abs(got - want) <= tol * scale, `${what}: page ${got}, truth ${want}`);

test('truth file: 15 cases, from the independent quadrature (no bayesmeta)', () => {
  assert.equal(T.cases.length, 15);
  assert.match(T.reference, /no bayesmeta/);
});

for (const c of T.cases.filter((x) => x.kind === 'bma')) {
  test(`bma-tau-priors, ${c.id} (k = ${data(c).y.length}): weights, per-prior moments and the averaged posterior equal the truth`, () => {
    const d = data(c), v = d.se.map((s) => s * s);
    const r = BMA.fit(d.y, v, six(c.sc));
    assert.equal(r.ok, true);
    r.perModel.forEach((m, i) => {
      near(m.weight, c.w[i], 1e-10, 1, `${m.name} weight`);
      near(m.muHat, c.mu[i], 1e-9, Math.min(c.sd[i], 1e3), `${m.name} mean`);
      if (BMA.posteriorVarianceFinite(d.y.length, six(c.sc)[i].prior)) near(m.sePost, c.sd[i], 1e-9, c.sd[i], `${m.name} SD`);
      else assert.ok(!Number.isFinite(m.sePost), `${m.name}: the SD does not exist and must not be a number`);
    });
    const S = Number.isFinite(r.sePost) ? c.bma[1] : 1;
    near(r.muHat, c.bma[0], 1e-9, S, 'averaged mean');
    if (Number.isFinite(r.sePost)) near(r.sePost, c.bma[1], 1e-9, S, 'averaged SD');
    near(r.ci_lo, c.bma[2], 1e-9, S, 'averaged 2.5%'); near(r.ci_hi, c.bma[3], 1e-9, S, 'averaged 97.5%');
  });
  test(`live prior sensitivity, ${c.id}: half-normal posterior equals the truth`, () => {
    const d = data(c), v = d.se.map((s) => s * s);
    const f = PS.fit(d.y, v, { family: 'halfNormal', scale: 0.5 * c.sc, mu: null });
    assert.equal(f.ok, true);
    const [mean, sd, lo, hi, tauMean] = c.hn;
    near(f.mean, mean, 1e-8, sd, 'mean'); near(f.sd, sd, 1e-8, sd, 'SD'); near(f.lo, lo, 1e-8, sd, '2.5%'); near(f.hi, hi, 1e-8, sd, '97.5%');
    near(f.tauMean, tauMean, 1e-8, tauMean, 'mean of tau');
  });
}

for (const c of T.cases.filter((x) => x.kind === 'robma')) {
  test(`robma, ${c.id} (k = ${data(c).y.length}, effect prior SD ${c.muSD}, tau prior SD ${c.tauSD}): log marginal likelihoods and E[mu] equal the truth`, () => {
    const d = data(c), r = RB.analysis(d.y, d.se, { muSD: c.muSD, tauSD: c.tauSD });
    ['H0FE', 'H1FE', 'H0RE', 'H1RE'].forEach((m, i) =>
      // H0 with effects near 10,000 sums y^2 / se^2 of about 2e10: its log likelihoods carry rounding of about 1e-6
      near(r.logMarginal[m], c.lml[i], 1e-9, Math.max(1, Math.abs(c.lml[0]) * 1e-6), `log marginal ${m}`));
    near(r.muH1FE, c.muH1FE[0], 1e-9, Math.max(1e-300, Math.abs(c.muH1FE[0])), 'E[mu | H1, common effect]');
    near(r.muH1RE, c.muH1RE[0], 1e-7, Math.max(1e-300, Math.abs(c.muH1RE[0])), 'E[mu | H1, random effects]');
  });
}

test('bma-tau-priors: every built-in tau prior integrates to 1 (an unnormalised prior would corrupt the model weights)', () => {
  // trapezoid in log tau; inverse-gamma(0.1, 0.1) has a tau^-1.2 tail (6e-6 beyond e^60), the uniform ends at a jump
  const mass = (td, up) => { let s = 0; const n = 400000, a = -60, b = up ? Math.log(up) : 60, h = (b - a) / n;
    for (let i = 0; i <= n; i++) { const t = Math.exp(a + i * h); s += (i === 0 || i === n ? 0.5 : 1) * td(t) * t; } return s * h; };
  for (const [name, p, up] of [['halfNormal(0.5)', BMA.halfNormal(0.5)], ['halfNormal(1)', BMA.halfNormal(1)], ['halfCauchy(0.5)', BMA.halfCauchy(0.5)],
    ['halfCauchy(1)', BMA.halfCauchy(1)], ['invGamma(0.1, 0.1)', BMA.invGamma(0.1, 0.1)], ['uniform(5)', BMA.uniform(5), 5]]) {
    near(mass(p.tauDensity, up), 1, 2e-4, 1, `${name} on the tau scale`);
    near(mass((t) => 2 * t * p(t * t), up), 1, 2e-4, 1, `${name} on the tau^2 scale`);
  }
});

test('bma-tau-priors: every effect + 20 or + 200 moves the means and limits by that amount; weights do not change', () => {
  const y = [0.42, 0.18, 0.55, 0.30, 0.12], v = [0.01, 0.0196, 0.04, 0.0081, 0.0049];
  const base = BMA.fit(y, v, BMA.defaultModels());
  for (const shift of [20, 200]) {
    const r = BMA.fit(y.map((a) => a + shift), v, BMA.defaultModels());
    near(r.muHat - shift, base.muHat, 1e-10, 1, 'mean'); near(r.sePost, base.sePost, 1e-8, 1, 'SD');
    near(r.ci_lo - shift, base.ci_lo, 1e-10, 1, '2.5%'); near(r.ci_hi - shift, base.ci_hi, 1e-10, 1, '97.5%');
    r.perModel.forEach((m, i) => { near(m.weight, base.perModel[i].weight, 1e-10, 1, m.name + ' weight'); near(m.tau2_mode, base.perModel[i].tau2_mode, 1e-7, 1, m.name + ' tau2 mode'); });
  }
});

test('bma-tau-priors and the live panel: the same data in units 1e-4 to 1e5 (priors rescaled with it) give the same result', () => {
  const y = [0.42, 0.18, 0.55, 0.30, 0.12], v = [0.01, 0.0196, 0.04, 0.0081, 0.0049];
  const base = BMA.fit(y, v, six(1)), pb = PS.fit(y, v, { family: 'halfCauchy', scale: 0.5, mu: null });
  for (const c of [1e-4, 1e-3, 1e3, 1e5]) {
    const ys = y.map((a) => a * c), vs = v.map((a) => a * c * c), r = BMA.fit(ys, vs, six(c));
    near(r.muHat / c, base.muHat, 1e-9, 1, `x${c} mean`); near(r.sePost / c, base.sePost, 1e-9, 1, `x${c} SD`);
    near(r.ci_lo / c, base.ci_lo, 1e-9, 1, `x${c} 2.5%`); near(r.ci_hi / c, base.ci_hi, 1e-9, 1, `x${c} 97.5%`);
    r.perModel.forEach((m, i) => near(m.weight, base.perModel[i].weight, 1e-9, 1, `x${c} ${m.name} weight`));
    const p = PS.fit(ys, vs, { family: 'halfCauchy', scale: 0.5 * c, mu: null });
    near(p.mean / c, pb.mean, 1e-9, 1, `x${c} panel mean`); near(p.sd / c, pb.sd, 1e-9, 1, `x${c} panel SD`);
    near(p.lo / c, pb.lo, 1e-9, 1, `x${c} panel 2.5%`); near(p.hi / c, pb.hi, 1e-9, 1, `x${c} panel 97.5%`);
  }
});

test('bma-tau-priors page: a variance of 0 (or below) and a single study are refused before the engine runs', () => {
  const html = fs.readFileSync(path.join(root, 'bma-tau-priors/index.html'), 'utf8');
  const i = html.indexOf('function parse(');
  assert.ok(i > 0, 'parse() not found');
  let d = 0, j = html.indexOf('{', i);
  for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && --d === 0) break; }
  const parse = vm.runInNewContext('(' + html.slice(i, j + 1) + ')');
  const bad = parse('A, 0.2, 0\nB, 0.5, 0.01\nC, 1, 0.01');
  assert.equal(bad.errors.length, 1); assert.match(bad.errors[0].reason, /must be positive/);
  assert.equal(parse('A, 0.2, -0.01\nB, 0.5, 0.01').errors.length, 1);
  assert.match(html, /rows\.length < 2/);                       // k = 1 is refused by run()
  assert.equal(PS.fit([0.3], [0.04], { family: 'halfNormal', scale: 0.5, mu: null }).ok, false);
  assert.equal(PS.fit([0, 0.5, 1], [0, 0.01, 0.01], { family: 'halfNormal', scale: 0.5, mu: null }).ok, false);
});

test('bayesian-mcmc sampler: every effect + 20 or + 200 moves mu and every study effect by that amount (same seed), tau unchanged', () => {
  const html = fs.readFileSync(path.join(root, 'bayesian-mcmc/index.html'), 'utf8');
  const a = html.indexOf('function mulberry32'), b = html.indexOf('function fmt(');
  const ctx = { Math, Date, Number, Array }; vm.createContext(ctx);
  vm.runInContext(html.slice(a, b) + '\nthis.gibbs=gibbs;this.summary=summary;', ctx);
  const te = [0.30, 0.10, 0.45, 0.22, 0.55, 0.05], se = [0.10, 0.12, 0.15, 0.09, 0.20, 0.08];
  const run = (shift) => { const ch = ctx.gibbs(te.map((t, i) => ({ te: t + shift, se: se[i] })), 6000, 1000, 0.5, 777, 'halfnormal');
    return { mu: ctx.summary(ch.mu), tau: ctx.summary(ch.tau), theta: ch.theta.map((x) => ctx.summary(x).mean) }; };
  const base = run(0);
  for (const shift of [20, 200]) {
    const r = run(shift);
    // the fixed N(0, 1000^2) effect prior pulls by about 1e-6 of the shift: below 1e-5 here
    for (const s of ['mean', 'lo', 'hi', 'median']) near(r.mu[s] - shift, base.mu[s], 1e-5, 1, `mu ${s} at +${shift}`);
    near(r.mu.sd, base.mu.sd, 1e-5, 1, 'mu SD'); near(r.tau.mean, base.tau.mean, 1e-5, 1, 'tau mean'); near(r.tau.sd, base.tau.sd, 1e-5, 1, 'tau SD');
    r.theta.forEach((t, i) => near(t - shift, base.theta[i], 1e-5, 1, `study ${i + 1} effect`));
  }
});
