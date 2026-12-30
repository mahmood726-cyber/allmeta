// Gaps found by mutation-testing shared/rob-core.js: each test fails on at least one mutant of
// the engine that the rob/tests suite let through. Expected values follow the rules written in
// the engine itself (strongest cue wins, ties go to "high", confidence = max(0.45, w - 0.6 * w_opposite),
// negation = a negation word within the 28 characters before a cue, sentence = the span between
// terminators). The RoB 2 D1 judge is pinned only on answer patterns where open PR #953 (guidance table) agrees with main.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../../../../shared/rob-core.js');

const score = (t, d) => R.scoreDomain(t, R.DOMAINS[d]);

test('sentenceAround: returns the sentence holding the cue, bounded by . ! ? followed by whitespace', () => {
  const t = 'Intro sentence here. Allocation used opaque envelopes and more text follows! Next one? Last';
  assert.equal(R.sentenceAround(t, t.indexOf('opaque'), 6), 'Allocation used opaque envelopes and more text follows!');
  assert.equal(R.sentenceAround(t, t.indexOf('Next'), 4), 'Next one?');
  assert.equal(R.sentenceAround(t, t.indexOf('Last'), 4), 'Last');
  assert.equal(R.sentenceAround('opaque at start. x', 0, 6), 'opaque at start.');
  // a period not followed by whitespace (a decimal, an abbreviation) is not a boundary
  assert.equal(R.sentenceAround('p=0.05 opaque here. Next', 7, 6), 'p=0.05 opaque here.');
  // (a newline before the cue is not treated as a boundary today; not pinned here)
  // whitespace is collapsed and trimmed
  assert.equal(R.sentenceAround('A.  opaque   envelopes\tused. B', 4, 6), 'opaque envelopes used.');
});

test('sentenceAround: looks back at most 400 characters before the cue', () => {
  const t = 'x'.repeat(500) + ' opaque. Next';
  const s = R.sentenceAround(t, 501, 6);
  assert.equal(s, 'x'.repeat(399) + ' opaque.');
});

test('scoreDomain: a negation word in the 28 characters before a cue cancels it; further away it does not', () => {
  assert.equal(score('The sequence was not computer-generated.', 'sequence').judgment, 'unclear');
  assert.equal(score('Not computer-generated.', 'sequence').judgment, 'unclear');
  assert.equal(score('No, the investigators said the sequence was computer-generated.', 'sequence').judgment, 'low');
  // "not" then at most 18 characters before the cue: negated; more: not negated
  assert.equal(score('It was not truly and fully computer-generated.', 'sequence').judgment, 'unclear'); // 17
  assert.equal(score('It was not truly and really fully computer-generated.', 'sequence').judgment, 'low'); // 24
  // punctuation between the negation and the cue ends its reach
  assert.equal(score('Not stated; computer-generated list.', 'sequence').judgment, 'low');
});

test('scoreDomain: strongest cue wins, a tie goes to high, and confidence is tempered by the opposing cue', () => {
  // computer-generated (low, 0.92) vs alternation (high, 0.82): low wins, conf = max(0.45, 0.92 - 0.492) = 0.45
  let s = score('Patients were randomised by alternation. A computer-generated list was also kept.', 'sequence');
  assert.deepEqual([s.judgment, s.confidence, s.cue, s.sentence], ['low', 0.45, 'computer-generated', 'A computer-generated list was also kept.']);
  // blinded outcome assessment (low, 0.9) vs open-label (high, 0.6): conf = 0.9 - 0.36 = 0.54
  s = score('This was an open-label trial with blinded outcome assessors.', 'detection');
  assert.deepEqual([s.judgment, s.confidence], ['low', 0.54]);
  // a single cue: its own weight
  s = score('Self-reported outcome measures.', 'detection');
  assert.deepEqual([s.judgment, s.confidence, s.cue], ['high', 0.5, 'self-reported (subjective) outcome']);
  // tie: "allocation concealed" (low, 0.82) vs alternation (high, 0.82): high wins
  s = score('Allocation was concealed. Alternation was used.', 'allocation');
  assert.equal(s.judgment, 'high');
  assert.equal(s.confidence, 0.45); // max(0.45, 0.82 - 0.492)
  // the vote list keeps every cue that fired, low cues first
  assert.deepEqual(s.votes.map(v => [v.side, v.w]), [['low', 0.82], ['high', 0.82]]);
});

test('scoreDomain: no text gives confidence 0, text without a cue gives 0.2', () => {
  assert.deepEqual(score('', 'sequence'), { judgment: 'unclear', confidence: 0, sentence: '', cue: '', votes: [] });
  const s = score('We compared two drugs.', 'sequence');
  assert.deepEqual([s.judgment, s.confidence, s.sentence, s.cue, s.votes.length], ['unclear', 0.2, '', '', 0]);
});

test('RoB 2 judges D2-D5 and the overall rule', () => {
  const J = Object.fromEntries(R.ROB2_DOMAINS.map(d => [d.id, d.judge]));
  // D2: 2.5 N/PN -> high; not aware (2.1, 2.2) and appropriate analysis -> low; otherwise some concerns
  assert.equal(J.D2({ '2.1': 'N', '2.2': 'N', '2.5': 'PN' }), 'high');
  assert.equal(J.D2({ '2.1': 'PN', '2.2': 'NI', '2.5': 'Y' }), 'low');
  assert.equal(J.D2({ '2.1': 'PY', '2.2': 'N', '2.5': 'PY' }), 'some');
  assert.equal(J.D2({ '2.1': 'N', '2.2': 'N', '2.5': 'NI' }), 'some');
  // D3: data for (nearly) all, or evidence of no bias -> low
  assert.equal(J.D3({ '3.1': 'PY', '3.2': 'NI' }), 'low');
  assert.equal(J.D3({ '3.1': 'N', '3.2': 'Y' }), 'low');
  assert.equal(J.D3({ '3.1': 'N', '3.2': 'PN' }), 'some');
  // D4: inappropriate method -> high; assessors unaware -> low; else some
  assert.equal(J.D4({ '4.1': 'PY', '4.3': 'N' }), 'high');
  assert.equal(J.D4({ '4.1': 'PN', '4.3': 'PN' }), 'low');
  assert.equal(J.D4({ '4.1': 'N', '4.3': 'Y' }), 'some');
  assert.equal(J.D4({ '4.1': 'NI', '4.3': 'NI' }), 'some');
  // D5: pre-specified plan and not selected -> low; selected -> high
  assert.equal(J.D5({ '5.1': 'Y', '5.2': 'N' }), 'low');
  assert.equal(J.D5({ '5.1': 'NI', '5.2': 'PY' }), 'high');
  assert.equal(J.D5({ '5.1': 'Y', '5.2': 'NI' }), 'some');
  assert.equal(J.D5({ '5.1': 'N', '5.2': 'N' }), 'some');
  assert.equal(R.overallRoB2({ D1: 'some', D2: 'high', D3: 'some', D4: 'low', D5: 'low' }), 'high');
  assert.equal(R.overallRoB2({ D1: 'low', D2: 'low', D3: 'low', D4: 'low', D5: 'some' }), 'some');
});

test('suggestRoB2: signalling answers follow the domain judgments', () => {
  const r = R.suggestRoB2('This was an open-label trial. High attrition was seen. Data not shown. Outcome assessors were blinded.');
  assert.deepEqual(r.answers.D2, { '2.1': 'PY', '2.2': 'PY', '2.5': 'PN' });
  assert.deepEqual(r.answers.D3, { '3.1': 'PN', '3.2': 'NI' });
  assert.deepEqual(r.answers.D4, { '4.1': 'PN', '4.3': 'PN' });
  assert.deepEqual(r.answers.D5, { '5.1': 'PN', '5.2': 'PY' });
  assert.deepEqual([r.verdicts.D2, r.verdicts.D3, r.verdicts.D4, r.verdicts.D5, r.verdicts.overall], ['high', 'some', 'low', 'high', 'high']);
  const q = R.suggestRoB2('Double-blind, matching placebo. Intention-to-treat analysis. Registered at ClinicalTrials.gov NCT01234567.');
  assert.deepEqual(q.answers.D2, { '2.1': 'PN', '2.2': 'PN', '2.5': 'PY' });
  assert.deepEqual(q.answers.D3, { '3.1': 'PY', '3.2': 'PY' });
  assert.deepEqual(q.answers.D5, { '5.1': 'PY', '5.2': 'PN' });
  const n = R.suggestRoB2('We compared two drugs.');
  assert.deepEqual(n.answers.D2, { '2.1': 'NI', '2.2': 'NI', '2.5': 'NI' });
  assert.deepEqual(n.answers.D4, { '4.1': 'PN', '4.3': 'NI' });
  // D1 confidence is the larger of the sequence and allocation confidences
  const c = R.suggestRoB2('Computer-generated sequence. Opaque envelopes.');
  assert.equal(c.confidence.D1, 0.92);
});

test('ROBINS-I: own cues for D1-D3, mapped domains for D4-D7, overall = worst domain', () => {
  const r = R.suggestRobinsI('Propensity score matching was used. Recall bias may affect self-reported exposure. This was an open-label trial. High attrition occurred.');
  assert.deepEqual(r.verdicts, { D1: 'low', D2: 'moderate', D3: 'serious', D4: 'serious', D5: 'serious', D6: 'serious', D7: 'moderate', overall: 'serious' });
  assert.deepEqual(r.confidence, { D1: 0.7, D2: 0.2, D3: 0.7, D4: 0.85, D5: 0.82, D6: 0.6, D7: 0.2 });
  assert.equal(r.support.D1, 'Propensity score matching was used.');
  assert.equal(r.cues.D3, 'ROBINS-I high cue');
  // a high cue beats a low cue in the same own-cue domain
  assert.equal(R.suggestRobinsI('Propensity score adjusted, but the crude estimate is reported.').verdicts.D1, 'serious');
  const lowAll = R.suggestRobinsI('Propensity score adjusted. Consecutive patients. Intervention groups were recorded at baseline. Double-blind. Intention-to-treat. Registered at ClinicalTrials.gov.');
  assert.deepEqual(lowAll.verdicts, { D1: 'low', D2: 'low', D3: 'low', D4: 'low', D5: 'low', D6: 'low', D7: 'low', overall: 'low' });
  assert.equal(R.suggestRobinsI('').verdicts.overall, 'moderate');
});

test('canonicalDomain and predict', () => {
  assert.equal(R.canonicalDomain('Sequence generation'), 'sequence');
  assert.equal(R.canonicalDomain('Performance bias'), 'performance');
  assert.equal(R.canonicalDomain('performance and detection bias'), 'detection');
  assert.equal(R.canonicalDomain('Missing outcome data'), 'attrition');
  assert.equal(R.canonicalDomain('Selective outcome reporting'), 'reporting');
  assert.equal(R.canonicalDomain('Other bias'), null);
  assert.equal(R.canonicalDomain(undefined), null);
  assert.deepEqual(R.predict('Computer-generated.', 'Other bias'), { judgment: 'unclear', confidence: 0, sentence: '', cue: '', domain: null });
  const p = R.predict('Computer-generated.', 'Random sequence generation');
  assert.deepEqual([p.judgment, p.domain, p.confidence], ['low', 'sequence', 0.92]);
});

test('canonicalDomain: every Cochrane label, matched at the start of the string', () => {
  const cases = { 'random sequence generation': 'sequence', 'allocation concealment': 'allocation', 'blinding of outcome assessment': 'detection',
    'detection bias': 'detection', 'blinding of participants and personnel': 'performance', 'performance bias': 'performance',
    'incomplete outcome data': 'attrition', 'attrition bias': 'attrition', 'missing data': 'attrition', 'missing outcome data': 'attrition',
    'selective reporting': 'reporting', 'reporting bias': 'reporting', 'selective outcome reporting': 'reporting', 'other bias': null };
  for (const [b, d] of Object.entries(cases)) assert.equal(R.canonicalDomain(b), d, b);
});

test('scoreDomain: the strongest cue on a side is reported; confidence is rounded to 2 decimals', () => {
  // three low cues match (0.95 SNOSE, 0.90 opaque sealed, 0.78 opaque): the 0.95 one is reported
  const s = R.scoreDomain('Sequentially numbered, opaque, sealed envelopes were used.', R.DOMAINS.allocation);
  assert.equal(s.cue, 'SNOSE (opaque sealed envelopes)'); assert.equal(s.confidence, 0.95); assert.equal(s.votes.length, 3);
  // high 0.85 ("no concealment") against low 0.62: 0.85 - 0.6 * 0.62 = 0.478 -> 0.48
  const t = R.scoreDomain('Randomisation was computer-generated. No allocation concealment.', R.DOMAINS.allocation);
  assert.equal(t.judgment, 'high'); assert.equal(t.confidence, 0.48);
});

test('RoB 2 D1 judge: the answer patterns on which the 2019 guidance table and main agree', () => {
  // Only these patterns are pinned; open PR #953 changes the others (e.g. 1.1 NI, 1.2 Y, 1.3 N).
  const D1 = R.ROB2_DOMAINS.find(d => d.id === 'D1').judge;
  const j = (a, b, c) => D1({ '1.1': a, '1.2': b, '1.3': c });
  assert.equal(j('Y', 'Y', 'N'), 'low'); assert.equal(j('PY', 'Y', 'NI'), 'low');
  assert.equal(j('Y', 'N', 'N'), 'high'); assert.equal(j('PY', 'PN', 'NI'), 'high');
  assert.equal(j('NI', 'NI', 'NI'), 'some'); assert.equal(j('Y', 'NI', 'N'), 'some');
});
