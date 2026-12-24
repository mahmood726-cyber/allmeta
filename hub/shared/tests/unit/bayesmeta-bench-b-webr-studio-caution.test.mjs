// webr-studio, bayesmeta template: caution about the unit of the outcome.
//
// The template runs the real bayesmeta 3.5 on the user's numbers and prints its summary. bayesmeta finds modes,
// "ML" / "MAP" estimates and shortest intervals with optimisers whose tolerance is absolute (about 1e-4), so what
// it prints depends on the unit of the outcome (audit of 2026-12-24, findings 14, 27 and 28; here run in the
// repository's webR, R 4.5.1, on the template's own five studies, effects and SEs multiplied by a constant):
//   x 0.01   shortest 95% interval of mu 0.0826 to 0.3831 for 0.0846 to 0.3850 (2.5% of the posterior SD)
//   x 0.003  mode of tau 0.0316 for 0.0386, lower limit of mu 0.0769 for 0.0846 (10% of the posterior SD)
//   x 0.001  the fit stops ("roundoff error is detected in the extrapolation table"); x 0.0001 also stops
//   x 30, 300, 1000, 10000  "ML marginal" tau 0.0333, 0.0267, 0.0320, 0.0256 for 0.0389; other rows unaffected
// The page cannot correct bayesmeta's output (it is the R package's own); it must say so next to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const page = () => loadPage('webr-studio/index.html', { shared: ['hub/shared/tests/unit/helpers/webr-studio-preload.js'], pick: s => /const TEMPLATES/.test(s) });
const code = (p, k) => vm.runInContext(`TEMPLATES[${JSON.stringify(k)}].code()`, p.ctx);

test('webr-studio bayesmeta template: the R code prints a caution when the standard errors are very small or large', () => {
  const src = code(page(), 'bayesmeta');
  assert.match(src, /median\(d\$se\)/, 'the caution is decided from the median standard error');
  assert.match(src, /< 0\.002/); assert.match(src, /> 2\b/);
  assert.match(src, /Caution/);
  assert.match(src, /shortest intervals/); assert.match(src, /ML marginal/);
  assert.match(src, /[Rr]escale/);
  // the template's own example (median SE 0.09) prints no caution: the condition is false for it
  assert.ok(!(0.09 < 0.002 || 0.09 > 2));
});

test('webr-studio bayesmeta template: the fit and the printed summary are as before', () => {
  const src = code(page(), 'bayesmeta');
  assert.match(src, /res <- bayesmeta\(y = d\$te, sigma = d\$se, labels = d\$label,\s+mu\.prior = c\(0, 100\),\s+tau\.prior = function\(t\) dhalfnormal\(t, scale = 1\)\)/);
  assert.match(src, /print\(res\)/);
  assert.match(src, /Posterior median \(mu\):", round\(res\$summary\["median", "mu"\]/);
});
