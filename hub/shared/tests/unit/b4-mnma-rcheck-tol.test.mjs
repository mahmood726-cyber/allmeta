// [B4] multiplicative-nma: the page's R self-check (multiplicative-nma/rcheck.js, "Download R script" and
// "Verify in R") must work at every unit of the effects.
// The generated script compared page and R with ABSOLUTE tolerances (1e-9 for effects, SEs and CI bounds,
// 1e-6 for tau^2 and AIC) and solved Paule-Mandel tau^2 with uniroot(c(0, max(0.01, ...)), tol = 1e-14).
//   - with effects and SEs x1e-8 an absolute 1e-9 is 10% of an effect and 1e-6 is 1e10 times tau^2, so a wrong
//     page value passed; and netmeta 3.6.1 is not unit-free (its solve() is singular there), so R stopped and
//     the script said MISMATCH for a correct page;
//   - with effects and SEs x1e8 an absolute 1e-9 is below the rounding of a 1e8 effect, so a correct page
//     failed;
//   - uniroot's tol = 1e-14 is absolute: once tau^2 is below ~1e-12 the "root" is the tolerance, not tau^2.
// Requirements tested here (the page's values at x s are its x1 values under the exact unit transformation,
// so the test does not depend on the engine's own scale handling):
//  (1) structure (no R; runs in CI): at x1e-8, x1 and x1e8 the script has no absolute uniroot tolerance and
//      no fixed tau^2 bracket;
//  (2) native R (opt-in, RSCRIPT=<path to Rscript>): a correct page gives MATCH n/n at x1e-8, x1 and x1e8,
//      on the linear and the exponentiated scale (no false alarm);
//  (3) native R: R's own values equal the base-R reference (tests/fixtures/b4-mnma-rcheck-tol-reference.R
//      -> .json, transformed to the scale) to 1e-9 relative at x1e-8, x1 and x1e8;
//  (4) native R: a planted error of 1e-3 relative in any one displayed page value is caught (its row fails,
//      the verdict is MISMATCH) at x1e-8, x1 and x1e8;
//  (5) no row is looser than the former absolute tolerance at x1 (RMS SE below 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-mnma-rcheck-tol-reference.json', root), 'utf8'));
const RSCRIPT = process.env.RSCRIPT;
const RSKIP = RSCRIPT ? false : 'set RSCRIPT=<path to Rscript> to run the generated script in R';
const SCALES = [1e-8, 1, 1e8];
const REL = 1e-9;

function load() {
  const ctx = { console };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'shared/multiplicative-nma.js', 'multiplicative-nma/rcheck.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx;
}
const ctx = load();
const base = ctx.AlmMultiplicativeNMA.fit(ref.rows.map(r => ({ ...r })), ref.treatments);

// The page's fit at x s: effects, SEs and bounds x s, tau^2 x s^2, AIC + 2 n log(s), unit-free numbers unchanged.
function pageAt(s, fit = base) {
  const p = structuredClone(fit), shift = 2 * p.n * Math.log(s);
  for (const t of Object.keys(p.effects)) for (const k of ['estimate', 'seFE', 'se', 'ciLo', 'ciHi']) p.effects[t][k] *= s;
  p.additive.tau2 *= s * s;
  if (p.additive.aic !== null) p.additive.aic += shift;
  if (p.multiplicative.aic !== null) p.multiplicative.aic += shift;
  return p;
}
function state(s, exp = false, page = pageAt(s), rows = ref.rows, treatments = ref.treatments) {
  return { rows: rows.map(r => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi * s, sei: r.sei * s })),
    treatments: treatments.slice(), exp, page };
}
const script = (st) => ctx.AlmRCheck.buildScript(st);

// Run a script in R; returns { verdict, rows: { quantity: { page, R, tol, ok } } } from a full-precision dump.
const DUMP = '\nfor (.i in seq_len(nrow(.chk))) cat("ROW", .chk$quantity[.i], sprintf("%.17g", .chk$page[.i]), ' +
  'sprintf("%.17g", .chk$R[.i]), sprintf("%.17g", .chk$tol[.i]), .chk$ok[.i], "\\n", sep = "\\t")\n';
function runR(txt) {
  const dir = mkdtempSync(join(tmpdir(), 'b4-mnma-rcheck-'));
  try {
    const f = join(dir, 'check.R');
    writeFileSync(f, txt + DUMP);
    const r = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 300000 });
    const lines = (r.stdout || '').split(/\r?\n/);
    const verdict = lines.filter(l => /^(MATCH|MISMATCH) /.test(l)).pop() || null;
    const rows = {};
    for (const l of lines) if (l.startsWith('ROW\t')) {
      const [, q, page, R, tol, ok] = l.split('\t');
      rows[q] = { page: +page, R: +R, tol: +tol, ok: ok === 'TRUE', okRaw: ok };
    }
    return { verdict, rows, out: (r.stdout || '').slice(-4000) + (r.stderr || '').slice(-1000) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

// The x1 reference under the unit transformation, keyed by the script's row names.
function expected(s) {
  const e = { 'contrasts n': ref.n, 'basic parameters p': ref.p, Q: ref.Q, df: ref.df, 'phi = Q/df': ref.phi,
    'I^2 (fraction)': ref.I2, 'additive PM tau^2': ref.tau2 * s * s,
    'AIC additive': ref.aicAdd + 2 * ref.n * Math.log(s), 'AIC multiplicative': ref.aicMult + 2 * ref.n * Math.log(s),
    'Delta AIC (additive - multiplicative)': ref.aicDiff };
  for (const f of ref.effects) {
    e[`${f.trt} vs A estimate`] = f.estimate * s; e[`${f.trt} SE (fixed)`] = f.seFE * s; e[`${f.trt} SE (mult.)`] = f.se * s;
    e[`${f.trt} CI lower`] = f.ciLo * s; e[`${f.trt} CI upper`] = f.ciHi * s;
  }
  return e;
}

test('(0) the page engine at x1 reproduces the base-R reference (1e-9 relative)', () => {
  assert.notEqual(base.ok, false, base.error);
  const e = expected(1), bad = [];
  const got = { Q: base.Q, 'phi = Q/df': base.phi, 'I^2 (fraction)': base.I2, 'additive PM tau^2': base.additive.tau2,
    'AIC additive': base.additive.aic, 'AIC multiplicative': base.multiplicative.aic,
    'Delta AIC (additive - multiplicative)': base.aicDiff };
  for (const f of ref.effects) {
    const x = base.effects[f.trt];
    Object.assign(got, { [`${f.trt} vs A estimate`]: x.estimate, [`${f.trt} SE (fixed)`]: x.seFE,
      [`${f.trt} SE (mult.)`]: x.se, [`${f.trt} CI lower`]: x.ciLo, [`${f.trt} CI upper`]: x.ciHi });
  }
  for (const [q, v] of Object.entries(got)) if (!(rel(v, e[q]) <= REL)) bad.push(`${q}: page ${v}, reference ${e[q]}`);
  assert.deepEqual(bad, []);
  assert.ok(base.additive.tau2 > 0, 'the reference network is heterogeneous, so tau^2 is solved, not floored');
});

test('(1) structure: no absolute uniroot tolerance or fixed tau^2 bracket, at x1e-8, x1 and x1e8', () => {
  for (const s of SCALES) {
    const txt = script(state(s));
    assert.doesNotMatch(txt, /tol\s*=\s*1e-14/, `x${s}: absolute uniroot tolerance`);
    assert.doesNotMatch(txt, /max\(0\.01/, `x${s}: bracket floor in effect units squared`);
    assert.match(txt, /MATCH/, `x${s}: script has a verdict`);
  }
});

test('(2) a correct page gives MATCH at x1e-8, x1 and x1e8, linear and exponentiated', { skip: RSKIP }, () => {
  const bad = [];
  for (const s of SCALES) for (const exp of [false, true]) {
    const r = runR(script(state(s, exp)));
    if (!(r.verdict && /^MATCH (\d+)\/\1$/.test(r.verdict))) {
      const failed = Object.entries(r.rows).filter(([, x]) => !x.ok).map(([q, x]) => `${q} (page ${x.page}, R ${x.R}, tol ${x.tol})`);
      bad.push(`x${s}${exp ? ' exp' : ''}: ${r.verdict}; failed rows: ${failed.join('; ') || r.out}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('(3) R\'s values equal the base-R reference to 1e-9 relative at x1e-8, x1 and x1e8', { skip: RSKIP }, () => {
  const bad = [];
  for (const s of SCALES) {
    const r = runR(script(state(s))), e = expected(s);
    for (const [q, v] of Object.entries(e)) {
      if (!r.rows[q]) { bad.push(`x${s} ${q}: no row (${r.verdict})`); continue; }
      if (!(rel(r.rows[q].R, v) <= REL)) bad.push(`x${s} ${q}: R ${r.rows[q].R}, reference ${v}`);
    }
  }
  assert.deepEqual(bad, []);
});

// Every displayed non-zero value, as a path into the page's fit object.
const PLANTS = [['Q', p => p, 'Q'], ['phi = Q/df', p => p, 'phi'], ['I^2 (fraction)', p => p, 'I2'],
  ['additive PM tau^2', p => p.additive, 'tau2'], ['AIC additive', p => p.additive, 'aic'],
  ['AIC multiplicative', p => p.multiplicative, 'aic'], ['Delta AIC (additive - multiplicative)', p => p, 'aicDiff']];
for (const t of ['B', 'C']) for (const [k, q] of [['estimate', `${t} vs A estimate`], ['seFE', `${t} SE (fixed)`],
  ['se', `${t} SE (mult.)`], ['ciLo', `${t} CI lower`], ['ciHi', `${t} CI upper`]]) PLANTS.push([q, p => p.effects[t], k]);

test('(4) a planted 1e-3 relative error in any displayed value is caught at x1e-8, x1 and x1e8', { skip: RSKIP }, () => {
  const bad = [];
  for (const s of SCALES) {
    // all plants in one script (each row is judged on its own), then one plant alone for the verdict
    const page = pageAt(s);
    for (const [, at, k] of PLANTS) at(page)[k] *= 1 + 1e-3;
    const r = runR(script(state(s, false, page)));
    for (const [q] of PLANTS) {
      if (!r.rows[q]) bad.push(`x${s} ${q}: no row (${r.verdict})`);
      else if (!(Number.isFinite(r.rows[q].R) && Number.isFinite(r.rows[q].tol) && r.rows[q].okRaw === 'FALSE'))
        bad.push(`x${s} ${q}: not a finite comparison that failed (R ${r.rows[q].R}, tol ${r.rows[q].tol}, ok ${r.rows[q].okRaw})`);
      else if (r.rows[q].ok) bad.push(`x${s} ${q}: off by 1e-3 relative and passed (page ${r.rows[q].page}, R ${r.rows[q].R}, tol ${r.rows[q].tol})`);
    }
    const one = pageAt(s);
    one.effects.B.estimate *= 1 + 1e-3;
    const v = runR(script(state(s, false, one))).verdict;
    if (!(v && v.startsWith('MISMATCH '))) bad.push(`x${s}: one planted estimate gives ${v}`);
  }
  assert.deepEqual(bad, []);
});

test('(5) at x1 no row is looser than the former absolute tolerance', { skip: RSKIP }, () => {
  const OLD = { Q: 1e-9, 'phi = Q/df': 1e-9, 'I^2 (fraction)': 1e-9, 'additive PM tau^2': 1e-6, 'AIC additive': 1e-6,
    'AIC multiplicative': 1e-6, 'Delta AIC (additive - multiplicative)': 1e-6 };
  for (const t of ['B', 'C']) for (const w of ['vs A estimate', 'SE (fixed)', 'SE (mult.)', 'CI lower', 'CI upper']) OLD[`${t} ${w}`] = 1e-9;
  const r = runR(script(state(1))), bad = [];
  for (const [q, old] of Object.entries(OLD)) {
    if (!r.rows[q]) bad.push(`${q}: no row`);
    else if (!(r.rows[q].tol <= old)) bad.push(`${q}: tol ${r.rows[q].tol} > former ${old}`);
  }
  assert.deepEqual(bad, []);
});

// Review follow-up (Codex): other networks and far scales. tau^2 = 0 (no root to solve), df = 0 (n = p: no AIC
// comparison, z intervals from netmeta), and the 7-contrast network at x1e-150 and x1e150, where the SE unit is
// computed without squaring a raw SE.
const HOMOG = [['A', 'B', 0.3, 0.2], ['A', 'C', 0.6, 0.2], ['B', 'C', 0.2, 0.3], ['A', 'B', 0.4, 0.25]]
  .map(([trtA, trtB, yi, sei]) => ({ trtA, trtB, yi, sei }));
const TREE = [['A', 'B', 0.3, 0.2], ['A', 'C', 0.6, 0.25]].map(([trtA, trtB, yi, sei]) => ({ trtA, trtB, yi, sei }));
test('(6) MATCH for tau^2 = 0 and df = 0 networks at x1e-8, x1, x1e8, and the main network at x1e-150 and x1e150', { skip: RSKIP }, () => {
  const bad = [], cases = [];
  for (const [name, rows] of [['tau2 = 0', HOMOG], ['df = 0', TREE]]) {
    const fit = ctx.AlmMultiplicativeNMA.fit(rows.map(r => ({ ...r })), ['A', 'B', 'C']);
    assert.notEqual(fit.ok, false, fit.error);
    if (name === 'tau2 = 0') assert.equal(fit.additive.tau2, 0);
    else assert.equal(fit.df, 0);
    for (const s of SCALES) cases.push([`${name} x${s}`, state(s, false, pageAt(s, fit), rows, ['A', 'B', 'C'])]);
  }
  for (const s of [1e-150, 1e150]) cases.push([`7 contrasts x${s}`, state(s)]);
  for (const [name, st] of cases) {
    const r = runR(script(st));
    if (!(r.verdict && /^MATCH (\d+)\/\1$/.test(r.verdict))) {
      const failed = Object.entries(r.rows).filter(([, x]) => !x.ok).map(([q, x]) => `${q} (page ${x.page}, R ${x.R}, tol ${x.tol})`);
      bad.push(`${name}: ${r.verdict}; failed rows: ${failed.join('; ') || r.out}`);
    }
  }
  assert.deepEqual(bad, []);
});

// Review follow-up (Codex round 2): at x1e160 R's tau^2 = tau2n * .u * .u overflows to Inf. An infinite R value
// must be matched only by the same infinity: a finite page tau^2 must fail its row (it passed with tol = Inf).
test('(7) x1e160: an overflowing R tau^2 matches only Inf; a finite page tau^2 fails', { skip: RSKIP }, () => {
  const s = 1e160, page = pageAt(s);
  assert.equal(page.additive.tau2, Infinity, 'the page tau^2 at x1e160 overflows too');
  const clean = runR(script(state(s, false, page)));
  assert.ok(clean.verdict && /^MATCH (\d+)\/\1$/.test(clean.verdict), clean.out);
  for (const wrong of [0, 1e300]) {
    const bad = structuredClone(page);
    bad.additive.tau2 = wrong;
    const r = runR(script(state(s, false, bad)));
    assert.ok(r.verdict && r.verdict.startsWith('MISMATCH '), `page tau^2 ${wrong}: ${r.verdict}`);
    assert.equal(r.rows['additive PM tau^2'].okRaw, 'FALSE', `page tau^2 ${wrong} passed (tol ${r.rows['additive PM tau^2'].tol})`);
    assert.ok(Number.isFinite(r.rows['additive PM tau^2'].tol), 'tolerance is finite');
  }
});
