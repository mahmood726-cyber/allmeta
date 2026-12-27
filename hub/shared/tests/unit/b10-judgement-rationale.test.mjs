// cinema and transitivity: the pages show a rating or a flag; they now also carry the reviewer's reason for each
// judgement and export the judgements. A flagged or "concern" modifier (transitivity) is "not justified" until a
// reason is written; nothing blocks the flag, but the gap is shown in the page and in every export.
// cinema, since the placeholder fix (b10-cinema-placeholders.test.mjs): every judgement entered by hand, "no
// concerns" included, is "not justified" until a reason is written, and the comparison gets no rating until then
// (an unexplained "no concerns" was a placeholder that still produced a rating).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPage, text } from './helpers/page-vm.mjs';

const cinema = () => loadPage('cinema/index.html', { pick: s => /DEFAULT_ROWS/.test(s) });
const run = (p, code) => vm.runInContext(code, p.ctx);
const J = (p, code) => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', p.ctx));   // arrays from the page's vm context
const trans = () => loadPage('transitivity/index.html', { shared: ['shared/transitivity-v1.js'], pick: s => /assessTransitivity/.test(s) });

test('cinema: a domain judged with concerns and no reason is listed as not justified; a reason removes it', () => {
  const p = cinema();
  run(p, 'ROWS = [{ comparison: "X vs Y", within: "some", reporting: "undetected", indirect: "none", imprecision: "major", hetero: "none", incoherence: "none" }]');
  const NC = 'reporting: "r", indirect: "r", hetero: "r", incoherence: "r"';   // the four "no concerns" judgements, explained
  run(p, 'ROWS[0].rationale = { ' + NC + ' }');
  assert.deepEqual(J(p, 'missingRationale(ROWS[0])'), ['within', 'imprecision']);
  assert.match(run(p, 'finalStatusHtml(finalRating(ROWS[0]), ROWS[0])'), /Not justified: no rationale for Within-study bias, Imprecision/);
  run(p, 'ROWS[0].rationale = { within: "2 of 3 trials unclear allocation concealment", imprecision: "  ", ' + NC + ' }');
  assert.deepEqual(J(p, 'missingRationale(ROWS[0])'), ['imprecision'], 'a blank reason is no reason');
  run(p, 'ROWS[0].rationale.imprecision = "CI spans no effect and a clinically important benefit"');
  assert.deepEqual(J(p, 'missingRationale(ROWS[0])'), []);
  assert.doesNotMatch(run(p, 'finalStatusHtml(finalRating(ROWS[0]), ROWS[0])'), /Not justified/);
});

test('cinema: a hand-entered "no concerns" needs a reason too; an unresolved domain is not counted as judged', () => {
  const p = cinema();
  run(p, 'ROWS = [{ comparison: "X vs Y", within: "none", reporting: "undetected", indirect: "none", imprecision: "none", hetero: "unclear", incoherence: "none" }]');
  assert.deepEqual(J(p, 'missingRationale(ROWS[0])'), ['within', 'reporting', 'indirect', 'imprecision', 'incoherence']);
});

test('cinema: JSON export carries every domain with its level, cost and reason, the suggested and final rating, and the gaps', () => {
  const p = cinema();
  run(p, 'ROWS = [{ comparison: "A vs B", within: "some", reporting: "suspected", indirect: "none", imprecision: "none", hetero: "none", incoherence: "none", rationale: { within: "unmasked outcome assessors", indirect: "r", imprecision: "r", hetero: "r", incoherence: "r" }, override: "low", overrideReason: "related concerns downgrade twice" }]');
  const j = JSON.parse(run(p, 'exportJson()'));
  assert.equal(j.tool, 'Ahmadmeta cinema');
  const c = j.comparisons[0];
  assert.deepEqual(Object.keys(c.domains), ['within', 'reporting', 'indirect', 'imprecision', 'hetero', 'incoherence']);
  assert.deepEqual(c.domains.within, { label: 'Within-study bias', level: 'some', levelsDropped: 1, rationale: 'unmasked outcome assessors', source: 'reviewer', fromData: null });
  assert.equal(c.domains.reporting.levelsDropped, 1);
  // the suspected reporting bias has no reason yet: no rating, and the gap is named
  assert.equal(c.suggested.rating, 'Not fully assessed');
  assert.deepEqual(c.suggested.noRationale, ['Reporting bias']);
  assert.deepEqual(c.final, { rating: 'Not fully assessed', setBy: 'incomplete', overrideReason: '' });
  assert.deepEqual(c.judgementsWithNoRationale, ['reporting']);
  run(p, 'ROWS[0].rationale.reporting = "industry-funded trials only"');
  const d = JSON.parse(run(p, 'exportJson()')).comparisons[0];
  assert.equal(d.suggested.rating, 'Low');
  assert.deepEqual(d.final, { rating: 'Low', setBy: 'reviewer', overrideReason: 'related concerns downgrade twice' });
  assert.equal(run(p, 'exportJson()'), run(p, 'exportJson()'), 'the same judgements give the same file');
  assert.doesNotMatch(run(p, 'exportJson()'), /20\d\d-\d\d-\d\dT/, 'no timestamp');
});

test('cinema: CSV export has rationale columns and the gap column, and still ends with the final-rating columns', () => {
  const p = cinema();
  run(p, 'ROWS = [{ comparison: "A vs B", within: "some", reporting: "undetected", indirect: "none", imprecision: "major", hetero: "none", incoherence: "none", rationale: { within: "reason, with comma" } }]');
  const csv = run(p, 'exportCsv()').split('\r\n');
  assert.match(csv[0], /^Comparison,Within-study bias,.*,Incoherence,Within-study bias rationale,.*,Incoherence rationale,Within-study bias set by,Within-study bias from data,.*,Incoherence set by,Incoherence from data,Judgements with no rationale,Suggested \(-1\/-2 tally\),Final rating,Final set by,Override reason$/);
  assert.match(csv[1], /"reason, with comma"/);
  assert.match(csv[1], /,Reporting bias; Indirectness; Imprecision; Heterogeneity; Incoherence,Not fully assessed,Not fully assessed,incomplete,$/);
});

test('cinema: the page shows a rationale box under every domain and an export button', () => {
  const p = cinema();
  assert.match(p.html, /data-rationale="\$\{d\}"/);
  assert.match(p.html, /id="btn-json"/);
});

test('transitivity: a flagged modifier needs a reason; the exports carry screen numbers, judgement and reason', () => {
  const p = trans();
  p.fire('btn-example');
  const api = p.ctx.__almTransitivity;
  let j = api.judgements();
  assert.equal(j.modifiers.length, 7, 'three transitivity modifiers and four representativeness modifiers');
  assert.equal(j.complete, false);
  const hba = j.modifiers.find(m => m.modifier === 'HbA1c (%)');
  assert.equal(hba.screenResult, 'flag'); assert.equal(hba.reasonRequired, true); assert.equal(hba.justified, false);
  assert.ok(hba.screenNumbers.cv > 0.15);
  // judged but flagged and no reason: still not justified
  api.judge('transitivity', 'HbA1c (%)', 'concern', '');
  assert.equal(api.judgements().modifiers.find(m => m.modifier === 'HbA1c (%)').justified, false);
  api.judge('transitivity', 'HbA1c (%)', 'concern', 'T2D trials sit on one node: the semaglutide-oral comparisons are not exchangeable');
  const after = api.judgements();
  assert.equal(after.modifiers.find(m => m.modifier === 'HbA1c (%)').justified, true);
  // an unflagged modifier judged "no concern" needs no reason
  api.judge('transitivity', 'Baseline BMI', 'ok', '');
  assert.equal(api.judgements().modifiers.find(m => m.modifier === 'Baseline BMI').justified, true);
  // but one the reviewer calls a concern does
  api.judge('transitivity', 'Mean age', 'concern', '');
  assert.equal(api.judgements().modifiers.find(m => m.modifier === 'Mean age').justified, false);
  assert.match(api.judgements().summary, /^\d+ of 7 judged and justified$/);
  const csv = api.judgementsCsv();
  assert.match(csv.split('\r\n')[0], /^Screen,Modifier,Screen result,Screen numbers,Judgement,Reason,Reason required,Justified$/);
  assert.match(csv, /T2D trials sit on one node/);
});

test('transitivity: judgements survive a re-run of the screen (it re-runs on every keystroke in the inputs)', () => {
  const p = trans();
  p.fire('btn-example');
  p.ctx.__almTransitivity.judge('representativeness', '% female', 'concern', 'trials 70% women, target 52%');
  p.fire('btn-run');
  const m = p.ctx.__almTransitivity.judgements().modifiers.find(x => x.modifier === '% female');
  assert.equal(m.judgement, 'concern'); assert.equal(m.reason, 'trials 70% women, target 52%');
  assert.match(text(p.el('judge-out').innerHTML), /judged and justified/);
});
