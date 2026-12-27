import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('dta-sroc/index.html');
const start = html.indexOf('    function faganSvg(');
const end = html.indexOf('    function deeksSvg(', start);
assert.ok(start >= 0 && end > start, 'production SVG renderer must exist');

for (const [path, name] of [
  ['shared/dta-bivariate.js', 'AlmDTABivariate'],
  ['dta-sroc/plus-bivariate.js', 'AlmDTAPlusBivariate'],
]) {
  const context = vm.createContext({ matchMedia: () => ({ matches: false }) });
  vm.runInContext(read(path), context);
  const api = context[name];
  context.window = { AlmDTABivariate: api };
  vm.runInContext(html.slice(start, end), context);

  test(`${path}: fixed-effect Fagan SVG rounds the 12.5% posterior to 13%`, () => {
    // Synthetic arithmetic control: at prevalence 1/5, LR- = .36/.63 = 4/7,
    // so posterior odds = 1/7 and posterior probability = 1/8 exactly.
    const rows = Array.from({ length: 4 }, () => ({ tp: 64, fp: 37, fn: 36, tn: 63 }));
    const fit = api.fit(rows, { method: 'fixed' });
    assert.ok(Math.abs(api.fagan(fit.lrPos, fit.lrNeg, 0.2).postNeg - 1 / 8) < 1e-15);
    assert.match(context.faganSvg(fit), /pre 20% → \+test 30%, −test 13%<\/text>/);
  });

  test(`${path}: both SVG labels round half-percent ties and nearby values consistently`, () => {
    for (const [posterior, expected] of [
      [0, '0'], [0.12499999, '12'], [0.125, '13'], [0.12500001, '13'],
      [0.295, '30'], [0.995, '100'], [1, '100'],
    ]) {
      // Invert Bayes at pre=1/5 to exercise the real engine and renderer.
      const lr = 4 * posterior / (1 - posterior);
      const svg = context.faganSvg({ lrPos: lr, lrNeg: lr });
      assert.ok(svg.includes(`+test ${expected}%, −test ${expected}%</text>`),
        `posterior ${posterior} should display ${expected}% in both labels`);
    }
  });
}
