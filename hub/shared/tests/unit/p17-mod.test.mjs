// Moderator panel engine (correlation-ma/mod-core.js) against metafor 4.8-0 rma() on the Fisher-z scale
// (p17-mod-reference.R -> p17-mod-reference.json): meta-regression on a numeric moderator, the
// test of moderators for a categorical one, and a separate fit within each subgroup, for every
// estimator (REML, PM, DL, FE) and test (z, knha, adhoc; FE z only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmMetaRegEstimators = require('../../../../meta-regression/estimator-panel.js');
const MOD = require('../../../../correlation-ma/mod-core.js');
const ref = JSON.parse(readFileSync(new URL('./p17-mod-reference.json', import.meta.url)));
// tau^2 by iteration (REML, PM) to 1e-6 relative as in P17; everything else 1e-7 relative to max(1, |R|),
// since a tau^2 difference of 1e-8 propagates into the coefficients.
const close = (a, b, what, tol = 1e-7) => {
  if (b === null) return;
  assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: app ${a} vs metafor ${b}`);
};
let fits = 0;
test('reference corpus', () => { assert.equal(ref.cases.length, 32); });
for (const c of ref.cases) {
  test('metafor rma mods: ' + c.id, () => {
    const studies = c.r.map((r, i) => ({ label: 'S' + i, r, n: c.n[i], value: String(c.g[i]) }));
    for (const f of c.fits) {
      const o = MOD.analyse(studies, { method: f.method, test: f.test, categorical: !!c.levels });
      const w = `${f.method}/${f.test}`;
      assert.equal(o.refused, false, w + ' ' + o.reason);
      if (c.levels) assert.deepEqual(o.levels, c.levels);
      f.b.forEach((b, j) => {
        close(o.reg.coef[j].estimate, b, w + ' b' + j); close(o.reg.coef[j].se, f.se[j], w + ' se' + j);
        close(o.reg.coef[j].ci_lb, f.ci_lb[j], w + ' ci_lb' + j); close(o.reg.coef[j].ci_ub, f.ci_ub[j], w + ' ci_ub' + j);
        close(o.reg.coef[j].p, f.pval[j], w + ' p' + j);
      });
      close(o.reg.QM, f.QM, w + ' QM'); close(o.reg.QMp, f.QMp, w + ' QMp');
      close(o.reg.QE, f.QE, w + ' QE'); close(o.reg.QEp, f.QEp, w + ' QEp');
      close(o.reg.tau2, f.tau2, w + ' tau2', 1e-6);
      if (f.I2 !== null) close(o.reg.I2 / 100, f.I2 / 100, w + ' I2', 1e-6);
      if (f.R2 !== null && o.reg.R2 !== null && !o.reg.r2note) close(o.reg.R2 / 100, f.R2 / 100, w + ' R2', 1e-5);
      if (f.subgroups) f.subgroups.forEach((g, j) => {
        const a = o.subgroups[j]; assert.equal(a.level, g.level); assert.equal(a.k, g.k);
        if (g.k < 2) return;
        close(a.mu, g.b, w + ' ' + g.level + ' b'); close(a.se, g.se, w + ' ' + g.level + ' se');
        close(a.ciLo, g.ci_lb, w + ' ' + g.level + ' ci_lb'); close(a.ciHi, g.ci_ub, w + ' ' + g.level + ' ci_ub');
        close(a.tau2, g.tau2, w + ' ' + g.level + ' tau2', 1e-6);
      });
      fits++;
    }
  });
}
test('every reference fit was compared', () => { assert.ok(fits >= 300, 'fits ' + fits); });

test('refusals and parsing', () => {
  const st = [0.1, 0.2, 0.3, 0.4].map((r, i) => ({ label: 'S' + i, r, n: 50, value: 'a' }));
  assert.match(MOD.analyse(st).reason, /only one category/);
  assert.match(MOD.analyse(st.map(s => ({ ...s, value: '5' }))).reason, /same value/);
  assert.match(MOD.analyse(st.slice(0, 2).map((s, i) => ({ ...s, value: String(i) }))).reason, /need k > 2/);
  assert.match(MOD.analyse(st, { method: 'FE', test: 'knha' }).reason, /not applicable/);
  const p = MOD.parseModerator('# label, setting\nSmith, Jones (2010), lab\nB, 3\nC,\nB, 4\nnolabel');
  assert.equal(p.name, 'setting');
  assert.equal(p.map['Smith, Jones (2010)'], 'lab');
  assert.deepEqual(p.rejected.map(x => x.line), [4, 5, 6]);
});

test('R script reproduces the fit', () => {
  const st = [['A', .1, 40, 'lab'], ['B', .3, 50, 'online'], ['C', .2, 60, 'lab'], ['D', .4, 70, 'online']].map(([label, r, n, value]) => ({ label, r, n, value }));
  const res = MOD.analyse(st, { method: 'PM', test: 'knha' });
  const s = MOD.rScript(st, res);
  assert.match(s, /factor\(dat\$g, levels = c\("lab", "online"\)\)/);
  assert.match(s, /mods = ~ g, data = dat, method = "PM", test = "knha"/);
});
