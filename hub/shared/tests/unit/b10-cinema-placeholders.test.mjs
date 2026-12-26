// cinema: the page used to start every domain at "No concerns", so a comparison nobody had assessed was rated High,
// and the B10 use case (Senn 2013, rosiglitazone against placebo) carried four "no concerns" that were placeholders.
// Now: (1) a domain starts unresolved; (2) the page reads the network (the nma page's rows, plus the reviewer's risk
// of bias and indirectness rating of each study) and works out within-study bias, indirectness, imprecision,
// heterogeneity and incoherence by the rules of the CINeMA papers (Nikolakopoulou 2020; Papakonstantinou 2020);
// (3) what the data cannot show (reporting bias always; the others when their input is missing) is said to be not
// assessed, and a judgement entered by hand counts only with a written reason.
// Numbers against netmeta: b10-cinema-data-r.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const SHARED = ['shared/nma-multiarm-v1.js', 'nma/displays-panel.js', 'nma/example-datasets.js', 'cinema/cinema-data.js'];
// nma/displays-panel.js mounts its own panel when it finds a document; the stub needs a MutationObserver for that.
const page = () => loadPage('cinema/index.html', { shared: SHARED, pick: s => /DEFAULT_ROWS/.test(s), globals: { MutationObserver: class { observe() {} disconnect() {} } } });
const run = (p, code) => vm.runInContext(code, p.ctx);
const J = (p, code) => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', p.ctx));
const C = (p) => p.ctx.AlmCinemaData;
const L = Math.log;

// ---- the rules, on the papers' own examples ----
test('imprecision: the statins examples of Nikolakopoulou 2020 (range of equivalence 0.95 to 1.05)', () => {
  const c = C(page()), d = L(1.05);
  assert.equal(c.imprecision(L(1.41), L(1.09), L(1.82), d).level, 'none', 'rosuvastatin v pravastatin: one side of no effect');
  assert.equal(c.imprecision(L(1.09), L(0.84), L(1.42), d).level, 'major', 'simvastatin v pravastatin: covers all three areas');
  assert.equal(c.imprecision(L(0.9), L(0.8), L(1.02), d).level, 'some', 'crosses no effect, stays inside (1, 1.05) on the other side');
  assert.equal(c.imprecision(L(1.0), L(0.97), L(1.03), d).level, 'none', 'entirely within the range of equivalence');
  assert.equal(c.imprecision(-0.2, -0.5, 0.1, 0.3).level, c.imprecision(0.2, -0.1, 0.5, 0.3).level, 'mirror image gives the same judgement');
  assert.equal(c.imprecision(L(1.33), L(1.12), L(1.57), L(1.2)).level, 'none', 'Papakonstantinou 4.4.1: diuretics v placebo');
});

test('imprecision and heterogeneity are not assessed without a clinically important difference', () => {
  const c = C(page());
  for (const d of [NaN, 0, -1, undefined]) {
    assert.equal(c.imprecision(0.2, -0.1, 0.5, d).assessed, false);
    assert.equal(c.heterogeneity(0.2, 0.1, 0.3, -0.2, 0.6, d).assessed, false);
  }
  assert.equal(c.heterogeneity(0.2, 0.1, 0.3, null, null, 0.1).assessed, false, 'no prediction interval');
});

test('heterogeneity: Table 4 of Papakonstantinou 2020 and its worked example', () => {
  const c = C(page()), d = L(1.2);
  assert.equal(c.heterogeneity(L(1.24), L(1.05), L(1.46), L(0.90), L(1.70), d).level, 'some', 'beta blockers v placebo: CI above (0.83, 1), PI crosses 1');
  const h = (ci, pi) => c.heterogeneity(1, ci[0], ci[1], pi[0], pi[1], 0.5).level;
  assert.equal(h([0.2, 1.8], [0.1, 1.9]), 'none');      // 0, 0
  assert.equal(h([0.2, 1.8], [-0.3, 2.3]), 'some');     // 0, 1
  assert.equal(h([0.2, 1.8], [-0.8, 2.8]), 'major');    // 0, 2
  assert.equal(h([-0.2, 2.2], [-0.4, 2.4]), 'none');    // 1, 1
  assert.equal(h([-0.2, 2.2], [-0.9, 2.9]), 'some');    // 1, 2
  assert.equal(h([-0.7, 2.7], [-0.9, 2.9]), 'none');    // 2, 2
});

test('incoherence: Fig 3 scenarios and Table 5; global test when a comparison has one kind of evidence', () => {
  const c = C(page()), d = L(1.25), g = { Q: 10, df: 4, p: 0.04 };
  const side = (dl, du, il, iu, p) => ({ hasDirect: true, hasIndirect: true, side: { direct: (dl + du) / 2, directLower: dl, directUpper: du, indirect: (il + iu) / 2, indirectLower: il, indirectUpper: iu, p } });
  assert.equal(c.incoherence(side(L(0.42), L(0.54), L(0.52), L(0.70), 0.07), g, d).level, 'none', 'scenario 1: both intervals below the range');
  assert.equal(c.incoherence(side(L(0.42), L(0.54), L(0.60), L(1.10), 0.07), g, d).level, 'some', 'scenario 2: indirect reaches into the range');
  assert.equal(c.incoherence(side(L(0.42), L(0.54), L(0.70), L(1.40), 0.07), g, d).level, 'major', 'scenario 3: indirect reaches within and above');
  assert.equal(c.incoherence(side(L(0.68), L(1.03), L(0.49), L(0.75), 0.05), g, L(1.2)).level, 'some', 'Papakonstantinou 4.6.1: ACE inhibitors v beta blockers');
  assert.equal(c.incoherence(side(L(0.42), L(0.54), L(0.70), L(1.40), 0.11), g, d).level, 'none', 'p above 0.10: no concerns whatever the intervals');
  assert.equal(c.incoherence(side(L(0.42), L(0.54), L(0.70), L(1.40), 0.07), g, NaN).assessed, false, 'p not above 0.10 and no clinically important difference');
  const one = { hasDirect: true, hasIndirect: false, side: null };
  assert.equal(c.incoherence(one, { Q: 10, df: 4, p: 0.04 }, d).level, 'major');
  assert.equal(c.incoherence(one, { Q: 8, df: 4, p: 0.08 }, d).level, 'some');
  assert.equal(c.incoherence(one, { Q: 3, df: 4, p: 0.5 }, d).level, 'none');
  assert.equal(c.incoherence(one, { Q: 0, df: 0, p: null }, d).level, 'major', 'no closed loop');
});

test('within-study bias and indirectness: the three rules on the papers\' worked numbers', () => {
  const c = C(page()), s = { low: 0.40, moderate: 0.25, high: 0.35, unrated: 0 };   // Papakonstantinou 4.1.1: score 1.95
  assert.equal(c.contributionLevel(s, 'majority', 'risk of bias').level, 'none');
  assert.equal(c.contributionLevel(s, 'average', 'risk of bias').level, 'some');
  assert.equal(c.contributionLevel(s, 'highest', 'risk of bias').level, 'major');
  assert.ok(Math.abs(c.contributionLevel(s, 'average', 'risk of bias').score - 1.95) < 1e-12);
  assert.equal(c.contributionLevel({ low: 0.44, moderate: 0.32, high: 0.24, unrated: 0 }, 'average', 'risk of bias').level, 'some', 'Nikolakopoulou: exercise ECG v SPECT-MPI');
  const w = { low: 0.53, moderate: 0.43, high: 0.04, unrated: 0 };                   // Papakonstantinou 4.1.2: ACE v beta blockers
  assert.deepEqual(['majority', 'average', 'highest'].map(r => c.contributionLevel(w, r, 'risk of bias').level), ['none', 'some', 'major']);
  const gap = c.contributionLevel({ low: 0.6, moderate: 0, high: 0, unrated: 0.4 }, 'average', 'risk of bias');
  assert.equal(gap.assessed, false, 'a contributing study without a rating: not assessed, never read as low');
  assert.match(gap.text, /40\.0% of this estimate comes from studies with no risk of bias rating/);
  assert.throws(() => c.contributionLevel(s, 'lowest', 'risk of bias'), /Unknown rule/);
});

test('reading rows: the nma page layout plus two optional rating columns; a study has one rating; nothing is guessed', () => {
  const c = C(page());
  const ok = c.parseRows('study,A,B,est,se,rob,ind\nS1, plac, drug, -0.5, 0.1, 1, low\nS2\tplac\tdrug\t-0.4\t0.2\thigh\t2\nS3, plac, other, 0.1, 0.2');
  assert.equal(ok.errors.length, 0, ok.errors.join(' '));
  assert.deepEqual(JSON.parse(JSON.stringify(ok.rows.map(r => [r.study, r.t1, r.t2, r.est, r.se, r.rob, r.indirect]))), [['S1', 'plac', 'drug', -0.5, 0.1, 1, 1], ['S2', 'plac', 'drug', -0.4, 0.2, 3, 2], ['S3', 'plac', 'other', 0.1, 0.2, null, null]]);
  assert.equal(ok.hasRob, true);
  assert.match(c.parseRows('S1, a, b, 0.1, 0.2, unclear').errors[0], /risk of bias "unclear" is not 1\/low, 2\/moderate or 3\/high/);
  assert.match(c.parseRows('S1, a, b, 0.1, 0.2, 1\nS1, a, c, 0.1, 0.2, 3\nS1, b, c, 0, 0.2, 1').errors[0], /two different risk of bias ratings/);
  assert.match(c.parseRows('S1, a, b, 0.1, 0').errors[0], /standard error must be a number above 0/);
  assert.match(c.parseRows('S1, a, b, , 0.2').errors[0], /estimate is not a number/);
  assert.match(c.parseRows('').errors[0], /No rows/);
});

// ---- the page ----
const SENN = () => vm.runInContext('NMA_EXAMPLES.Senn2013.data', page().ctx);
const twoArm = (text) => text.split('\n').filter(l => !/^Willms1999/.test(l)).join('\n');

test('a new comparison starts unresolved in all six domains and is not rated', () => {
  const p = page();
  const r = J(p, 'newRow("X vs Y")');
  for (const d of ['within', 'reporting', 'indirect', 'imprecision', 'hetero', 'incoherence']) assert.equal(r[d], 'unclear', d);
  assert.equal(run(p, 'suggestedRating(newRow("X vs Y")).label'), 'Not fully assessed');
  assert.doesNotMatch(p.html, /ROWS\.push\(\{ comparison: `Comparison \$\{ROWS\.length \+ 1\}`, within: "none"/, 'the old default-to-no-concerns row is gone');
});

test('a judgement entered by hand counts only with a reason: four unexplained "no concerns" give no rating', () => {
  const p = page();
  run(p, 'ROWS = [{ comparison: "rosi vs plac", within: "none", reporting: "undetected", indirect: "none", imprecision: "none", hetero: "some", incoherence: "some", rationale: { hetero: "tau2 0.11, prediction interval wide", incoherence: "design-by-treatment p < 0.001" } }]');
  assert.deepEqual(J(p, 'missingRationale(ROWS[0])'), ['within', 'reporting', 'indirect', 'imprecision']);
  const s = J(p, 'suggestedRating(ROWS[0])');
  assert.equal(s.label, 'Not fully assessed'); assert.equal(s.complete, false);
  assert.deepEqual(s.unjustified, ['Within-study bias', 'Reporting bias', 'Indirectness', 'Imprecision']);
  assert.equal(run(p, 'finalRating(ROWS[0]).label'), 'Not fully assessed');
  run(p, 'ROWS[0].rationale.within = "RoB 2 low in all 6 trials"; ROWS[0].rationale.reporting = "registry search found no unpublished trials"; ROWS[0].rationale.indirect = "all trials in type 2 diabetes, HbA1c at 6 months"; ROWS[0].rationale.imprecision = "CI excludes 0.5"');
  assert.equal(run(p, 'suggestedRating(ROWS[0]).label'), 'Low');
});

test('Senn 2013 two-arm network (the B10 use case): what the data settle and what they do not', () => {
  const p = page();
  p.ctx.__text = twoArm(SENN());
  const res = run(p, 'assessFromData(__text, { model: "random", delta: 0.5, robRule: "average", indirectRule: "average" })');
  assert.equal(res.ok, true);
  assert.equal(run(p, 'ROWS.length'), 45);
  const row = J(p, 'ROWS.find(r => r.comparison === "plac vs rosi")');
  // from data: imprecision, heterogeneity, incoherence. Not from data: reporting bias (never), and within-study bias
  // and indirectness, because the data set carries no study ratings.
  assert.equal(row.imprecision, 'none'); assert.equal(row.hetero, 'none'); assert.equal(row.incoherence, 'none');
  assert.equal(row.within, 'unclear'); assert.equal(row.indirect, 'unclear'); assert.equal(row.reporting, 'unclear');
  assert.deepEqual(J(p, 'DOMAINS.map(d => domainSource(ROWS.find(r => r.comparison === "plac vs rosi"), d))'), ['unresolved', 'unresolved', 'unresolved', 'data', 'data', 'data']);
  assert.match(row.auto.within.text, /100\.0% of this estimate comes from studies with no risk of bias rating/);
  assert.match(row.auto.reporting.text, /no rule for reporting bias/);
  assert.match(row.auto.imprecision.text, /95% CI 0\.974 to 1\.488; clinically important difference 0\.500/);
  assert.equal(run(p, 'suggestedRating(ROWS.find(r => r.comparison === "plac vs rosi")).label'), 'Not fully assessed');
  assert.deepEqual(J(p, 'suggestedRating(ROWS.find(r => r.comparison === "plac vs rosi")).unresolved'), ['Within-study bias', 'Reporting bias', 'Indirectness']);
  // a data-derived judgement needs no typed reason; the three reviewer judgements do
  run(p, 'var R0 = ROWS.find(r => r.comparison === "plac vs rosi"); R0.within = "none"; R0.reporting = "undetected"; R0.indirect = "none"');
  assert.deepEqual(J(p, 'missingRationale(R0)'), ['within', 'reporting', 'indirect']);
  run(p, 'R0.rationale = { within: "a", reporting: "b", indirect: "c" }');
  assert.equal(run(p, 'suggestedRating(R0).label'), 'High');
});

test('without a clinically important difference imprecision and heterogeneity stay unresolved', () => {
  const p = page();
  p.ctx.__text = twoArm(SENN());
  run(p, 'assessFromData(__text, { model: "random", delta: null })');
  const row = J(p, 'ROWS.find(r => r.comparison === "plac vs rosi")');
  assert.equal(row.imprecision, 'unclear'); assert.equal(row.hetero, 'unclear');
  assert.match(row.auto.imprecision.text, /Set the clinically important difference/);
});

test('study ratings in the rows turn within-study bias and indirectness into data-derived judgements', () => {
  const p = page();
  // every study low risk of bias except the rosiglitazone trials (high); indirectness low everywhere
  p.ctx.__text = twoArm(SENN()).split('\n').map(l => l + (/rosi/.test(l) ? ', 3, 1' : ', 1, 1')).join('\n');
  const res = run(p, 'assessFromData(__text, { model: "random", delta: 0.5, robRule: "highest", indirectRule: "average" })');
  assert.equal(res.ok, true);
  const row = J(p, 'ROWS.find(r => r.comparison === "plac vs rosi")');
  assert.equal(row.within, 'major'); assert.equal(row.indirect, 'none');
  assert.equal(run(p, 'domainSource(ROWS.find(r => r.comparison === "plac vs rosi"), "within")'), 'data');
  const sh = row.auto.within.shares;
  assert.ok(Math.abs(sh.low + sh.moderate + sh.high - 1) < 1e-9 && sh.high > 0.5 && sh.unrated === 0);
  // the reviewer may differ from the rule, but then owes a reason (the web application's grey box)
  run(p, 'var R1 = ROWS.find(r => r.comparison === "plac vs rosi"); R1.within = "some"');
  assert.equal(run(p, 'domainSource(R1, "within")'), 'reviewer');
  assert.ok(J(p, 'missingRationale(R1)').includes('within'));
});

test('bad rows are refused with the reason and leave the table as it was', () => {
  const p = page();
  const before = run(p, 'JSON.stringify(ROWS)');
  const res = J(p, 'assessFromData("S1, a, b, 0.1, 0", { model: "random", delta: 0.5 })');
  assert.equal(res.ok, false); assert.match(res.errors[0], /standard error/);
  assert.equal(run(p, 'JSON.stringify(ROWS)'), before);
  const disc = J(p, 'assessFromData("S1, a, b, 0.1, 0.2\\nS2, c, d, 0.1, 0.2", { model: "random", delta: 0.5 })');
  assert.equal(disc.ok, false);
});

test('exports say where each judgement came from and carry the numbers behind a data-derived one', () => {
  const p = page();
  p.ctx.__text = twoArm(SENN());
  run(p, 'assessFromData(__text, { model: "random", delta: 0.5 }); ROWS = ROWS.filter(r => r.comparison === "plac vs rosi")');
  const j = JSON.parse(run(p, 'exportJson()')), c = j.comparisons[0];
  assert.equal(c.domains.imprecision.source, 'data'); assert.match(c.domains.imprecision.fromData, /95% CI/);
  assert.equal(c.domains.reporting.source, 'unresolved'); assert.match(c.domains.reporting.fromData, /no rule for reporting bias/);
  assert.equal(j.network.model, 'random'); assert.equal(j.network.clinicallyImportantDifference, 0.5); assert.equal(j.network.studies, 25);
  const csv = run(p, 'exportCsv()').split('\r\n');
  assert.match(csv[0], /Imprecision set by,Imprecision from data/);
  assert.match(csv[1], /,data,"?95% CI/);
});

test('the page states the limits: reporting bias has no rule, and the header no longer says every judgement is typed in', () => {
  const p = page();
  assert.match(p.html, /no rule for reporting bias/i);
  assert.match(p.html, /id="net-data"/); assert.match(p.html, /id="net-delta"/); assert.match(p.html, /id="btn-assess"/);
  assert.match(p.html, /cinema-data\.js/);
  assert.doesNotMatch(p.html, /Domain judgements are entered by you here\./);
});

test('the demo rows never feed a real network, even when its treatments are called A, B and C', () => {
  const p = page();
  run(p, 'assessFromData("S1,A,B,0,1\\nS2,B,C,0,1\\nS3,A,C,0,1", { model: "random", delta: 0.5 })');
  const rows = J(p, 'ROWS');
  assert.deepEqual(rows.map(r => r.comparison), ['A vs B', 'A vs C', 'B vs C']);
  for (const r of rows) assert.ok(!Object.values(r.rationale || {}).includes('Demo reason (invented)'), r.comparison);
  assert.deepEqual(J(p, 'ROWS.map(r => finalRating(r).label)'), ['Not fully assessed', 'Not fully assessed', 'Not fully assessed']);
});

test('a typing error in the first row is reported, not taken for a header and dropped', () => {
  const c = C(page());
  const r = c.parseRows('S1, a, b, -0.5O, 0.1\nS2, a, b, -0.3, 0.1\nS3, b, c, 0.2, 0.1');
  assert.match(r.errors[0] || '', /Row 1: the estimate is not a number/);
  assert.match(c.parseRows('S1, a, b, -0.5, 0.1x\nS2, a, b, -0.3, 0.1').errors[0] || '', /Row 1: the standard error/);
  assert.equal(c.parseRows('study,A,B,est,se\nS1, a, b, 0.1, 0.2').errors.length, 0);
});

test('two treatments only: assessed, with no design-by-treatment test, instead of a script error', () => {
  const p = page();
  const res = J(p, 'assessFromData("S1,a,b,-0.5,0.1\\nS2,a,b,-0.4,0.1\\nS3,a,b,-0.6,0.12\\nS4,a,b,-0.5,0.2", { model: "random", delta: 0.2 })');
  assert.equal(res.ok, true, String(res.errors));
  assert.equal(res.network.designByTreatment.df, 0);
  assert.deepEqual(J(p, 'ROWS.map(r => r.comparison)'), ['a vs b']);
});

test('assessing again keeps the final rating, the comments and the comparisons the reviewer entered', () => {
  const p = page();
  const T = '"S1,a,b,0.1,0.2\\nS2,b,c,0.3,0.2\\nS3,a,c,0.5,0.2\\nS4,a,b,0.2,0.2"';
  run(p, `ROWS = [newRow("c vs a"), newRow("x vs y"), newRow("empty")]; ROWS[0].within = "some"; ROWS[0].rationale = { within: "open label" }; ROWS[1].reporting = "suspected"; ROWS[1].rationale = { reporting: "two registered trials unpublished" }`);
  const a = J(p, `assessFromData(${T}, { model: "random", delta: 0.3 })`);
  assert.equal(a.ok, true); assert.deepEqual(a.kept, ['x vs y']);
  assert.deepEqual(J(p, 'ROWS.map(r => r.comparison)'), ['a vs b', 'a vs c', 'b vs c', 'x vs y']);
  assert.equal(run(p, 'ROWS[1].within'), 'some'); assert.equal(run(p, 'ROWS[1].rationale.within'), 'open label');
  run(p, 'ROWS[0].override = "low"; ROWS[0].overrideReason = "related concerns"; ROWS[0].rationale = { imprecision: "a comment" }');
  assert.equal(J(p, `assessFromData(${T}, { model: "random", delta: 0.4 })`).ok, true);
  const r = J(p, 'ROWS[0]');
  assert.equal(r.override, 'low'); assert.equal(r.overrideReason, 'related concerns'); assert.equal(r.rationale.imprecision, 'a comment');
  assert.equal(run(p, 'domainSource(ROWS[0], "imprecision")'), 'data');
  // another network: the reviewed comparison stays, but nothing read from the earlier network does
  assert.deepEqual(J(p, 'assessFromData("S1,p,q,0.1,0.2\\nS2,q,r,0.3,0.2\\nS3,p,r,0.5,0.2", { model: "random", delta: 0.3 })').kept, ['a vs b', 'a vs c', 'x vs y']);
  const k = J(p, 'ROWS.find(r => r.comparison === "a vs b")');
  assert.equal(k.auto, undefined); assert.equal(k.estimate, undefined); assert.equal(k.imprecision, 'unclear');
});
