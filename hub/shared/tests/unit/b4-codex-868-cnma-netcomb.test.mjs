// Codex review of PR #868 (component-nma multi-arm panel, cnma-multiarm.js), fail-first against netmeta 3.4 (R 4.5.1).
//
// 1. Large raw-unit effects. The reduced weights came from netmeta's invmat, solve(Lt - J/k) + J/k, which loses about
//    log10(seTE^2) digits: with effects and SEs scaled by 1e5 the page showed SE 0 and p < 0.0001 for components
//    (a negative variance was silently clamped to 0). netmeta itself degrades the same way:
//      d$TE <- d$TE * s; d$seTE <- d$seTE * s   # d = the panel's example (17 contrasts, 3 multi-arm studies)
//      discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = "placebo")
//      s = 1:   Comp.common = -0.440439715476244, -0.201935499819605, -0.132760081620370
//               seComp.common = 0.0919977812027751, 0.1313344084795485, 0.0973506484048212; tau = 0; Q.additive = 6.7924086962293053
//      s = 1e4: seComp.common / s = 0.0920015906583891, 0.1313283847369527, 0.0973529918392291 (drift 4e-5)
//      s = 1e5: warnings "NaNs produced"; seComp.common = NaN NaN NaN, Comp.common / s = 0.00074, 0.578, -0.309
//               (garbage); netcomb(netmeta(...), inactive = "placebo") gives the same NaN SEs.
//    The model is exactly scale-equivariant (TE, seTE x s => Comp, seComp, tau x s; Q, z, p unchanged), so the
//    correct answer at scale s is R's s = 1 answer times s; that is what is pinned here, for the panel example and
//    for netmeta's Linde2016 face-to-face subset (multi-arm, tau > 0; R numbers from fixtures/cnma-multiarm-reference.json).
// 2. inactive = a name that is not in the network: netmeta refuses it.
//      discomb(..., inactive = "control")  -> Error: Argument 'inactive' must be "drug", "education", "exercise", or "placebo".
//      netcomb(netmeta(...), inactive = "control") -> the same error.
//      inactive = "Placebo" is matched case-insensitively (same components as "placebo").
// 3. Windows line endings: the same text with \r\n fits identically.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const html = read('component-nma/index.html');
const fixture = JSON.parse(read('hub/shared/tests/fixtures/cnma-multiarm-reference.json'));
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);
const stats = { isquared: ctx.isquared, chisqUpper: ctx.chisqUpper, normQuantile: ctx.normQuantile, pTwoSided: ctx.pTwoSided };
const M = require('../../../../component-nma/cnma-multiarm.js');

const textOf = (inp, s, eol = '\n') => ['study | treat1 | treat2 | TE | seTE',
  ...inp.studlab.map((st, i) => [st, inp.treat1[i], inp.treat2[i], inp.TE[i] * s, inp.seTE[i] * s].join(' | '))].join(eol);
const near = (a, b, what, tol = 1e-8) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);

for (const id of ['panel-example', 'Linde2016-face']) {
  const c = fixture.cases.find((x) => x.id === id && x.setting === 'S1');
  for (const s of [1e4, 1e5, 1e6, 1e-4]) {
    test(`${id} with effects and SEs x ${s}: R's numbers x ${s} (no zero SE, no precision loss)`, () => {
      const r = M.fit(textOf(c.input, s), { inactive: c.inactive || '', stats });
      for (const model of ['common', 'random']) {
        c.comps.forEach((name, i) => {
          const g = r[model].components.find((x) => x.name === name.toLowerCase());
          assert.ok(g.se > 0, `${model} ${name}: SE must be positive, page ${g.se}`);
          near(g.est / s, c[model].components.est[i], `${model} ${name} est`);
          near(g.se / s, c[model].components.se[i], `${model} ${name} se`);
          near(g.z, c[model].components.z[i], `${model} ${name} z`);
        });
      }
      near(r.tau / s, c.tau, 'tau');
      near(r.Q_additive, c.Q_additive, 'Q.additive');
    });
  }
}

test('panel example x 1e5: drug common SE is 9199.78 (R s = 1: 0.0919977812027751), not 0', () => {
  const c = fixture.cases.find((x) => x.id === 'panel-example' && x.setting === 'S1');
  const r = M.fit(textOf(c.input, 1e5), { inactive: 'placebo', stats });
  near(r.common.components.find((x) => x.name === 'drug').se, 0.0919977812027751 * 1e5, 'drug se');
  near(r.random.components.find((x) => x.name === 'exercise').se, 0.0973506484048212 * 1e5, 'exercise random se');
});

test('an inactive treatment not in the network is refused, as discomb / netcomb refuse it', () => {
  const c = fixture.cases.find((x) => x.id === 'panel-example' && x.setting === 'S1');
  const txt = textOf(c.input, 1);
  assert.throws(() => M.fit(txt, { inactive: 'control', stats }), /Inactive component "control" is not in the network.*"drug", "education", "exercise", "placebo"/);
  assert.deepEqual(M.fit(txt, { inactive: 'Placebo', stats }).comps, ['drug', 'education', 'exercise']);
  assert.deepEqual(M.fit(txt, { inactive: 'drug', stats }).comps, ['education', 'exercise', 'placebo']);
  assert.deepEqual(M.fit(txt, { inactive: '', stats }).comps, ['drug', 'education', 'exercise', 'placebo']);
});

test('Windows CRLF input fits exactly as LF input', () => {
  const c = fixture.cases.find((x) => x.id === 'panel-example' && x.setting === 'S1');
  const lf = M.fit(textOf(c.input, 1), { inactive: 'placebo', stats });
  const crlf = M.fit(textOf(c.input, 1, '\r\n') + '\r\n', { inactive: 'placebo', stats });
  assert.deepEqual(crlf, lf);
  // Headerless four-field rows (main panel's format) with CRLF read the same as with LF.
  const four = 'drug | placebo | -0.32 | 0.212\ndrug+exercise | placebo | -0.50 | 0.224\nexercise | placebo | 0.10 | 0.187';
  assert.deepEqual(M.fit(four.replace(/\n/g, '\r\n'), { inactive: 'placebo', stats }), M.fit(four, { inactive: 'placebo', stats }));
});

// Codex review of b438223e: with zero residual df the standard NMA's Q was assumed 0, but multi-arm contrasts that are
// consistent only up to rounding leave a residual Q there, and the whole of it was reported as non-additivity.
// R 4.6.0, netmeta 3.7.0: discomb(TE, seTE, treat1, treat2, studlab, data = d, inactive = "p") on the rows below:
//   Q.additive 6.24999999965339 (df 1), Q.standard 6.2499999996534 (df 0), Q.diff 0 (df 1), pval.Q.diff 1
//   (page before: Q.standard 0, Q.diff 6.25, p 0.0124: evidence against additivity that is not there).
test('additivity test when the standard NMA has zero residual df: its Q is computed, not assumed 0', () => {
  const t = ['study | treat1 | treat2 | TE | seTE', 'S1 | a | p | .002 | .0002', 'S1 | b | p | .004 | .0002', 'S1 | a+b | p | .006 | .0002',
    'S1 | b | a | .001 | .0002', 'S1 | a+b | a | .004 | .0002', 'S1 | a+b | b | .002 | .0002', 'S2 | c | p | .003 | .0002'].join('\n');
  const r = M.fit(t, { inactive: 'p', stats });
  near(r.Q_additive, 6.24999999965339, 'Q.additive', 1e-6); assert.equal(r.df_Q_additive, 1);
  near(r.Q_standard, 6.2499999996534, 'Q.standard', 1e-6); assert.equal(r.df_Q_standard, 0);
  assert.ok(Math.abs(r.Q_diff) < 1e-6, 'Q.diff ' + r.Q_diff); assert.equal(r.df_Q_diff, 1);
  assert.equal(r.pval_Q_diff, 1);
});
