// R-bug bench, lane nm-comp: component NMA multi-arm panel (cnma-multiarm.js) against netmeta::discomb, the call the
// panel names, on rows in shuffled order, contrasts written in either direction, study labels that sort differently
// by locale and one three-arm study. Fixture: rbug-nm-comp-cnma-shuffled-r.json from rbug-nm-comp-cnma-shuffled-r.R
// (netmeta 3.4-0 in webR). Fault classes pinned: results attached to the wrong component or study after reordering;
// a level that changes the heading only (register rows 9, 10, 11, 12, 17, 18, 79, 80, 101, 102).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const html = readFileSync(path.join(ROOT, 'component-nma', 'index.html'), 'utf8');
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
const M = require(path.join(ROOT, 'component-nma', 'cnma-multiarm.js'));
const FX = JSON.parse(readFileSync(new URL('./rbug-nm-comp-cnma-shuffled-r.json', import.meta.url), 'utf8'));
const d = FX.data;
const text = (order) => 'study | treat1 | treat2 | TE | seTE\n' + order.map((i) => [d.studlab[i], d.treat1[i], d.treat2[i], d.TE[i], d.seTE[i]].join(' | ')).join('\n');
const idx = d.TE.map((_, i) => i);

function check(res, r, label) {
  assert.deepEqual(res.common.components.map((c) => c.name), r.comps, `${label}: components in the order of R`);
  let worst = 0;
  for (const model of ['common', 'random']) res[model].components.forEach((c, i) => {
    for (const [mine, theirs] of [[c.est, r[`Comp.${model}`][i]], [c.se, r[`seComp.${model}`][i]], [c.lower, r[`lower.Comp.${model}`][i]], [c.upper, r[`upper.Comp.${model}`][i]]]) {
      worst = Math.max(worst, Math.abs(mine - theirs));
      assert.ok(Math.abs(mine - theirs) < 1e-9, `${label} ${model} ${c.name}: ${mine} against R ${theirs}`);
    }
  });
  for (const k of ['Q_additive', 'tau2', 'Q_standard', 'Q_diff']) assert.ok(Math.abs(res[k] - r[k]) < 1e-9, `${label} ${k}: ${res[k]} against R ${r[k]}`);
  for (const k of ['df_Q_additive', 'df_Q_standard', 'df_Q_diff']) assert.equal(res[k], r[k], `${label} ${k}`);
  return worst;
}

test('fixture: netmeta discomb at two levels, ten rows with a three-arm study', () => {
  assert.match(FX.netmeta, /^3\./);
  assert.equal(d.TE.length, 10);
  assert.equal(d.studlab.filter((s) => s === 'Zed 2001').length, 3);
  assert.ok(FX.levels['0.95'].tau2 > 0, 'the random-effects model differs from the common-effect model');
});

test('components, intervals at 95% and 80%, tau2 and the Q statistics equal discomb for the rows as entered', () => {
  check(M.fit(text(idx), { inactive: 'control', stats }), FX.levels['0.95'], '95%');
  const r80 = M.fit(text(idx), { inactive: 'control', stats, level: 0.8 });
  assert.equal(r80.level, 0.8);
  check(r80, FX.levels['0.8'], '80%');
});

test('the same holds with the rows in reverse and in two other orders', () => {
  for (const order of [idx.slice().reverse(), [3, 7, 0, 9, 4, 1, 8, 2, 6, 5], [5, 2, 8, 1, 6, 9, 0, 4, 7, 3]]) {
    check(M.fit(text(order), { inactive: 'control', stats }), FX.levels['0.95'], 'order ' + order.join(''));
  }
});

test('two spellings of one combination are refused by name, not analysed as two treatments', () => {
  const t = text(idx).replace('9 | drug | drug+exercise', '9 | drug | exercise+drug');
  assert.notEqual(t, text(idx));
  assert.throws(() => M.fit(t, { inactive: 'control', stats }), /same components; write each treatment one way/);
});
