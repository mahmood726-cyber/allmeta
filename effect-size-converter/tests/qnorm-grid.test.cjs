// qnorm-grid.test.cjs: the normal quantile of the effect-size converter (shared/effect-size-accuracy.js) and of the
// median-to-mean page must equal R's qnorm (Wichura AS 241) to 1e-14 relative, over p from 1e-300 to 1 - 1e-5 and
// at the quantiles the Wan/Shi formulas use.
//   node --test effect-size-converter/tests/qnorm-grid.test.cjs
// Reference values: fixtures/qnorm-reference-grid.json (exact quantile of the double p, 90-digit arithmetic).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
global.window = global;
const A = require('../../shared/effect-size-accuracy.js');
const grid = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'qnorm-reference-grid.json'), 'utf8')).cases;
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'median-to-mean', 'index.html'), 'utf8');
const s = html.indexOf('function qnorm(p)');
const m2m = new Function(html.slice(s, html.indexOf('function wan(', s)) + ';return qnorm;')();
const TOL = 1e-14;
for (const [name, f] of [['converter (shared/effect-size-accuracy.js)', A.qnorm], ['median-to-mean page', m2m]]) {
  test(`${name}: qnorm within ${TOL} relative of the exact quantile on ${grid.length} probabilities`, () => {
    let worst = 0, at = null;
    for (const [p, q] of grid) {
      const d = Math.abs(f(p) - q) / Math.abs(q);
      if (!(d <= worst)) { worst = d; at = p; }
    }
    assert.ok(worst <= TOL, `worst relative error ${worst} at p = ${at}`);
  });
}
test('both pages give the same quantile as each other to 1e-15 relative', () => {
  for (const [p, q] of grid) if (q !== 0) assert.ok(Math.abs(A.qnorm(p) - m2m(p)) / Math.abs(q) <= 1e-15, 'p = ' + p);
});
