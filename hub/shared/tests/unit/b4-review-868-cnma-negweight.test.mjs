// Review of PR #868 (component-nma multi-arm panel): a multi-arm study whose contrast SEs pass netmeta's
// chkmultiarm (consistent effects, positive implied arm variances) can still get a negative reduced weight that
// the 0.001 zero-out leaves in place. netmeta then stops; the panel returned numbers with no warning.
// R 4.6.0, netmeta 3.7.0 (native), study M1 below plus six two-arm studies:
//   discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = "p")
//     Error in svd(X) : infinite or missing values in 'x'      (warning: In sqrt(1/dat.c$weights) : NaNs produced)
//   netmeta(TE, seTE, treat1, treat2, studlab, data = d)       -> the same error
// The panel refuses the study by name instead of reporting a fit R cannot give.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('component-nma/index.html', root), 'utf8');
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
const M = require('../../../../component-nma/cnma-multiarm.js');

const HEAD = 'study | treat1 | treat2 | TE | seTE';
const M1 = ['M1 | a | b | 0.2 | 0.3126', 'M1 | a | c | 0.3 | 0.3224', 'M1 | a | p | 0.5 | 0.1738',
  'M1 | b | c | 0.1 | 0.2432', 'M1 | b | p | 0.3 | 0.4006', 'M1 | c | p | 0.2 | 0.3975'];
const TWO = ['S1 | a | p | 0.55 | 0.15', 'S2 | b | p | 0.25 | 0.2', 'S3 | c | p | 0.15 | 0.18',
  'S4 | a | b | 0.2 | 0.22', 'S5 | b | c | 0.1 | 0.25', 'S6 | a | c | 0.35 | 0.2'];

test('a multi-arm study left with a negative reduced weight is refused by name, as netmeta fails on it', () => {
  assert.throws(() => M.fit([HEAD, ...M1, ...TWO].join('\n'), { inactive: 'p', stats }),
    (e) => /Study "M1"/.test(e.message) && /negative reduced weight/.test(e.message) && /netmeta/.test(e.message), 'refusal names the study');
  // also with a preset tau: R fails before tau is used
  assert.throws(() => M.fit([HEAD, ...M1, ...TWO].join('\n'), { inactive: 'p', tauPreset: 0.2, stats }), /Study "M1".*negative reduced weight/);
});

test('the same network without that study, and with a well-formed four-arm study, still fits', () => {
  const r = M.fit([HEAD, ...TWO].join('\n'), { inactive: 'p', stats });
  assert.equal(r.network.k, 6);
  // arm variances 0.01, 0.02, 0.015, 0.012: every contrast variance is a sum of two of them, all weights positive
  const s2 = { a: 0.01, b: 0.02, c: 0.015, p: 0.012 }, mu = { a: 0.5, b: 0.3, c: 0.2, p: 0 };
  const arms = ['a', 'b', 'c', 'p'], ok = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) ok.push(['M2', arms[i], arms[j], mu[arms[i]] - mu[arms[j]], Math.sqrt(s2[arms[i]] + s2[arms[j]])].join(' | '));
  const r2 = M.fit([HEAD, ...ok, ...TWO].join('\n'), { inactive: 'p', stats });
  assert.deepEqual(r2.multiarm, ['M2']);
  assert.ok(r2.random.components.every((c) => Number.isFinite(c.est) && c.se > 0));
});

// Codex edge case on a3eaee16: effects near the top of the double range overflow in a derived estimate; the panel
// returned an infinite a+b estimate and NaN for the standard-NMA Q. Unrepresentable results are refused.
test('a derived estimate that overflows is refused, not shown as Infinity or NaN', () => {
  assert.throws(() => M.fit([HEAD, 'S1 | a+b | b | 1e308 | 1', 'S2 | b | p | 1e308 | 1'].join('\n'), { inactive: 'p', stats }), /supported numerical range/);
});
