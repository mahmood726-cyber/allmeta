// multiplicative-ma: the page's R script ("Download R script", "Verify in R") must not print MISMATCH for a correct
// page when the effects are in units such as mmHg, days or money.
// The script compared page and R with a fixed 1e-9. The page's normal quantile is good to about 1.6e-9, so a z limit
// is off by up to 1.6e-9 x SE and every data set with a fixed-effect SE above 0.63 ended in MISMATCH.
// R values: metafor 4.8-0 (R 4.5.1), rma(y, sei = s, method = "FE") and method = "DL", mmHg data below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
const ctx = { console };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['shared/ma-core.js', 'shared/uwls.js', 'multiplicative-ma/re-options.js', 'multiplicative-ma/rcheck.js'])
  vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });

const Y = [-8.2, -4.5, -11, -2.3, -6.7], S = [3.1, 2.4, 4.2, 1.9, 2.8];
const R = { fe: [-7.35482543159233, -2.79466683701006], dl: [-8.24149448653687, -2.68609173913157] };
function state(y, s, method, details, exp = false) {
  const v = s.map((x) => x * x), re = ctx.AlmMmaRe.pool(y, v, { method });
  return { yi: y, sei: s, exp, page: { fe: ctx.AlmMaCore.pool(y, v, { method: 'FE' }), pm: re, uwls: ctx.AlmUWLS.uwls(y, v) },
    re: ctx.AlmMmaRe.extend(re, y, v, 'z', 0.95), opts: { method, test: 'z', details } };
}
// tolerance the script gives a row: the expression after the R value, evaluated as R would
function tolOf(script, name, rValue) {
  const line = script.split('\n').find((l) => l.includes('chk("' + name + '"'));
  assert.ok(line, 'no row ' + name);
  const last = line.trim().replace(/\)$/, '').split(/, (?=rt\(|[\d.e-]+$)/).pop();
  const m = /^rt\((.+)\)$/.exec(last);
  if (!m) return Number(last);
  const a = m[1].split(', ');
  return Number(a[0]) * Math.max(a[2] ? Number(a[2]) : 1, Math.abs(rValue));
}
test('mmHg data: every fixed-effect and DL limit is within the tolerance the script gives it', () => {
  for (const [M, details] of [['PM', false], ['PM', true], ['DL', true]]) {
    const st = state(Y, S, M, details), script = ctx.AlmRCheck.buildScript(st);
    const rows = [['FE CI lower', st.page.fe.ciLo, R.fe[0]], ['FE CI upper', st.page.fe.ciHi, R.fe[1]]];
    if (M === 'DL') rows.push(['DL CI lower (z)', st.re.ciLo, R.dl[0]], ['DL CI upper (z)', st.re.ciHi, R.dl[1]]);
    for (const [n, page, r] of rows) {
      const tol = tolOf(script, n, r);
      assert.ok(Math.abs(page - r) <= tol, `${M} ${n}: page ${page}, R ${r}, tolerance ${tol}`);
      assert.ok(tol < 5e-4, `${M} ${n}: tolerance ${tol} is not below half a displayed unit`);
    }
  }
});
test('the check still fails on a wrong page value: tolerance stays far below the third displayed decimal', () => {
  const st = state(Y, S, 'REML', true), script = ctx.AlmRCheck.buildScript(st);
  for (const n of ['FE estimate', 'FE SE', 'REML estimate', 'REML SE (z)', 'UWLS CI lower', 'PI upper'])
    assert.ok(tolOf(script, n, 6) < 5e-5, n);
});
test('effects with SEs below 0.5: tolerances unchanged', () => {
  const script = ctx.AlmRCheck.buildScript(state([0.1, 0.3, 0.5, 0.2], [0.2, 0.25, 0.18, 0.3], 'PM', false));
  assert.match(script, /fe\$ci\.lb, 1e-9\)/);
  assert.match(script, /pm\$tau2, 1e-6\)/);
  assert.match(script, /threshold = 1e-12, maxiter = 10000\)/);
});
test('one very imprecise study does not loosen the check: the tolerance follows the precise studies', () => {
  for (const [M, details] of [['PM', false], ['REML', true], ['DL', true]]) {
    const st = state([1.2, 1.9, 0.7, 1.4, 30], [0.21, 0.18, 0.3, 0.25, 400], M, details), script = ctx.AlmRCheck.buildScript(st);
    assert.ok(tolOf(script, M + ' tau^2', st.re.tau2) < 5e-5, `${M} tau^2 tolerance ${tolOf(script, M + ' tau^2', st.re.tau2)}, tau^2 ${st.re.tau2}`);
    assert.ok(tolOf(script, M + ' estimate', 1.4) < 5e-5, M);
  }
});
