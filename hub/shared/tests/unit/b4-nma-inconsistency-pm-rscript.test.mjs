// [B4] nma-inconsistency: the exported self-verifying R script's Paule-Mandel tau2 must be unit-free.
// PR #805 made the page's tau2_PM() unit-free. The R script the page exports (nma-inconsistency/plus-core.js,
// buildRScript) still solved Paule-Mandel with
//     upper <- max(1, var(te)); ... uniroot(..., c(0, upper), tol = .Machine$double.eps^0.75)
// i.e. a bracket floor of 1 effect unit squared and an absolute tolerance of ~1.8e-12 effect units squared,
// so with effects and SEs multiplied by 1e-4 R's tau2 / s^2 was 0.015432 instead of 0.015390, at x1e-6 it was 0
// (two-arm) or 1.27 instead of 0.052 (multi-arm), and at x1e-8 it is nothing but the tolerance. Its own
// self-check compared app and R with |app - R| / max(1, |R|), an absolute test below 1, so at small units no
// tau2, estimate or SE could ever fail it (only the unit-free Q and z happened to catch the wrong tau2).
//  (1) structure (no R needed; runs in CI): the exported script, for a two-arm and a multi-arm network at
//      x1e-8, x1 and x1e8, carries no absolute PM bracket or tolerance, refuses an unbracketable root by name
//      with stop(), and its self-check is relative (no max(1, |R|) floor);
//  (2) native R (opt-in, set RSCRIPT=<path to Rscript>): R's PM tau2 / s^2 equals the reference
//      (tests/fixtures/b4-nma-inconsistency-pm-reference.json, PR #805) to 1e-9 relative at x1e-8, x1e-4, x1
//      and x1e8 (and x0.01, x100), both networks; the whole script passes its self-check at x0.01, x1 and x100.
//      netmeta 3.6.1 itself is not unit-free (at x1e-8 its solve(X - J/n) is singular, at x1e-4 its node-splits
//      are off by ~1e-5 relative, at x1e8 they drift, as recorded in b4-nma-inconsistency.test.mjs at x3e7), so
//      there the script need only be consistent: exit 0 exactly when it prints "N/N quantities match";
//  (3) native R: a planted 1e-4 relative error in the embedded app tau2 or in a node-split estimate at x0.01
//      makes the script exit 1 and name the quantity;
//  (4) the unit floor never loosens the old check: check() keeps max(|R|, 1) as a ceiling (structure), and at
//      x10 (RMS SE 1.48 > 1) a planted 1.2e-6 on a zero node-split estimate and a 1.8e-6 tau2 error, both
//      rejected by the old max(1, |R|) check, are still rejected (native R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { harness, engine } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-inconsistency-pm-reference.json', root), 'utf8'));
const RSCRIPT = process.env.RSCRIPT;
const SCALES = [1e-8, 1, 1e8];
const NETWORKS = ['two', 'multi'];
const text = (net, s) => ref.networks[net].map(r => [r.A, r.B, r.te * s, r.se * s, r.study].join(',')).join('\n');
const refCase = net => ref.cases.find(c => c.network_name === net);

// The script exactly as the page's "Download R script" button builds it (plus-ui.js rScript()).
function exported(net, s, opts = {}) {
  const { c } = harness();
  const P = c.AlmIncoPlusCore, E = engine(c), rows = c.parse(text(net, s));
  const base = P.fitAll(E, rows, 'PM');
  assert.equal(base.status, 'ok', `${net} x${s}: app refused: ${base.reason}`);
  const state = { rows, base };
  if (opts.loo) state.loo = P.loo(E, rows, 'PM');
  const script = P.buildRScript(state, { date: '2026-12-05', loo: !!opts.loo });
  assert.ok(typeof script === 'string' && script.length > 0, `${net} x${s}: empty script`);
  return { script, base };
}
// The R function that fits one analysis, and the self-check, as embedded in the script.
const fitFn = s => { const i = s.indexOf('fit <- function(d, model) {'), j = s.indexOf('\nfull <- fit(d, model)'); assert.ok(i >= 0 && j > i, 'fit() not found'); return s.slice(i, j); };
const checkFn = s => { const i = s.indexOf('check <- function('), j = s.indexOf('\n}\n', i); assert.ok(i >= 0 && j > i, 'check() not found'); return s.slice(i, j + 2); };

// ---------------------------------------------------------------- (1) structure
for (const net of NETWORKS) {
  test(`(1) ${net}: the exported PM solver has no absolute bracket or tolerance and refuses by name`, () => {
    for (const s of SCALES) {
      const { script } = exported(net, s), w = `${net} x${s}`;
      assert.ok(fitFn(script).includes('model == "PM"'), `${w}: fit() has a Paule-Mandel branch`);
      assert.ok(!/max\(\s*1\s*,\s*var\(/.test(script), `${w}: bracket floored at 1 effect unit squared (max(1, var(te)))`);
      assert.ok(!/uniroot\([^\n]*c\(\s*0\s*,\s*upper\s*\)[^\n]*tol\s*=\s*\.Machine\$double\.eps\^0\.75/.test(script),
        `${w}: uniroot on tau2 itself with an absolute tolerance (~1.8e-12 effect units squared)`);
      assert.ok(/stop\([^\n]*"Paule-Mandel tau2 could not be bracketed/.test(script), `${w}: an unbracketable root must stop() with a named message`);
      assert.ok(/stays above its degrees of freedom/.test(script), `${w}: the refusal names why`);
    }
  });
  test(`(1) ${net}: the self-check is relative, with no max(1, |R|) floor`, () => {
    for (const s of SCALES) {
      const { script } = exported(net, s), ck = checkFn(script), w = `${net} x${s}`;
      assert.ok(!/max\(\s*1\s*,\s*abs\(r\)\s*\)/.test(ck), `${w}: check() divides by max(1, |R|), an absolute test below 1:\n${ck}`);
      assert.ok(!/relative to max\(1, \|R\|\)/.test(script), `${w}: the header still describes the max(1, |R|) rule`);
      const tauLine = script.split('\n').find(l => l.startsWith('check("tau2"'));
      assert.ok(tauLine, `${w}: tau2 is checked`);
    }
  });
}

// ---------------------------------------------------------------- (2) native R
// R's PM tau2 is read right after the solver, before netmeta() is called, so it is observed even where
// netmeta's own fit then fails.
function runR(script) {
  const probe = script.replace('\n  m <- netmeta(', '\n  if (!exists("ALM_PROBED")) { ALM_PROBED <<- TRUE; cat(sprintf("ALM_RTAU2 %.17g\\n", tau^2)) }\n  m <- netmeta(');
  assert.notEqual(probe, script, 'tau2 probe not inserted');
  const r = spawnSync(RSCRIPT, ['-'], { input: probe, encoding: 'utf8', timeout: 300000 });
  const m = /ALM_RTAU2 (\S+)/.exec(r.stdout || '');
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', tau2: m ? Number(m[1]) : NaN };
}
const summary = r => `${(r.stdout.match(/allmeta check: .*/) || ['no check line'])[0]}\n${r.stdout.split('\n').filter(l => /: app /.test(l)).slice(0, 6).join('\n')}\n${r.stderr.slice(-600)}`;
const RSKIP = RSCRIPT ? false : 'set RSCRIPT=<path to Rscript> to run the exported script in R';
// R's PM tau2 is checked at every factor. The whole script is required to pass at x0.01, x1 and x100: netmeta
// (the script's reference engine) is itself not unit-free -- at x1e-8 its solve(X - J/n) is singular, at x1e-4
// its back-calculated node-splits already differ from the exact unit transformation by ~1e-5 relative, and at x1e8
// they drift (see b4-nma-inconsistency.test.mjs at x3e7). There the script only has to be consistent: it exits 0
// exactly when it prints "N/N quantities match".
const R_SCALES = [1e-8, 1e-4, 1e-2, 1, 1e2, 1e8];
const netmetaExact = s => s >= 1e-2 && s <= 1e2;

for (const net of NETWORKS) for (const s of R_SCALES) {
  test(`(2) ${net} PM x${s}: R tau2 / s^2 = reference (1e-9); ${netmetaExact(s) ? 'the script passes its self-check' : 'exit status agrees with the check line'}`, { skip: RSKIP }, () => {
    const { script } = exported(net, s), r = runR(script), R = refCase(net).tau2, w = `${net} x${s}`;
    const rel = Math.abs(r.tau2 / (s * s) - R) / R;
    assert.ok(Number.isFinite(rel) && rel <= 1e-9, `${w}: R tau2 / s^2 = ${r.tau2 / (s * s)}, reference ${R} (relative ${rel})\n${summary(r)}`);
    const full = /allmeta check: (\d+)\/\1 quantities match/.test(r.stdout);
    if (netmetaExact(s)) {
      assert.equal(r.status, 0, `${w}: script failed\n${summary(r)}`);
      assert.ok(full, `${w}\n${summary(r)}`);
    } else {
      assert.equal(r.status === 0, full, `${w}: exit ${r.status} but check line says ${full ? 'full match' : 'mismatch'}\n${summary(r)}`);
    }
  });
}

// ---------------------------------------------------------------- (3) the self-check can fail at small units
test('(3) two PM x0.01: a planted 1e-4 relative error in tau2 or a node-split estimate fails the self-check by name', { skip: RSKIP }, () => {
  const { script, base } = exported('two', 1e-2);
  const num = x => x.toPrecision(17);
  const split = base.nodeSplit[0];
  for (const [label, value] of [['tau2', base.tau2], [`${split.comparison}: direct`, split.direct.mean]]) {
    const line = script.split('\n').find(l => l.startsWith(`check(${JSON.stringify(label)}, "rel", ${num(value)},`));
    assert.ok(line, `check line for ${label}`);
    const planted = script.replace(line, line.replace(num(value), num(value * (1 + 1e-4))));
    const r = runR(planted);
    assert.equal(r.status, 1, `planted error in ${label} passed the self-check\n${summary(r)}`);
    const named = r.stdout.split('\n').some(l => l.trim().startsWith(label + ': app '));
    assert.ok(named, `mismatch names ${label}\n${summary(r)}`);
  }
});

// ---------------------------------------------------------------- (4) never looser than the old check
// The unit floor must not loosen the check at large units: whatever max(1, |R|) rejected must still be rejected.
// Reviewer's mutation (PR #809): two-arm network x10 (RMS SE 1.48), "B vs D: direct" is exactly 0; an embedded
// app value of 1.2e-6 failed the old check (threshold 1e-6) but passed a floor of 1.48e-6. Same for tau2 at x10
// (tau2 = 1.539, unit^2 = 2.19): an absolute error of 1.8e-6 failed the old check (1.539e-6) but passed 2.19e-6.
test('(4) structure: check() keeps max(|R|, 1) as a ceiling on its floor', () => {
  for (const net of NETWORKS) for (const s of SCALES) {
    const ck = checkFn(exported(net, s).script);
    assert.ok(/min\(\s*max\(abs\(r\), scale\)\s*,\s*max\(abs\(r\), 1\)\s*\)/.test(ck), `${net} x${s}: check() floor has no max(|R|, 1) ceiling:\n${ck}`);
  }
});
for (const which of ['B vs D: direct', 'tau2']) {
  test(`(4) two PM x10: a mismatch in ${which} that the old max(1, |R|) check rejected is still rejected`, { skip: RSKIP }, () => {
    const { script, base } = exported('two', 10);
    const num = x => x.toPrecision(17);
    const bd = base.nodeSplit.find(x => x.comparison === 'B vs D');
    assert.ok(bd && bd.direct.mean === 0, `B vs D direct is exactly 0 at x10: ${bd && bd.direct.mean}`);
    assert.ok(base.tau2 > 1, `tau2 at x10 is above 1: ${base.tau2}`);
    if (which === 'tau2') { const clean = runR(script); assert.equal(clean.status, 0, `unplanted x10 script must pass\n${summary(clean)}`); }
    const [value, planted] = which === 'tau2' ? [base.tau2, base.tau2 + 1.8e-6] : [0, 1.2e-6];
    const line = script.split('\n').find(l => l.startsWith(`check(${JSON.stringify(which)}, "rel", ${num(value)},`));
    assert.ok(line, `check line for ${which}`);
    const r = runR(script.replace(line, line.replace(num(value), num(planted))));
    assert.equal(r.status, 1, `planted ${which} = ${planted} (R ${value}) passed the self-check\n${summary(r)}`);
    assert.ok(r.stdout.split('\n').some(l => l.trim().startsWith(which + ': app ')), `mismatch names ${which}\n${summary(r)}`);
  });
}
