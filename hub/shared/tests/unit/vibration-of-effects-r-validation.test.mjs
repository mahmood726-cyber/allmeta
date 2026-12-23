// vibration-of-effects: every specification of 14 further datasets against metafor.
//
// vibration-of-effects-r-validation.R runs the app's independent R definition (vibration-of-effects/voe-oracle-core.R:
// metafor::escalc + metafor::rma per specification, quantile(type = 7) percentiles) on a new seeded corpus: 6 sets of
// 2x2 tables (OR and RR x four zero-cell rules, with single-zero, double-zero and all-event arms) and 8 sets of
// effects with variances (homogeneous to very heterogeneous, very small and very large scales), each with tags that
// have missing values, `exclude` and `only` levels that leave 0, 1 or 2 studies, and the full analysis grid: common
// effect + 6 tau2 estimators x 3 CI methods. The app's own fixture covers 7 cases at 1e-6 (absolute); this one is
// scored in units of the data (see TOL). The REML / ML tau2 is the exact likelihood optimum and the Paule-Mandel tau2
// the exact root of its estimating equation, both then passed to rma(tau2 = .): metafor's own iteration stops at a
// lower likelihood (once at tau2 = 0) or does not converge in some specifications; the fixture records which.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const root = path.join(here, '..', '..', '..', '..');
const V = require(path.join(root, 'shared', 'vibration-of-effects.js'));
const { caseInput, arr } = require(path.join(root, 'vibration-of-effects', 'tests', 'harness.cjs'));
const FX = JSON.parse(readFileSync(path.join(here, 'vibration-of-effects-r-validation.json'), 'utf8'));

// Tolerances are in units of the data: estimates, CI bounds and percentiles of estimates in units of the R standard
// error (per specification) or of the median R standard error (per case); SE relative; tau2 relative to
// max(tau2, SE^2); -log10 p and its percentiles relative to max(1, value); shares exact to 1e-12.
const TOL = { est: 1e-8, se: 1e-8, ci: 1e-6, tau2: 1e-7, p: 1e-8 };
const median = (a) => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2]); };

function compareAll() {
  const out = { n: 0, fail: [], specs: 0, fitted: 0, refused: 0, max: {}, ref: {} };
  const chk = (kind, ok, detail) => { out.n++; if (!ok) out.fail.push(kind + ': ' + detail); };
  const num = (kind, id, a, b, scale, tol) => {
    out.n++;
    const d = a == null || b == null ? Infinity : Math.abs(a - b) / scale;
    if (Number.isFinite(d)) out.max[kind] = Math.max(out.max[kind] || 0, d);
    if (!(d <= tol)) out.fail.push(`${kind}: ${id} app ${a} R ${b} (${d})`);
  };
  for (const c of Object.values(FX.cases)) {
    const { data, cfg } = caseInput(c);
    const app = V.run(data, cfg), r = c.result, rs = arr(r.specs);
    chk('grid size', app.grid.size === r.size && app.specs.length === rs.length, `${c.id} ${app.grid.size} vs ${r.size}`);
    const ses = [];
    rs.forEach((R, i) => {
      const A = app.specs[i], id = `${c.id}#${R.index}`;
      out.specs++;
      chk('status', A.status === R.status, `${id} app ${A.status} (${A.reason || ''}) R ${R.status} (${R.reason || ''})`);
      chk('k', A.k === R.k, `${id} ${A.k} vs ${R.k}`);
      if (R.status === 'fit' && A.status === 'fit') {
        out.fitted++; ses.push(R.se); out.ref[R.ref] = (out.ref[R.ref] || 0) + 1;
        num('estimate', id, A.estimate, R.estimate, R.se, TOL.est); num('se', id, A.se, R.se, R.se, TOL.se);
        num('ci', id, A.ciLo, R.ciLo, R.se, TOL.ci); num('ci', id, A.ciHi, R.ciHi, R.se, TOL.ci);
        num('tau2', id, A.tau2, R.tau2, Math.max(R.tau2, R.se * R.se), TOL.tau2);
        num('-log10 p', id, A.mlog10p, R.mlog10p, Math.max(1, R.mlog10p), TOL.p);
      } else if (R.status === 'refused') out.refused++;
    });
    chk('n fitted', app.nFit === r.nFit, `${c.id} ${app.nFit} vs ${r.nFit}`);
    const S = app.summary, RS = r.summary;
    if (RS == null) { chk('no summary', S == null || app.nFit === 0, c.id); continue; }
    const cs = median(ses);
    for (const key of ['P1', 'P50', 'P99', 'range']) num('metric ' + key, c.id, S[key], RS[key], cs, TOL.est);
    for (const key of ['RP', 'RP_text', 'mlog10p_P1', 'mlog10p_P50', 'mlog10p_P99']) num('metric ' + key, c.id, S[key], RS[key], Math.max(1, Math.abs(RS[key])), TOL.p);
    for (const key of ['shareSig', 'shareBelow', 'shareAbove', 'shareSigBelow', 'shareSigAbove']) num('metric ' + key, c.id, S[key], RS[key], 1, 1e-12);
    if (c.scale === 'ratio' || c.type === 'binary') num('metric ROR', c.id, Math.log(S.ROR), Math.log(RS.ROR), cs, TOL.est);
    chk('janus', S.janus === RS.janus, `${c.id} ${S.janus} vs ${RS.janus}`);
    const rc = arr(r.contributions);
    chk('contribution factors', rc.length === app.contributions.length, `${c.id} ${app.contributions.length} vs ${rc.length}`);
    rc.forEach((F) => {
      const AF = app.contributions.find((x) => x.factor === F.factor);
      if (!AF) { chk('factor present', false, `${c.id} ${F.factor}`); return; }
      arr(F.levels).forEach((L, j) => {
        const AL = AF.levels[j], tag = `${c.id} ${F.factor}=${L.level}`;
        chk('level n', AL && AL.level === L.level && AL.n === L.n && AL.nFit === L.nFit, `${tag} ${AL && AL.n}/${AL && AL.nFit} vs ${L.n}/${L.nFit}`);
        for (const key of ['median', 'P1', 'P99', 'shareSig', 'shareBelow']) {
          const a = AL ? AL[key] : undefined, b = L[key];
          if (a == null && b == null) { out.n++; continue; }
          if (key.startsWith('share')) num('level ' + key, tag, a, b, 1, 1e-12); else num('level ' + key, tag, a, b, cs, TOL.est);
        }
      });
    });
  }
  return out;
}

test('vibration-of-effects matches metafor on every specification of the wider corpus', () => {
  const r = compareAll();
  console.log(`vibration-of-effects vs metafor ${FX.meta.metafor}: ${r.n - r.fail.length}/${r.n} checks; ${Object.keys(FX.cases).length} cases, ${r.specs} specifications (${r.fitted} fitted, ${r.refused} refused); max differences (see TOL for units) ${JSON.stringify(r.max)}`);
  console.log(`REML / ML tau2 reference: ${JSON.stringify(r.ref)}`);
  assert.ok(r.specs > 4000 && r.fitted > 2500, "corpus size");
  assert.deepEqual(r.fail.slice(0, 40), []);
});
