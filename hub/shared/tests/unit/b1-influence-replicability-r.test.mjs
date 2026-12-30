// influence/replicability.js against R: metarep 1.2.1 (run from its CRAN source on meta 8.3 objects) and the same
// quantities written from the definitions in base R, in logarithms (influence/validate/replicability-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const R = require(join(root, 'influence', 'replicability.js'));
const ref = JSON.parse(readFileSync(join(root, 'influence', 'validate', 'replicability-reference.json'), 'utf8'));
const nn = (x) => (x === 'NaN' || x === null ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b) => { a = nn(a); b = nn(b); if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return 0; return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300); };
const rows = (s) => ref.sets[s].te.map((te, i) => ({ te, se: ref.sets[s].se[i], label: 'S' + (i + 1) }));
const same = (a, b) => (a === null && b === null) || a === b;
const NO_STUDIES = /No studies to combine/, FISHER = /Fisher scoring algorithm did not converge/;

// what metarep's choice of studies does for one direction: how many p-values it combines, and whether the 1e-39 floor applies
function rChoice(rw, u, side, t) {
  const s = side === 'less' ? 0 : 1, p = rw.map((r) => { const z = r.te / r.se; return s === 0 ? R._pnormBoth(z)[0] : R._pnormBoth(z)[1]; }), n = p.length;
  if (u === 1) return { count: n, wanted: n, floor: t === 1 && p.some((v) => v < 1e-40) };
  if (u > p.filter((v) => v <= t).length) return { count: n - u + 1, wanted: n - u + 1, floor: false, early: true };
  const rank = p.map((v) => p.filter((o) => o < v).length + (p.filter((o) => o === v).length + 1) / 2), kept = p.filter((v, i) => rank[i] >= u);
  return { count: kept.length, wanted: n - u + 1, floor: t === 1 && kept.length > 1 && kept.some((v) => v < 1e-40) };
}
const sidesOf = (alt) => (alt === 'two-sided' ? ['less', 'greater'] : [alt]);

test('reference: 22 data sets, 1,305 metarep() calls, 396 bounds, 225 common-effect calls and 45 common-effect bounds', () => {
  assert.equal(Object.keys(ref.sets).length, 22); assert.equal(ref.calls.length, 1305); assert.equal(ref.umax.length, 396); assert.equal(ref.common.length, 225); assert.equal(ref.cumax.length, 45);
  assert.match(ref.provenance.versions.metarep, /^1\.2\.1/); assert.match(ref.provenance.versions.meta, /^8\./);
  for (const t of [0.05, 0.5, 1]) for (const alt of ['less', 'greater', 'two-sided']) assert.ok(ref.calls.filter((c) => c.t === t && c.alternative === alt).length === 145);
});

test('r-value equals the definition (base R, in logarithms) in every call, including those R stops on', () => {
  let worst = 0, n = 0;
  for (const c of ref.calls) {
    const a = R.analyse(rows(c.set), { u: c.u, t: c.t, alternative: c.alternative });
    const d = rel(a.r, c.own); worst = Math.max(worst, d); n++;
    assert.ok(d < 1e-10, `${c.set} u=${c.u} t=${c.t} ${c.alternative}: ${a.r} vs ${c.own}`);
    if (c.alternative !== 'two-sided' && Number.isFinite(c['own.log']) && c['own.log'] < -700) {
      const lr = R.rValue(rows(c.set), c.u, c.alternative, c.t).logR; assert.ok(Math.abs(lr - c['own.log']) < 1e-9 * Math.abs(c['own.log']), `${c.set} log r ${lr} vs ${c['own.log']}`);
    }
  }
  assert.equal(n, 1305); assert.ok(worst < 1e-12, String(worst));
});

test('the step-by-step port of metarep reproduces what R prints in every call R completes', () => {
  let worst = 0, n = 0;
  for (const c of ref.calls) { if (c.error) continue; n++;
    const a = R.analyse(rows(c.set), { u: c.u, t: c.t, alternative: c.alternative }); const d = rel(a.rR, c.r); worst = Math.max(worst, d);
    assert.ok(d < 1e-10, `${c.set} u=${c.u} t=${c.t} ${c.alternative}: ${a.rR} vs ${c.r}`); }
  assert.equal(n, 1269); assert.ok(worst < 1e-12, String(worst));
});

test('metarep differs from the definition exactly where tied p-values change how many it combines, or its 1e-39 floor applies', () => {
  const bySet = {}; let differ = 0, tie = 0, floor = 0, larger = 0, smaller = 0, explainedNoDiff = 0;
  for (const c of ref.calls) { if (c.error) continue;
    const rw = rows(c.set), ch = sidesOf(c.alternative).map((s) => rChoice(rw, c.u, s, c.t));
    const hasTie = ch.some((x) => x.count !== x.wanted), hasFloor = ch.some((x) => x.floor), d = rel(c.r, c.own) > 1e-9;
    if (d) { differ++; bySet[c.set] = (bySet[c.set] || 0) + 1; if (hasTie) tie++; else if (hasFloor) floor++;
      assert.ok(hasTie || hasFloor, `unexplained difference: ${c.set} u=${c.u} t=${c.t} ${c.alternative} R ${c.r} definition ${c.own}`);
      if (nn(c.r) > c.own) larger++; else smaller++;
      const a = R.analyse(rw, { u: c.u, t: c.t, alternative: c.alternative }); assert.match(a.notes.join(' '), /emulated metarep statistic is/);
    } else {
      if (hasTie || hasFloor) explainedNoDiff++;
      const a = R.analyse(rw, { u: c.u, t: c.t, alternative: c.alternative }); assert.doesNotMatch(a.notes.join(' '), /emulated metarep statistic is/);
    }
  }
  assert.deepEqual({ differ, tie, floor, larger, smaller }, { differ: 52, tie: 44, floor: 8, larger: 44, smaller: 8 });
  assert.deepEqual(bySet, { 'page.example': 6, 'ties.all': 7, null: 1, 'beyond.pnorm': 10, 'ties.two': 7, 'mixed.directions': 6, 'ties.three': 7, 'one.study.carries': 1, 'very.strong': 7 });
  assert.ok(explainedNoDiff > 0);
});

test('the page example at u = 7: two studies share a z-value (0.40 / 0.15 and 0.32 / 0.12) and R prints an r-value 27 times the definition', () => {
  const rw = rows('page.example'), z = rw.map((r) => r.te / r.se); assert.equal(z[2], z[7]); assert.equal(new Set(z).size, 9);
  const c = ref.calls.find((q) => q.set === 'page.example' && q.u === 7 && q.t === 0.05 && q.alternative === 'greater');
  const a = R.analyse(rw, { u: 7, t: 0.05, alternative: 'greater' });
  assert.ok(rel(a.r, c.own) < 1e-12); assert.ok(rel(a.rR, c.r) < 1e-12); assert.ok(c.r / c.own > 27 && c.r / c.own < 28, String(c.r / c.own));
  assert.equal(a.used.length, 4); assert.equal(rChoice(rw, 7, 'greater', 0.05).count, 3);
  assert.match(a.notes.join(' '), /identical z-values, and metarep then combines a different number of p-values/);
});

test('R stops with an error in 36 calls where the r-value exists: no study left after ties, or the refit of the worst-case subset fails', () => {
  const err = ref.calls.filter((c) => c.error); assert.equal(err.length, 36);
  assert.equal(err.filter((c) => NO_STUDIES.test(c.error)).length, 30); assert.equal(err.filter((c) => FISHER.test(c.error)).length, 6);
  for (const c of err) { const rw = rows(c.set);
    if (NO_STUDIES.test(c.error)) assert.ok(sidesOf(c.alternative).some((s) => rChoice(rw, c.u, s, c.t).count === 0), `${c.set} u=${c.u} ${c.alternative}`);
    else assert.equal(c.set, 'sim9');
    const a = R.analyse(rw, { u: c.u, t: c.t, alternative: c.alternative }); assert.ok(a.r >= 0 && a.r <= 1 && rel(a.r, c.own) < 1e-10); }
  // and the other way round: R never completes a call in which no study is left
  for (const c of ref.calls) if (!c.error) assert.ok(sidesOf(c.alternative).every((s) => rChoice(rows(c.set), c.u, s, c.t).count > 0));
});

test('metarep labels the method the wrong way round: "Pearson" with truncation, "Truncated-Pearson" without', () => {
  for (const c of ref.calls) { if (c.error) continue; assert.equal(c.method, c.t < 1 ? 'Pearson' : 'Truncated-Pearson'); }
  assert.match(R.analyse(rows('bcg'), { u: 2, t: 0.05 }).method, /^Truncated Pearson \(t = 0\.05\)/); assert.match(R.analyse(rows('bcg'), { u: 2, t: 1 }).method, /^Pearson \(Fisher\), no truncation/);
});

test('lower bounds on the number of studies with an effect equal the definition in all 396 calls; R differs in 39 and stops in 24', () => {
  let rDiff = 0, rErr = 0; const sets = new Set();
  for (const c of ref.umax) {
    const a = R.analyse(rows(c.set), { u: 1, t: c.t, alternative: c.alternative, confidence: c.confidence });
    assert.equal(a.umax.less ? a.umax.less.u : null, c['own.uL'], `${c.set} ${c.t} ${c.alternative} ${c.confidence} uL`); assert.equal(a.umax.greater ? a.umax.greater.u : null, c['own.uR'], `${c.set} ${c.t} ${c.alternative} ${c.confidence} uR`);
    if (c.error) { rErr++; assert.ok(['sim9', 'ties.all'].includes(c.set)); continue; }
    if (!same(c.uL, c['own.uL']) || !same(c.uR, c['own.uR'])) { rDiff++; sets.add(c.set); if (c.uL !== null) assert.ok(c.uL <= c['own.uL']); if (c.uR !== null) assert.ok(c.uR <= c['own.uR']); }
  }
  assert.equal(rErr, 24); assert.equal(rDiff, 39); assert.deepEqual([...sets].sort(), ['beyond.pnorm', 'mixed.directions', 'ties.three', 'ties.two']);
});

test('common-effect version: r-value identical to metarep and to all subsets written out, in all 225 calls', () => {
  let worst = 0;
  for (const c of ref.common) { assert.ok(!c.error);
    const a = R.analyse(rows(c.set), { u: c.u, alternative: c.alternative, common: true });
    worst = Math.max(worst, rel(a.r, c.own), rel(a.r, c.r)); assert.ok(rel(a.r, c.own) < 1e-10 && rel(a.r, c.r) < 1e-10, `${c.set} u=${c.u} ${c.alternative}: ${a.r} ${c.r} ${c.own}`);
    assert.equal(a.rR, null); assert.equal(a.method, 'Common-effect'); assert.equal(a.used.length, rows(c.set).length - c.u + 1); }
  assert.ok(worst < 1e-12, String(worst));
});

test('common-effect bounds: the page equals the definition; metarep never fills u_L (its test reads "less " with a space) and gives one number for two-sided', () => {
  let wrongLabel = 0, twoSidedLess = 0;
  for (const c of ref.cumax) { assert.ok(!c.error);
    const a = R.analyse(rows(c.set), { u: 1, alternative: c.alternative, confidence: c.confidence, common: true });
    assert.equal(a.umax.less ? a.umax.less.u : null, c['own.uL']); assert.equal(a.umax.greater ? a.umax.greater.u : null, c['own.uR']);
    assert.equal(c.uL, null);
    if (c.alternative === 'less') { assert.equal(c.uR, c['own.uL']); wrongLabel++; }
    else if (c.alternative === 'greater') assert.equal(c.uR, c['own.uR']);
    else { assert.equal(c.uR, Math.max(c['own.uL'], c['own.uR'])); if (c['own.uL'] > c['own.uR']) twoSidedLess++; }
  }
  assert.equal(wrongLabel, 15); assert.equal(twoSidedLess, 3);
});

test('extreme z-values: the page works in logarithms, R prints 0 or the value of its 1e-39 floor', () => {
  const rw = rows('very.strong'), c = ref.calls.find((q) => q.set === 'very.strong' && q.u === 2 && q.t === 1 && q.alternative === 'greater');
  const a = R.analyse(rw, { u: 2, t: 1, alternative: 'greater' });
  assert.ok(rel(a.r, c.own) < 1e-12); assert.ok(c.own < 1e-250 && c.own > 0); assert.ok(c.r > 1e-120);
  assert.match(a.notes.join(' '), /underflows|1e-39/);
  const far = [{ te: 45, se: 1 }, { te: 50, se: 1 }, { te: 41, se: 1 }];                 // every upper tail is below the smallest double
  const v = R.rValue(far, 2, 'greater', 1); assert.equal(v.r, 0); assert.ok(Number.isFinite(v.logR) && v.logR < -1800);
  assert.equal(R.rValue(far, 2, 'less', 1).r, 1);
});

test('refusals: fewer than two studies, bad standard errors, u outside 1..n, t outside (0, 1], too many subsets', () => {
  const ok = rows('bcg');
  assert.throws(() => R.analyse([ok[0]], { u: 1 }), (e) => e.refusal === true);
  assert.throws(() => R.analyse([ok[0], { te: 1, se: 0 }], { u: 1 }), (e) => e.refusal === true);
  assert.throws(() => R.analyse([ok[0], { te: NaN, se: 1 }], { u: 1 }), (e) => e.refusal === true);
  for (const u of [0, ok.length + 1, 1.5, NaN]) assert.throws(() => R.analyse(ok, { u }), (e) => e.refusal === true, String(u));
  for (const t of [0, -0.1, 1.01, NaN]) assert.throws(() => R.analyse(ok, { u: 2, t }), (e) => e.refusal === true, String(t));
  assert.throws(() => R.analyse(ok, { u: 2, alternative: 'both' }), (e) => e.refusal === true);
  assert.throws(() => R.analyse(ok, { u: 2, confidence: 1 }), (e) => e.refusal === true);
  const many = Array.from({ length: 30 }, (_, i) => ({ te: 0.1 + i / 100, se: 0.1 }));
  assert.throws(() => R.rValueCommon(many, 15, 'greater'), (e) => e.refusal === true && /subsets/.test(e.message));
  const a = R.analyse(many, { u: 2, common: true }); assert.match(a.notes.join(' '), /stop before that u/);
});

test('CSV and R code carry the analysis', () => {
  const rw = rows('page.example'), o = { u: 7, t: 0.05, alternative: 'greater', confidence: 0.95 }, a = R.analyse(rw, o), csv = R.csv(a, rw).split('\n');
  assert.equal(csv[0], 'row,direction,u,r_value,studies_combined,log_r_value');
  assert.ok(csv[1].startsWith('claim,greater,7,' + a.r + ','));
  assert.ok(csv.some((l) => l.startsWith('lower_bound_increased,greater,' + a.umax.greater.u + ',')));
  assert.equal(csv.filter((l) => l.startsWith('curve,greater,')).length, rw.length);
  assert.ok(csv.some((l) => l.startsWith('emulated_metarep_r_value,greater,7,' + a.rR)));
  const code = R.rCode(rw, o); assert.match(code, /metarep\(m, u = 7, t = 0\.05, alternative = 'greater', report\.u\.max = TRUE, confidence = 0\.95\)/); assert.match(code, /TE <- c\(0\.25, 0\.18,/);
  assert.match(R.rCode(rw, { u: 2, common: true }), /common\.effect = TRUE/);
});

test('fewer than u studies at or below t: r is 1 and the studies listed are the n - u + 1 least favourable, not all n', () => {
  // 10 studies, only 2 with a one-sided p at or below 0.05 in the "greater" direction
  const rows = [3, 2.5, 1, 0.5, 0.2, 0, -0.3, -1, -2, -3].map((z) => ({ te: z, se: 1 }));
  const res = R.rValue(rows, 3, 'greater', 0.05);
  assert.equal(res.r, 1); assert.equal(res.belowThreshold, 2);
  assert.equal(res.used.length, rows.length - 3 + 1);
  assert.deepEqual(res.used, [2, 3, 4, 5, 6, 7, 8, 9].sort((a, b) => a - b));
});

test('four studies with the same z, u = 3, greater: metarep stops with "No studies to combine" (it does not print 1.0000); the page keeps its own r-value', () => {
  const rw = [1, 2, 3, 4].map(() => ({ te: 2, se: 1 }));
  const a = R.analyse(rw, { u: 3, t: 0.05, alternative: 'greater' });
  const text = a.notes.join(' ');
  assert.match(text, /No studies to combine in meta-analysis/);
  assert.doesNotMatch(text, /prints an r-value of 1/);
  assert.equal(a.rR, null);
  assert.ok(a.r > 0 && a.r < 0.01, String(a.r));      // follows the definition (0.0023 on this page)
  assert.ok(R.rCode ? !/prints 1/.test(String(R.rCode(rw, { u: 3 }))) : true);
});

test('an r-value below the smallest double is shown through its logarithm, not as 0', () => {
  // nine studies with z of about 40 in one direction: the r-value is far below 1e-308 but its logarithm is known
  const rw = Array.from({ length: 9 }, (_, i) => ({ te: 4 + 0.05 * i, se: 0.1, label: 'S' + (i + 1) }));
  const res = R.analyse(rw, { u: 1, alternative: 'greater', t: 1 });
  assert.equal(res.r, 0);
  assert.ok(Number.isFinite(res.logR) && res.logR < -709, 'logR ' + res.logR);
  const txt = R._fmtP(res.r, res.logR);
  assert.match(txt, /^\d\.\d+e-\d{3,}$/, txt);
  const e = Math.floor(res.logR / Math.LN10);
  assert.equal(Number(txt.split('e')[1]), e);
  assert.equal(R._fmtP(0.5, -0.69), '0.5000');
  assert.equal(R._fmtP(0, undefined), '0');
});

test('the README counts the tests in this file and its spec', () => {
  const me = readFileSync(join(root, 'hub', 'shared', 'tests', 'unit', 'b1-influence-replicability-r.test.mjs'), 'utf8');
  const n = (me.match(/^test\(/gm) || []).length;
  const md = readFileSync(join(root, 'influence', 'validate', 'README-replicability.md'), 'utf8');
  assert.match(md, new RegExp('b1-influence-replicability-r\\.test\\.mjs` \\(' + n + '\\)'), 'README says another number than ' + n);
});
