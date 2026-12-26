// B8 limitation "the converter and the E-value page were validated on overlapping datasets": here the two pages are checked on
// datasets that share nothing. Sorted metadat datasets with 2x2 counts (13 in the bundled metadat 1.4.0) are assigned alternately:
//   converter set  dat.anand1999 gibson2002 hahn2001 laopaiboon2015 lee2004 linde2005 yusuf1985
//   E-value set    dat.egger2001 graves2010 hine1989 lau1992 li2007 nielweise2007
// Reference: metafor 4.8.0 escalc (defaults, 12 measures) and the unmodified EValue 4.1.4 evalues.RR / evalues.OR sources, run in
// webR (fixture and script in effect-size-converter/tests/fixtures/b8-disjoint-datasets.*). Measured: 2,520 converter
// (row x measure) results within 8e-16 relative; 333 E-value cases identical.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const FIX = JSON.parse(readFileSync(new URL('../../../../effect-size-converter/tests/fixtures/b8-disjoint-datasets.json', import.meta.url), 'utf8'));
const EV = require('../../../../shared/evalue.js');
const ctx = { document: { readyState: 'loading', addEventListener() {} }, console }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['shared/effect-size-accuracy.js', 'effect-size-converter/es-plus.js'])
  vm.runInContext(readFileSync(new URL('../../../../' + f, import.meta.url), 'utf8'), ctx);
const ES = ctx.AlmEsPlus;
test('the two reference sets share no dataset', () => {
  const A = new Set(FIX.converter.map(r => r[0])), B = new Set(FIX.evalue.map(r => r[0]));
  assert.ok(A.size >= 6 && B.size >= 5); assert.equal([...A].filter(x => B.has(x)).length, 0);
});
test('converter: every measure on the converter-only datasets equals escalc (1e-9 relative)', () => {
  let n = 0;
  for (const [ds, m, a, b, c, d, yi, vi] of FIX.converter) {
    if (yi == null || vi == null) continue;
    const o = ES.compute(m, { ai: a, bi: b, ci: c, di: d });
    assert.ok(Math.abs(o.yi - yi) <= 1e-9 * Math.max(1, Math.abs(yi)), `${ds} ${m} [${a},${b},${c},${d}] yi ${o.yi} vs ${yi}`);
    assert.ok(Math.abs(o.vi - vi) <= 1e-9 * Math.abs(vi), `${ds} ${m} vi ${o.vi} vs ${vi}`); n++;
  }
  assert.ok(n >= 2000, String(n));
});
test('E-value: estimate and CI E-values on the E-value-only datasets equal EValue 4.1.4 (1e-9 relative)', () => {
  let n = 0;
  for (const [ds, m, rare, est, lo, hi, ep, ec] of FIX.evalue) {
    const o = EV.eValues(m, est, lo, hi, { rare });
    assert.ok(Math.abs(o.point - ep) <= 1e-9 * ep, `${ds} ${m} point ${o.point} vs ${ep}`);
    assert.ok(Math.abs((o.ci == null ? 1 : o.ci) - ec) <= 1e-9 * ec, `${ds} ${m} ci ${o.ci} vs ${ec}`); n++;
  }
  assert.ok(n >= 300, String(n));
});
