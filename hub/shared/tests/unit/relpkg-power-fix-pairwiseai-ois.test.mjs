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
  vm.createContext(ctx); vm.runInContext(fn(src, 'calcOIS') + ';' + fn(src, 'oisDetailText') + ';' + fn(src, 'oisPanelHTML'), ctx); return ctx;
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
  assert.equal(r.totalN, 520); assert.equal(r.oisRequired, Math.ceil(4 * Z2 * 100 / 6.25)); assert.equal(r.oisRequired, 503); assert.equal(r.metOIS, true);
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
    let ctx = load(file, 'MD'); let r = vm.runInContext('calcOIS(' + S + ', TruthCertConfig)', ctx);
    assert.equal(r.delta, 0.1054); assert.equal(r.oisRequired, Math.ceil(4 * Z2 * 1 / 0.1054 ** 2));       // sigma2 = 0.04 * 25 = 1: 2827
    assert.match(r.note, /target difference 0\.1054 on the mean difference \(outcome units\) scale/); assert.match(r.note, /not an MCID for this measure/);
    assert.match(ctx.oisDetailText(r), /^7% of required \(200 of 2827 participants; target difference 0\.1054/);
    assert.match(ctx.oisPanelHTML(r), /200 \/ 2,827 participants<\/p><p>target difference 0\.1054/);
    ctx = load(file, 'RR'); r = vm.runInContext('calcOIS(' + S + ', TruthCertConfig)', ctx);
    assert.match(r.note, /on the log risk ratio scale \(built-in default: a ratio of 0\.90\)/); assert.doesNotMatch(r.note, /not an MCID/);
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
