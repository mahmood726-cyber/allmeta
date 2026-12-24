// cinema/cinema-data.js against netmeta 3.4-0 (R 4.5.1): network estimates, prediction intervals, per-study
// contributions (netcontrib(method = "shortestpath", study = TRUE)), SIDE by back-calculation (netsplit) and the
// design-by-treatment test (decomp.design), common and random effects, on Senn2013 (with its three-arm trial),
// Senn2013 without it (the B10 use case) and Linde2015 (multi-arm, 9 treatments).
// Fixture: cinema/validate/cinema-reference.tsv, written by cinema/validate/cinema-reference.R from the netmeta data;
// cinema-input.tsv holds the same rows in the page's convention (estimate = B minus A).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
globalThis.AlmNmaDisplays = require('../../../../nma/displays-panel.js');
const C = require('../../../../cinema/cinema-data.js');

const input = read('cinema/validate/cinema-input.tsv').trim().split('\n').slice(1).map((l) => l.split('\t').map((s) => s.trim()));
const ref = {};
for (const l of read('cinema/validate/cinema-reference.tsv').split('\n')) {
  if (!l || l[0] === '#') continue;
  const [net, model, q, row, col, v] = l.split('\t').map((s) => s.trim());
  ((ref[net] ||= {})[model] ||= {})[q + '|' + row + '|' + col] = v === 'NA' ? null : Number(v);
}
const NETS = ['Senn2013', 'Senn2013twoarm', 'Linde2015'], MODELS = ['common', 'random'];
const rowsOf = (id) => input.filter((r) => r[0] === id).map((r) => ({ study: r[1], t1: r[2], t2: r[3], est: +r[4], se: +r[5], v: (+r[5]) ** 2, rob: null, indirect: null }));
// Tolerance, fixed before comparing: |page - R| / max(1, |R|) <= 1e-8.
const TOL = 1e-8, seen = {};
function near(a, b, what, field) {
  assert.ok(Number.isFinite(a) && Number.isFinite(b), `${what}: page ${a}, R ${b}`);
  const d = Math.abs(a - b) / Math.max(1, Math.abs(b));
  seen[field] = (seen[field] || 0) + 1;
  assert.ok(d <= TOL, `${what}: page ${a} vs R ${b} (diff ${d})`);
}
const cache = {};
const fit = (id, model) => (cache[id + model] ||= C.assess(rowsOf(id), { model, delta: 0.5 }));

for (const id of NETS) for (const model of MODELS) {
  test(`${id} ${model}: estimates, intervals and prediction intervals equal netmeta`, () => {
    const A = fit(id, model), R = ref[id][model];
    assert.ok(A.ok, A.error);
    for (const c of A.comparisons) {
      const k = '|' + c.t1 + '|' + c.t2;
      near(c.est, R['TE' + k], `${id} ${model} TE ${c.label}`, 'TE');
      near(c.lower, R['lower' + k], `${id} ${model} lower ${c.label}`, 'ci');
      near(c.upper, R['upper' + k], `${id} ${model} upper ${c.label}`, 'ci');
      if (model === 'random') {
        near(c.piLower, R['pilower' + k], `${id} PI lower ${c.label}`, 'pi');
        near(c.piUpper, R['piupper' + k], `${id} PI upper ${c.label}`, 'pi');
      } else assert.equal(c.piLower, null, 'no prediction interval under the common effect model');
    }
    assert.ok(seen.TE > 0);
  });

  test(`${id} ${model}: per-study contributions equal netcontrib(study = TRUE)`, () => {
    const A = fit(id, model), R = ref[id][model];
    let n = 0;
    for (const c of A.comparisons) {
      let sum = 0;
      for (const s of c.studyContribution) {
        const key = 'studycontrib|' + c.t1 + ':' + c.t2 + '|' + s.study;
        assert.ok(key in R, `R has no entry ${key}`);
        near(s.share, R[key], `${id} ${model} contribution of ${s.study} to ${c.label}`, 'contrib'); n++; sum += s.share;
      }
      assert.ok(Math.abs(sum - 1) < 1e-9, `${c.label}: shares add to ${sum}`);
    }
    assert.equal(n, Object.keys(R).filter((k) => k.startsWith('studycontrib|')).length, 'every R entry compared');
  });

  test(`${id} ${model}: direct, indirect and SIDE p equal netsplit; design-by-treatment test equals decomp.design`, () => {
    const A = fit(id, model), R = ref[id][model], G = ref[id].common;
    near(A.global.Q, G['Qinc||'], `${id} Q between designs`, 'Qinc');
    assert.equal(A.global.df, G['dfinc||']);
    if (A.global.df > 0) near(A.global.p, G['pinc||'], `${id} p between designs`, 'Qinc');
    let both = 0;
    for (const c of A.comparisons) {
      const k = '|' + c.t1 + ':' + c.t2 + '|', rDirect = R['directTE' + k] !== null, rIndirect = R['indirectTE' + k] !== null;
      assert.equal(c.hasDirect, rDirect, `${c.label}: direct evidence`);
      assert.equal(c.hasIndirect, rIndirect, `${c.label}: indirect evidence`);
      near(c.propDirect, R['prop' + k] ?? 0, `${id} ${model} direct proportion ${c.label}`, 'prop');
      if (!(rDirect && rIndirect)) { assert.equal(c.side, null); assert.equal(c.domains.incoherence.basis, 'global'); continue; }
      both++;
      near(c.side.direct, R['directTE' + k], `${c.label} direct`, 'side'); near(c.side.directLower, R['directlower' + k], `${c.label} direct lower`, 'side'); near(c.side.directUpper, R['directupper' + k], `${c.label} direct upper`, 'side');
      near(c.side.indirect, R['indirectTE' + k], `${c.label} indirect`, 'side'); near(c.side.indirectLower, R['indirectlower' + k], `${c.label} indirect lower`, 'side'); near(c.side.indirectUpper, R['indirectupper' + k], `${c.label} indirect upper`, 'side');
      near(c.side.p, R['sidep' + k], `${c.label} SIDE p`, 'side');
    }
    assert.ok(both >= 5, `${id}: ${both} comparisons with direct and indirect evidence`);
  });
}

test('Senn2013 random effects tau2 equals netmeta', () => {
  near(fit('Senn2013', 'random').tau2, ref.Senn2013.random['tau2||'], 'tau2', 'tau2');
  near(fit('Senn2013twoarm', 'random').tau2, ref.Senn2013twoarm.random['tau2||'], 'tau2', 'tau2');
});
