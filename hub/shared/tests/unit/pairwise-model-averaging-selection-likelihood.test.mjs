// Round 4 of the R checks (1 Jan 2027). Pairwise page, "RoBMA-style model averaging" card (expert_upgrade_additions.js).
// Two selection "models" entered the BIC average with a made-up log-likelihood: the normal log-likelihood at an
// inverse-weighted mean plus the sum of the log selection weights. That sum is never positive and a selection model's
// normalising term was missing, so these entries could not win whatever the data: over 96 simulated sets their weight had
// median 0.0000 and maximum 0.04, also on the 48 sets built with selection (two-sided p > 0.05 kept with probability 0.2).
// Now the step entry is the fixed-weight maximum-likelihood fit (PwFixedWeights, weights 1 / 0.75 / 0.6) with its own
// log-likelihood, and the beta entry, which was not a fitted model, is no longer averaged.
// Run: node --test hub/shared/tests/unit/pairwise-model-averaging-selection-likelihood.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const AlmTail = createRequire(import.meta.url)(path.join(ROOT, 'shared/upper-tail.js'));
const noop = () => {};

function load() {
  const B = read('Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html').split('\n');
  const a = B.findIndex((l) => l.startsWith('const PwFixedWeights = (function () {'));
  let b = a; while (!/^\}\)\(\);/.test(B[b])) b++;
  let s = read('Pairwiseai/expert_upgrade_additions.js'); const i = s.lastIndexOf('})();');
  s = s.slice(0, i) + ';globalThis.__tcRobma = tcEnhancedRobustBayesianMA;\n' + s.slice(i);
  const el = () => null, document = { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener: noop, readyState: 'loading', createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop }), body: { appendChild: noop } };
  const sb = { console, Math, document, setTimeout: noop, setInterval: noop, clearInterval: noop, AlmTail, addEventListener: noop }; sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(B.slice(a, b + 1).join('\n') + '\nglobalThis.PwFixedWeights = PwFixedWeights;', sb);
  vm.runInContext(s, sb);
  return sb;
}

// 40 studies, true mean 0.2, tau 0.3, selected: a study with two-sided p > 0.05 was kept with probability 0.2
const Y = [0.495, 0.309, -0.5533, 0.8686, 0.2699, 0.2348, 0.4754, 0.3481, 0.6231, 0.4081, 0.4859, 0.5297, -0.3046, 0.3485, 0.3177, 0.7724, 0.7026, 0.482, -0.1974, 0.4658, 0.6189, 0.0845, 0.5677, 0.5118, 1.2089, 0.177, 0.3933, 0.4712, 0.2729, 0.6927, -0.4721, 0.2488, 0.7315, 0.6085, 0.9035, 0.3673, 0.6342, -0.3393, 0.5885, 0.2539];
const S = [0.1086, 0.0804, 0.1911, 0.1766, 0.0963, 0.0881, 0.2172, 0.1541, 0.211, 0.1234, 0.1203, 0.2118, 0.4188, 0.1569, 0.1077, 0.3853, 0.2709, 0.0872, 0.3697, 0.2046, 0.2593, 0.3076, 0.1955, 0.2761, 0.2188, 0.0811, 0.1977, 0.2012, 0.113, 0.2852, 0.1892, 0.1081, 0.1638, 0.2358, 0.2717, 0.3913, 0.3385, 0.3822, 0.3166, 0.159];
const V = S.map((x) => x * x);

// An independent statement of the step selection log-likelihood (Vevea & Hedges 1995), two-sided p, cut points 0.05 and 0.10.
function Phi(x) { return x < 0 ? AlmTail.pnormUpper(-x) : 1 - AlmTail.pnormUpper(x); }
function stepLogLik(mu, tau2, w) {
  const z05 = 1.959963984540054, z10 = 1.6448536269514722; let ll = 0;
  for (let i = 0; i < Y.length; i++) {
    const se = S[i], sd = Math.sqrt(V[i] + tau2), a = Math.abs(Y[i] / se);
    const inside = (c) => Phi((c * se - mu) / sd) - Phi((-c * se - mu) / sd);       // P(|y / se| < c)
    const A = w[0] * (1 - inside(z05)) + w[1] * (inside(z05) - inside(z10)) + w[2] * inside(z10);
    const wi = a >= z05 ? w[0] : a >= z10 ? w[1] : w[2];
    ll += Math.log(wi) - 0.5 * Math.log(2 * Math.PI * sd * sd) - 0.5 * (Y[i] - mu) ** 2 / (sd * sd) - Math.log(A);
  }
  return ll;
}

test('the step entry carries the likelihood of a selection model, and can win on selected data', () => {
  const sb = load(), r = sb.__tcRobma(Y, V, { tau2Method: 'REML' });
  const step = r.models.find((m) => m.name === 'Selection (step)'), re = r.models.find((m) => m.name === 'RE (no bias)');
  assert.ok(step, 'no step entry');
  assert.ok(Math.abs(step.ll - stepLogLik(step.theta, step.tau2, [1, 0.75, 0.6])) < 1e-6, 'log-likelihood ' + step.ll + ' against ' + stepLogLik(step.theta, step.tau2, [1, 0.75, 0.6]));
  assert.ok(Math.abs(step.ll - (-8.8114)) < 1e-3, 'log-likelihood ' + step.ll);
  assert.ok(step.ll > re.ll, 'on these selected data the selection model fits better than the random-effects model');
  assert.ok(step.weight > 0.9, 'weight ' + step.weight);                       // was 0.00004
  assert.ok(r.pBias > 0.9, 'P(bias) ' + r.pBias);                               // was 0.00004
  assert.ok(Math.abs(r.theta - 0.3423) < 1e-3, 'averaged estimate ' + r.theta);  // was 0.3910, the unadjusted one
});

test('no entry that is not a fitted model is averaged', () => {
  const sb = load(), r = sb.__tcRobma(Y, V, { tau2Method: 'REML' });
  assert.equal(r.models.filter((m) => /beta/i.test(m.name)).length, 0);
  const w = r.models.reduce((a, m) => a + m.weight, 0);
  assert.ok(Math.abs(w - 1) < 1e-12);
});

test('without the fixed-weight engine the average still runs, without a selection entry', () => {
  let s = read('Pairwiseai/expert_upgrade_additions.js'); const i = s.lastIndexOf('})();');
  s = s.slice(0, i) + ';globalThis.__tcRobma = tcEnhancedRobustBayesianMA;\n' + s.slice(i);
  const el = () => null, document = { getElementById: el, querySelector: el, querySelectorAll: () => [], addEventListener: noop, readyState: 'loading', createElement: () => ({ style: {}, appendChild: noop, setAttribute: noop }), body: { appendChild: noop } };
  const sb = { console, Math, document, setTimeout: noop, setInterval: noop, clearInterval: noop, AlmTail, addEventListener: noop }; sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb); vm.runInContext(s, sb);
  const r = sb.__tcRobma(Y, V, { tau2Method: 'REML' });
  assert.ok(r.ok);
  assert.equal(r.models.filter((m) => /Selection/.test(m.name)).length, 0);
});
