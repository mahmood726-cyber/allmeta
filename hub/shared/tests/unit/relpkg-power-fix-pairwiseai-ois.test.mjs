// Neighbour of the related-package register's metapower rows (a required size computed from a variance of the wrong
// kind). Pairwise Pro (Pairwiseai), TruthCert gate "optimal information size", calcOIS():
//   OIS = ceil(4 (z_a + z_b)^2 * mean(vi) / delta^2 * 1 / (1 - I2))
// The textbook size is 4 (z_a + z_b)^2 sigma^2 / delta^2 participants, sigma^2 the variance of the OUTCOME per
// participant. mean(vi) is the variance of a study's ESTIMATE (about 4 sigma^2 / n), so the page's OIS is about
// n / 4 times too small per study and falls as the studies get larger; the gate "OIS met" then nearly always passes.
// The first two tests were red on main for app.js; the fix is in the same PR.
// A consistent size: vi * N_i = 4 sigma^2 for a two-arm study with equal arms, so
//   OIS = (z_a + z_b)^2 * mean(vi * N_i) / delta^2 * 1 / (1 - I2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
// Every shipped copy of the function. The bundle HTML and Truthcert1/app.min.js already had the corrected size on main
// (with an MCID input); app.js, app.min.js and the dist / min / optimized HTML builds had the old one.
const FILES = ['Pairwiseai/app.js', 'Pairwiseai/app.min.js', 'Pairwiseai/TruthCert-PairwisePro-v1.0-dist.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-min.html',
  'Pairwiseai/TruthCert-PairwisePro-v1.0-optimized.html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html', 'Truthcert1/app.min.js'];
const STALE = FILES.slice(0, 5);          // the copies this PR changes: they keep the built-in default target and say so
function fn(src, name) { const at = src.indexOf('function ' + name + '('); if (at < 0) return ''; let i = src.indexOf('{', at), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; } return src.slice(at, i + 1); }
function load(file, measure) {
  const src = readFileSync(join(root, file), 'utf8');
  const ctx = { Math, Number, logDecision: () => {}, TruthCertConfig: { delta: 0.1054 }, AppState: { settings: { effectMeasure: measure || 'SMD' } },
    estimateTau2_DL: () => ({ tau2: 0 }), calculatePooledEstimate: () => ({ theta: 0 }),      // the real one returns no I2
    qnorm: (p) => ({ 0.975: 1.959963984540054, 0.8: 0.8416212335729143 })[p] };
  vm.createContext(ctx); vm.runInContext(fn(src, 'calcOIS') + ';' + fn(src, 'oisArmsText') + ';' + fn(src, 'oisDetailText') + ';' + fn(src, 'oisPanelHTML'), ctx); return ctx;
}
const Z2 = (1.959963984540054 + 0.8416212335729143) ** 2;
for (const file of FILES) {
const ctx = load(file);
const ois = (k, nArm, sd) => { ctx.S = Array.from({ length: k }, () => ({ yi: 0.2 * sd, sei: Math.sqrt(2 * sd * sd / nArm), n_t: nArm, n_c: nArm })); return vm.runInContext('calcOIS(S, { delta: ' + 0.2 * sd + ' })', ctx); };
const WANT = Math.ceil(4 * (1.959963984540054 + 0.8416212335729143) ** 2 / 0.04);      // 785 participants for delta = 0.2 SD

test(file + ': difference of 0.2 SD, 80% power: about 785 participants are needed, whatever the size of the studies', () => {
  assert.equal(WANT, 785);
  for (const nArm of [50, 500, 5000]) { const r = ois(4, nArm, 1); assert.ok(Math.abs(r.oisRequired - WANT) <= 1, `studies of ${2 * nArm}: OIS ${r.oisRequired}`); }
});
test(file + ': four studies of 100 (400 participants) do not meet a size of 785', () => {
  const r = ois(4, 50, 1); assert.equal(r.totalN, 400); assert.equal(r.metOIS, false, `OIS ${r.oisRequired}, ${r.percentOIS}% reached`);
});
test(file + ': the size does not change with the unit of the outcome (already true on main)', () => {
  assert.equal(ois(4, 50, 15).oisRequired, ois(4, 50, 1).oisRequired); assert.equal(ois(4, 50, 0.001).oisRequired, ois(4, 50, 1).oisRequired);
});

test(file + ': unequal arms and unequal studies: sigma2 = sum(vi n_t n_c) / N, hand value', () => {
  // mean difference, outcome SD 10: study 1 arms 30/90, study 2 arms 200/200; vi = 100 (1/n_t + 1/n_c) exactly, so sigma2 = 100
  ctx.S = [{ yi: 3, sei: Math.sqrt(100 / 30 + 100 / 90), n_t: 30, n_c: 90 }, { yi: 3, sei: Math.sqrt(100 / 200 + 100 / 200), n_t: 200, n_c: 200 }];
  const r = vm.runInContext('calcOIS(S, { delta: 2.5 })', ctx);
  assert.equal(r.totalN, 520); assert.equal(r.oisRequired, Math.ceil(4 * Z2 * 100 / 6.25)); assert.equal(r.oisRequired, 503);
  // 30 against 90 counts as 90 in equal arms, so 490 of 503 (information 1.225 where 1.256 is needed). Third review: the
  // plain 520 was compared with 503.
  assert.equal(r.metOIS, false);
});
test(file + ': heterogeneity inflates the size by 1 / (1 - I2), I2 from Cochran Q', () => {
  // three equal studies (arms 100/100, vi = 0.02) with effects 0, 0.3, 0.6: Q = 0.18 / 0.02 = 9, I2 = (9 - 2) / 9, inflation 4.5; sigma2 = 1
  ctx.S = [0, 0.3, 0.6].map((y) => ({ yi: y, sei: Math.sqrt(0.02), n_t: 100, n_c: 100 }));
  const r = vm.runInContext('calcOIS(S, { delta: 0.2 })', ctx);
  assert.ok(Math.abs(r.oisRequired - 4 * Z2 * 4.5 / 0.04) <= 1, 'OIS ' + r.oisRequired);                  // 3533
  assert.equal(r.metOIS, false);
});
test(file + ': a study without both arm sizes: not computed, and never "met"', () => {
  ctx.S = [{ yi: 0.2, sei: 0.2, n_t: 50, n_c: 50 }, { yi: 0.2, sei: 0.2 }];
  const r = vm.runInContext('calcOIS(S, { delta: 0.2 })', ctx);
  assert.equal(r.notComputed, true); assert.ok(!r.metOIS); assert.match(r.reason, /both arm sizes/);
});
}
for (const file of STALE) {
  test(file + ': the built-in default target is kept, and the result names the target and the scale', () => {
    const S = '[{ yi: 0.2, sei: 0.2, n_t: 50, n_c: 50 }, { yi: 0.2, sei: 0.2, n_t: 50, n_c: 50 }]';
    // a ratio measure keeps the built-in default (a ratio of 0.90) and says so; sigma2 = 0.04 * 25 = 1: 2827
    let ctx = load(file, 'RR'); let r = vm.runInContext('calcOIS(' + S + ', TruthCertConfig)', ctx);
    assert.equal(r.delta, 0.1054); assert.equal(r.oisRequired, Math.ceil(4 * Z2 * 1 / 0.1054 ** 2)); assert.equal(r.oisRequired, 2827);
    assert.match(r.note, /target difference 0\.1054 on the log risk ratio scale \(built-in default: a ratio of 0\.90\)/); assert.doesNotMatch(r.note, /not an MCID/);
    assert.match(r.note, /observed risks in both arms/);        // reviewer B: why the size can exceed the usual control-risk calculation
    assert.match(ctx.oisDetailText(r), /^7% of required \(200 of 2827 participants; target difference 0\.1054/);
    assert.match(ctx.oisPanelHTML(r), /200 \/ 2,827 participants<\/p><p>target difference 0\.1054/);
    // a target passed in is used for any measure (these builds have no MCID input; the tests above pass one)
    ctx = load(file, 'MD'); r = vm.runInContext('calcOIS(' + S + ', { delta: 0.5 })', ctx);
    assert.equal(r.oisRequired, Math.ceil(4 * Z2 * 1 / 0.25)); assert.match(r.note, /target difference 0\.5 on the mean difference \(outcome units\) scale$/);
    ctx = load(file, 'RR');
    const nc = vm.runInContext('calcOIS([{ yi: 0.2, sei: 0.2 }], TruthCertConfig)', ctx);
    assert.match(ctx.oisDetailText(nc), /^OIS not computed: needs both arm sizes of every study/); assert.match(ctx.oisPanelHTML(nc), /Not computed/);
    assert.equal(ctx.oisDetailText({}), 'N/A'); assert.equal(ctx.oisPanelHTML(undefined), '<p>N/A</p>');
  });
  test(file + ': every script in the file still parses', () => {
    const src = readFileSync(join(root, file), 'utf8');
    const parts = file.endsWith('.html') ? [...src.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="(?!text\/javascript|module)[^"]*")[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]) : [src];
    assert.ok(parts.length > 0); for (const p of parts) new vm.Script(p);
  });
}

// R reference already in the repo for the bundle (Pairwiseai/tests/ois_reference.R, R 4.6.0 + metafor 5.2-1, output
// ois_r460.json): the same formula on two of the page's demo data sets with four targets. Every copy must give R's size.
{
  const inp = JSON.parse(readFileSync(join(root, 'Pairwiseai/tests/ois_input.json'), 'utf8')), ref = JSON.parse(readFileSync(join(root, 'Pairwiseai/tests/ois_r460.json'), 'utf8'));
  const es = (s, measure) => measure === 'OR'
    ? (() => { const a = s.events_t, b = s.n_t - a, c = s.events_c, d = s.n_c - c; return { yi: Math.log(a * d / (b * c)), vi: 1 / a + 1 / b + 1 / c + 1 / d }; })()
    : { yi: s.mean_t - s.mean_c, vi: s.sd_t ** 2 / s.n_t + s.sd_c ** 2 / s.n_c };
  for (const file of FILES) test(file + ': optimal information size = R (ois_r460.json), 4 cases', () => {
    const ctx = load(file);
    for (const c of ref.cases) {
      ctx.S = inp[c.set].studies.map((s) => { const e = es(s, c.measure); return { yi: e.yi, sei: Math.sqrt(e.vi), n_t: s.n_t, n_c: s.n_c }; });
      ctx.S.forEach((s, i) => assert.ok(Math.abs(s.yi - c.yi[i]) < 1e-12));
      const r = vm.runInContext('calcOIS(S, { delta: ' + c.delta + ' })', ctx);
      assert.equal(r.totalN, c.totalN); assert.ok(Math.abs(r.sigma2 - c.sigma2) < 1e-9 * c.sigma2, `${c.set} sigma2 ${r.sigma2} vs R ${c.sigma2}`);
      assert.equal(r.oisRequired, c.ois, `${c.set} ${c.mcid}: OIS ${r.oisRequired} vs R ${c.ois}`);
    }
  });
}


// ---- second review (reviewer B), decision applied. The five older builds have no MCID input and used the built-in
// target 0.1054 = -log(0.9) for every measure, then lowered the GRADE certainty and added a severity point with it
// ("OIS not met"), although the page itself says the target "is not an MCID for this measure". The bundle does not:
// without an MCID its OIS is "not computed" and nothing is downgraded. Decision: for a measure where the default is
// not an MCID (MD, SMD, RD, proportions, generic: anything that is not a ratio) and no target has been given, the
// OIS is "not computed", with a visible line saying an MCID is needed, and NO downgrade (ledger weight 0, no severity
// point, GRADE imprecision "Not assessed"). Ratio measures keep the default with its note.
// Also (reviewer's nit): an OIS that could not be computed for want of arm sizes (hazard ratios) was reported in GRADE
// as "OIS not met" with a downgrade; that sentence was false.
function fnP(src, name) {          // like fn(), but skips the parameter list first (assessGRADE has "n = {}" in it)
  const at = src.indexOf('function ' + name + '('); if (at < 0) return '';
  let p = src.indexOf('(', at), d = 0; for (;; p++) { if (src[p] === '(') d++; else if (src[p] === ')' && --d === 0) break; }
  let i = src.indexOf('{', p); d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; }
  return src.slice(at, i + 1);
}
function loadAll(file, measure, cfg) {
  const src = readFileSync(join(root, file), 'utf8');
  const ctx = { Math, Number, Object, isFinite, logDecision: () => {}, TruthCertConfig: { delta: 0.1054, minK: 5, thresholds: {}, severity: {}, ...cfg }, AppState: { settings: { effectMeasure: measure } },
    estimateTau2_DL: () => ({ tau2: 0 }), calculatePooledEstimate: () => ({ theta: 0 }), qnorm: (p) => ({ 0.975: 1.959963984540054, 0.8: 0.8416212335729143 })[p] };
  vm.createContext(ctx);
  for (const n of ['sanitizeHTML', 'pwFragilityValue', 'calcOIS', 'oisArmsText', 'oisDetailText', 'oisPanelHTML', 'buildThreatLedger', 'determineSeverity', 'assessGRADE']) { const code = fnP(src, n); if (code) vm.runInContext(code, ctx); }
  return ctx;
}
// two studies of 100 (arms 50 / 50), vi = 0.04: sigma2 = 1, 200 participants
const TWO = '[{ yi: 0.3, sei: 0.2, n_t: 50, n_c: 50 }, { yi: 0.3, sei: 0.2, n_t: 50, n_c: 50 }]';
const downstream = (ctx, r, ci) => {
  ctx.R = { k: 10, I2: 0, ois: r, theta: ci[1], ci_lower: ci[0], ci_upper: ci[2], studies: [] };
  return { ledger: vm.runInContext('buildThreatLedger(R, TruthCertConfig)', ctx).find((x) => x.name === 'OIS Status'),
    severity: vm.runInContext('determineSeverity(R, TruthCertConfig)', ctx).triggers.map((x) => x.trigger),
    imprecision: vm.runInContext('assessGRADE(R, TruthCertConfig)', ctx).domains.imprecision };
};
for (const file of STALE) {
  for (const measure of ['SMD', 'MD', 'RD', 'PLO', 'GEN', '']) test(`${file}: ${measure || 'unknown measure'} without a target: OIS not computed, an MCID is asked for, nothing is downgraded`, () => {
    const ctx = loadAll(file, measure), r = vm.runInContext('calcOIS(' + TWO + ', TruthCertConfig)', ctx);
    assert.equal(r.notComputed, true); assert.ok(!r.metOIS); assert.equal(r.oisRequired, undefined);
    assert.match(r.reason, /^OIS not computed: needs an MCID/);
    assert.match(ctx.oisDetailText(r), /^OIS not computed: needs an MCID.*ratio measures only/);
    assert.match(ctx.oisPanelHTML(r), /<strong>Not computed<\/strong>.*needs an MCID/);
    // a narrow interval that excludes the null: nothing else speaks against precision
    const d = downstream(ctx, r, [0.25, 0.3, 0.35]);
    assert.equal(d.ledger.status, 'na'); assert.equal(d.ledger.weight, 0); assert.match(d.ledger.detail, /needs an MCID/);
    assert.ok(!d.severity.includes('OIS not met'), d.severity.join(', '));
    assert.equal(d.imprecision.downgrade, 0); assert.equal(d.imprecision.rating, 'Not assessed');
    assert.match(d.imprecision.reason, /needs an MCID/); assert.doesNotMatch(d.imprecision.reason, /OIS not met/);
  });
  test(`${file}: a ratio measure keeps the default target: an OIS that is not met still downgrades`, () => {
    for (const measure of ['OR', 'RR']) {
      const ctx = loadAll(file, measure), r = vm.runInContext('calcOIS(' + TWO + ', TruthCertConfig)', ctx);
      assert.equal(r.oisRequired, 2827); assert.equal(r.metOIS, false);
      const d = downstream(ctx, r, [0.25, 0.3, 0.35]);
      assert.equal(d.ledger.status, 'amber'); assert.equal(d.ledger.weight, 1);
      assert.ok(d.severity.includes('OIS not met'));
      assert.equal(d.imprecision.downgrade, 1); assert.equal(d.imprecision.reason, 'OIS not met');
    }
  });
  test(`${file}: an OIS that is met: ledger green, no severity point, imprecision from the interval alone`, () => {
    const ctx = loadAll(file, 'RR');
    const r = vm.runInContext('calcOIS([{ yi: 0.3, sei: 0.02, n_t: 5000, n_c: 5000 }, { yi: 0.3, sei: 0.02, n_t: 5000, n_c: 5000 }], TruthCertConfig)', ctx);
    assert.equal(r.oisRequired, 2827); assert.equal(r.metOIS, true);
    const d = downstream(ctx, r, [0.25, 0.3, 0.35]);
    assert.equal(d.ledger.status, 'green'); assert.equal(d.ledger.weight, 0); assert.ok(!d.severity.includes('OIS not met')); assert.equal(d.imprecision.downgrade, 0);
  });
  test(`${file}: hazard ratio without arm sizes: "not computed" is not reported as "OIS not met"`, () => {
    const ctx = loadAll(file, 'HR'), r = vm.runInContext('calcOIS([{ yi: -0.2, sei: 0.05 }, { yi: -0.2, sei: 0.05 }], TruthCertConfig)', ctx);
    assert.equal(r.notComputed, true); assert.match(r.reason, /both arm sizes/);
    let d = downstream(ctx, r, [-0.25, -0.2, -0.15]);       // width 0.1 < 3 x 0.1054, excludes the null: no concern from the interval
    assert.equal(d.ledger.status, 'na'); assert.equal(d.ledger.weight, 0);
    assert.ok(!d.severity.includes('OIS not met'), d.severity.join(', '));
    assert.equal(d.imprecision.downgrade, 0); assert.doesNotMatch(d.imprecision.reason, /OIS not met/); assert.match(d.imprecision.reason, /OIS not computed \(needs both arm sizes of every study\)/);
    d = downstream(ctx, r, [-0.6, -0.2, 0.2]);              // crosses -0.1054 and +0.1054: serious, from the interval
    assert.equal(d.imprecision.downgrade, 1); assert.match(d.imprecision.reason, /^CI crosses both benefit and harm thresholds; OIS not computed/);
  });
  test(`${file}: the gate "OIS Met" and the ledger mark show "not assessed" (–), not a failure (✗), when the OIS is not computed`, () => {
    const src = readFileSync(join(root, file), 'utf8');
    assert.ok(/pass:\s*(e|tc)\.results\.ois\.notComputed\s*\?\s*null\s*:\s*(e|tc)\.results\.ois\.metOIS/.test(src), 'gate value is null when not computed');
    assert.ok(/gate-status \$\{\s*null\s*===\s*[eg]\.pass\s*\?\s*["']na["']/.test(src), 'gate mark for a null gate');
    assert.ok(/["']na["']\s*===\s*[et]\.status\s*\?\s*["']–["']/.test(src), 'ledger mark for status na');
  });
}
// The two copies that have an MCID input already behave this way; pinned so that all seven agree.
for (const file of FILES.slice(5)) test(`${file}: without an MCID the OIS is not computed and nothing is downgraded (already so on main)`, () => {
  const ctx = loadAll(file, 'SMD', { delta: null }), r = vm.runInContext('calcOIS(' + TWO + ', TruthCertConfig)', ctx);
  assert.equal(r.notComputed, true); assert.match(r.reason, /needs an MCID/);
  const d = downstream(ctx, r, [0.25, 0.3, 0.35]);
  assert.equal(d.ledger.status, 'na'); assert.equal(d.ledger.weight, 0); assert.ok(!d.severity.includes('OIS not met'));
  assert.equal(d.imprecision.downgrade, 0); assert.equal(d.imprecision.rating, 'Not assessed');
});

// Third review, 26 Dec 2026: the size is for equal arms, so participants in unequal arms cannot be counted one for one.
for (const file of STALE) test(file + ': four risk-ratio studies of 675 against 75: 37% of the size, not "103%, met"', () => {
  const ctx = loadAll(file, 'RR'), vi = 1 / 270 - 1 / 675 + 1 / 38 - 1 / 75, yi = Math.log((270 / 675) / (38 / 75));
  ctx.S = Array.from({ length: 4 }, () => ({ yi, sei: Math.sqrt(vi), n_t: 675, n_c: 75 }));
  const r = vm.runInContext('calcOIS(S, TruthCertConfig)', ctx);
  assert.equal(r.totalN, 3000); assert.equal(r.oisRequired, 2901); assert.ok(Math.abs(r.effectiveN - 1080) < 1e-9);
  assert.equal(r.metOIS, false); assert.equal(r.percentOIS, '37');
  // the same verdict from the information itself: sum(1 / vi) against (z_a + z_b)^2 / delta^2; 8,057 participants at 9 : 1
  assert.ok(Math.abs((4 / vi) / (Z2 / 0.1054 ** 2) - r.effectiveN / r.oisRequired) < 1e-3); assert.equal(Math.round(3000 * r.oisRequired / r.effectiveN / 10), 806);
  const d = downstream(ctx, r, [-0.3, yi, -0.12]); assert.equal(d.ledger.status, 'amber'); assert.equal(d.imprecision.downgrade, 1);
  assert.match(ctx.oisDetailText(r), /^37% of required \(1080 of 2901 participants, counted as in equal arms: the 3,000 in these unequal arms give the information of 1,080 in equal ones; target/);
  assert.match(ctx.oisPanelHTML(r), /1,080 \/ 2,901 participants, counted as in equal arms/);
});

test('power card: a detectable effect in a small unit is not printed as 0.000', () => {
  for (const file of ['Pairwiseai/app.js', 'Pairwiseai/app.min.js', 'Truthcert1/app.min.js', ...['bundle', 'dist', 'min'].map((v) => `Pairwiseai/TruthCert-PairwisePro-v1.0-${v}.html`)]) {
    const cell = /\$\{(\([^`]{0,80}\)\(findDetectableEffect\([^}]*?\)\))\}/.exec(readFileSync(join(root, file), 'utf8')); assert.ok(cell, file);
    const show = (x) => vm.runInNewContext(cell[1], { e: { k: 5 }, findDetectableEffect: () => x, String });
    assert.equal(show(0.000123456), '0.000123', file); assert.equal(show(0.4321), '0.432', file); assert.equal(show(0.04567), '0.0457', file);
  }
});
