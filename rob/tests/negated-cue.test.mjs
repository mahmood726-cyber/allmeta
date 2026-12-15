import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Text from '../RobText.js';
import Evidence from '../RobEvidence.js';
import RC from '../../shared/rob-core.js';

const ex = 'Allocation was not concealed; opaque envelopes were not used.';

test('a negated concealment cue reaches the study as Some concerns plus a warning naming the sentence', () => {
  const st = { id: 'x', label: 'Trial', framework: 'RoB2', text: '', override: {}, confirmed: {} };
  const out = Text.update(st, ex, RC, Evidence);
  assert.equal(out.suggestion.verdicts.D1, 'some');
  assert.equal(out.answers.D1['1.2'], 'NI');
  assert.deepEqual(out.suggestion.warnings.D1, ["negated cue: '" + ex + "' — check manually"]);
  assert.deepEqual(out.suggestion.warnings.D3, []);
});

test('ROBINS-I mapped domains carry the warning too', () => {
  const t = 'Neither participants nor personnel were blinded.';
  const r = RC.suggestRobinsI(t);
  assert.notEqual(r.verdicts.D4, 'low');
  assert.deepEqual(r.warnings.D4, ["negated cue: '" + t + "' — check manually"]);
});

test('the rob page renders each domain warning', () => {
  const h = read('rob/index.html');
  assert.match(h, /st\.suggestion\.warnings/);
  assert.match(h, /class='support cue-warn'/);
});

// The cue's own clause can be interrupted by commas ("envelopes, numbered
// sequentially, were not used"); the negation still belongs to the cue.
test('a negation after commas in the same sentence still stops the cue awarding Low, with a warning', () => {
  for (const t of [
    'Opaque sealed envelopes, numbered sequentially, were not used.',
    'Sequentially numbered, opaque, sealed envelopes were not used.',
    'Concealment of allocation, however, was not done.',
    'Allocation concealment, which is recommended, was not used.',
    'Central randomisation, as planned, was not used.',
  ]) {
    const s = RC.scoreDomain(t, RC.DOMAINS.allocation);
    assert.notEqual(s.judgment, 'low', t);
    assert.ok(s.warnings.length > 0, 'warning expected: ' + t);
    assert.notEqual(RC.suggestRoB2(t).verdicts.D1, 'low', t);
  }
});

test('commas alone do not negate a cue', () => {
  for (const t of [
    'Sequentially numbered, opaque, sealed envelopes were used.',
    'A double-blind, placebo-controlled trial in patients not responding to metformin.',
    'Allocation was concealed, and envelopes were opaque.',
  ]) {
    const s = RC.scoreDomain(t, /double-blind/.test(t) ? RC.DOMAINS.performance : RC.DOMAINS.allocation);
    assert.equal(s.judgment, 'low', t);
    assert.deepEqual(s.warnings, [], t);
  }
});

// Second review: a negated SNOSE is not concealment evidence (main: D1 Some concerns), and a
// negation that belongs to another subject ("because they were not involved", "patients who
// were not responding") does not undo explicit blinding (main: D4 Low, 4.3 PN).
test('a negated SNOSE does not give D1 Low', () => {
  for (const t of ['Sequentially numbered opaque sealed envelopes (SNOSE) were not used.', 'SNOSE were not used.']) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.2'], 'NI', t);
    assert.equal(r.verdicts.D1, 'some', t);
  }
});

test('a negation in a because/who clause leaves blinding as main read it', () => {
  let r = RC.suggestRoB2('Outcome assessors were blinded to allocation because they were not involved in treatment delivery.');
  assert.equal(r.answers.D4['4.3'], 'PN');
  assert.equal(r.verdicts.D4, 'low');
  r = RC.suggestRoB2('A double-blind, placebo-controlled trial in patients who were not responding to metformin.');
  assert.deepEqual([r.answers.D2['2.1'], r.answers.D2['2.2'], r.answers.D4['4.3'], r.verdicts.D4], ['PN', 'PN', 'PN', 'low']);
});

// Final-round review: a negation inside an "as they ..." or ", which ..." clause belongs to
// that clause (main: D4 Low, 4.3 PN); a negated main verb after a who-clause still negates the
// cue (main: D1 Some concerns).
test('a negation in an as/which clause leaves blinding as main read it', () => {
  for (const t of [
    'Outcome assessors were blinded to allocation as they were not involved in treatment delivery.',
    'Outcome assessors were blinded to allocation, which was not disclosed until after database lock.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D4['4.3'], 'PN', t);
    assert.equal(r.verdicts.D4, 'low', t);
  }
});
test('a negated verb after a who-clause still negates the concealment cue', () => {
  const t = 'Opaque sealed envelopes prepared by staff who were independent of the trial were not used.';
  const r = RC.suggestRoB2(t);
  assert.equal(r.answers.D1['1.2'], 'NI');
  assert.equal(r.verdicts.D1, 'some');
  assert.ok(r.warnings.D1.length > 0);
});

// Later review: the who-clause's own verb need not be an auxiliary ("who worked independently");
// the negated auxiliary further on is then the main verb and negates the cue.
test('a negated main verb after a who-clause with an ordinary verb negates the concealment cue', () => {
  for (const t of [
    'Opaque sealed envelopes prepared by staff who worked independently of the trial were not used.',
    'Opaque sealed envelopes prepared by a pharmacist who took no part in recruitment were not used.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.2'], 'NI', t);
    assert.equal(r.verdicts.D1, 'some', t);
    assert.ok(r.warnings.D1.length > 0, t);
  }
  // controls: an un-negated main verb after such a clause stays concealed
  for (const t of [
    'Opaque sealed envelopes prepared by staff who worked independently of the trial were used.',
    'Opaque sealed envelopes prepared by staff who were independent of the trial were used.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.2'], 'PY', t);
    assert.deepEqual(r.warnings.D1, [], t);
  }
});

// Second-opinion review at 55459ece: a "not" that describes someone else in the sentence, or sits in a
// that/whose/so-that clause, is not about the cue. Each sentence keeps main's signalling answers.
test('a "not" about a person or inside a that/whose/so-that clause leaves the cue as main read it', () => {
  for (const t of [
    'A computer-generated randomisation list was prepared by an independent statistician not involved in the trial.',
    'The randomisation sequence was computer-generated by a statistician not otherwise involved in the study.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.1'], 'PY', t); assert.equal(r.answers.D1['1.2'], 'PY', t);
    assert.equal(r.verdicts.D1, 'low', t); assert.deepEqual(r.warnings.D1, [], t);
  }
  const blocks = RC.suggestRoB2('Patients were randomly assigned using permuted blocks of size 4 that were not disclosed to investigators.');
  assert.equal(blocks.answers.D1['1.1'], 'PY'); assert.deepEqual(blocks.warnings.D1, []);
  for (const t of [
    'A double-blind trial in patients not responding to metformin.',
    'Double-blind placebo-controlled trial of drug X in patients whose symptoms did not respond to standard therapy.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D2['2.1'], 'PN', t); assert.equal(r.answers.D4['4.3'], 'PN', t); assert.equal(r.verdicts.D4, 'low', t);
  }
  const so = RC.suggestRoB2('Allocation was concealed so that investigators could not predict the next assignment.');
  assert.equal(so.answers.D1['1.2'], 'PY'); assert.deepEqual(so.warnings.D1, []);
  // controls: these stay negated
  for (const t of ['Opaque envelopes not used.', 'Allocation concealment that was planned was not used.',
    'Sequence generation: computer-generated list not used.']) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.2'], 'NI', t); assert.ok(r.warnings.D1.length > 0, t);
  }
});

// Final triage: a "not" after the cue negates it only when it says the method was not used, done, kept,
// possible or reported. A "not" about the trial's result or about something else leaves main's reading.
test('a "not" about the result or about something else leaves blinding and sequence as main read them', () => {
  for (const t of [
    'This randomised, double-blind trial did not show a significant difference between groups.',
    'A double-blind randomised trial did not find a benefit of vitamin D on fractures.',
    'The double-blind treatment period was not extended.',
    'This double-blind trial did not include a run-in period.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.deepEqual([r.answers.D2['2.1'], r.answers.D2['2.2'], r.answers.D4['4.3'], r.verdicts.D4], ['PN', 'PN', 'PN', 'low'], t);
    assert.deepEqual(r.warnings.D2.concat(r.warnings.D4), [], t);
  }
  for (const t of [
    'Outcome assessors were blinded to allocation as treatment codes were not released until database lock.',
    'Outcome assessors blinded to allocation were not told the study hypothesis.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D4['4.3'], 'PN', t); assert.equal(r.verdicts.D4, 'low', t); assert.deepEqual(r.warnings.D4, [], t);
  }
  const list = RC.suggestRoB2('A computer-generated randomisation list that investigators were not permitted to access was held by the pharmacy.');
  assert.deepEqual([list.answers.D1['1.1'], list.answers.D1['1.2'], list.verdicts.D1], ['PY', 'PY', 'low']);
  assert.deepEqual(list.warnings.D1, []);
});

test('a "not used / not done / not described" after the cue still negates it, also inside a which/whose clause', () => {
  for (const t of [
    'Opaque sealed envelopes, which were not used in this trial, were recommended in the protocol.',
    'Opaque sealed envelopes whose preparation was supervised by the trial pharmacist were not used.',
    'Allocation concealment was not described.',
    'Allocation concealment was not reported.',
    'Opaque sealed envelopes were not actually used.',
    'Central randomisation was not feasible at the study sites.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.2'], 'NI', t); assert.equal(r.verdicts.D1, 'some', t); assert.ok(r.warnings.D1.length > 0, t);
  }
});

// The guidance table gives D1 Low on concealment alone, so a concealment cue must describe concealment. "opaque"
// without envelopes and "identical in appearance" without containers describe the drug or its packaging: main gave
// D1 Some concerns for these sentences (it also needed a sequence cue), and that reading is kept, with a warning.
test('"opaque" without envelopes or "identical in appearance" without containers does not give D1 Low on its own', () => {
  for (const t of [
    'Patients were randomly assigned to treatment. The placebo was identical in appearance to the active drug.',
    'In this randomised, double-blind trial, study drugs were over-encapsulated in opaque capsules.',
    'Participants were randomised to receive drug or placebo, supplied in opaque bottles.',
    'Patients were randomly assigned. Light was excluded by wrapping infusion bags in opaque covers.',
    'Placebo capsules were identical in appearance and not distinguishable from the active treatment.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.verdicts.D1, 'some', t);
    assert.equal(r.answers.D1['1.2'], 'NI', t);
    assert.equal(r.warnings.D1.length, 1, t);
    assert.match(r.warnings.D1[0], /^weak concealment cue: '/, t);
    // the RoB 1 reading of the allocation domain is unchanged
    assert.equal(RC.scoreDomain(t, RC.DOMAINS.allocation).judgment, 'low', t);
  }
  // controls: envelopes and containers are concealment, and give Low without a sequence cue
  for (const t of [
    'Allocation was by sealed opaque envelopes.',
    'Sealed, opaque, sequentially numbered envelopes were used.',
    'Study drug was supplied in sequentially numbered containers of identical appearance.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.2'], 'PY', t); assert.equal(r.verdicts.D1, 'low', t); assert.deepEqual(r.warnings.D1, [], t);
  }
  // with a sequence cue main gave Low, and still does
  const both = RC.suggestRoB2('The sequence was generated from a random number table. The placebo was identical in appearance.');
  assert.deepEqual([both.answers.D1['1.1'], both.answers.D1['1.2'], both.verdicts.D1], ['PY', 'PY', 'low']);
});
// Review of #953 @3d64d653: the cue for "allocation concealment" / "concealment of allocation" matches the noun
// phrase whatever the sentence says about it. Main gave D1 Some concerns for these sentences (Low also needed a
// sequence cue). That reading is kept (1.2 NI), with a warning naming the sentence.
test('a sentence saying concealment was inadequate, unclear or not reported does not give D1 Low; the sentence is named', () => {
  for (const t of [
    'Allocation concealment was inadequate.',
    'Allocation concealment was unclear.',
    'Allocation concealment was absent.',
    'Allocation concealment was lacking.',
    'Allocation concealment was poor.',
    'Allocation concealment: not reported.',
    'Allocation concealment: not described.',
    'Allocation concealment: unclear.',
    'Allocation concealment: no.',
    'Details of allocation concealment were not given.',
    'Allocation concealment was not provided in the paper.',
    'Allocation concealment is not addressed in the report.',
    'Information on allocation concealment was unavailable.',
    'Concealment of allocation: inadequate (open list).',
    // the noun phrase with nothing said about a method
    'Two reviewers assessed allocation concealment.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.verdicts.D1, 'some', t);
    assert.equal(r.answers.D1['1.2'], 'NI', t);
    assert.deepEqual(r.warnings.D1, ["weak concealment cue: '" + t + "' — check manually"], t);
    // the RoB 1 reading of the allocation domain is unchanged
    assert.equal(RC.scoreDomain(t, RC.DOMAINS.allocation).judgment, 'low', t);
  }
  const two = RC.suggestRoB2('Patients were randomised. Concealment of allocation: inadequate (open list).');
  assert.equal(two.verdicts.D1, 'some');
  assert.deepEqual(two.warnings.D1, ["weak concealment cue: 'Concealment of allocation: inadequate (open list).' — check manually"]);
});
test('controls: concealment stated as done, or with its method, still gives D1 Low with no warning', () => {
  for (const t of [
    'Allocation was concealed.',
    'Allocation concealment was adequate.',
    'Allocation concealment was achieved using sealed envelopes.',
    'Allocation concealment: central telephone system.',
    'Allocation concealment was ensured by a central pharmacy.',
    'Concealment of allocation was maintained until assignment.',
    'Allocation concealment was by a web-based system.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.equal(r.answers.D1['1.2'], 'PY', t); assert.equal(r.verdicts.D1, 'low', t); assert.deepEqual(r.warnings.D1, [], t);
  }
  // with a sequence cue main gave Low, and still does
  const both = RC.suggestRoB2('The sequence was computer-generated. Allocation concealment was unclear.');
  assert.deepEqual([both.answers.D1['1.1'], both.answers.D1['1.2'], both.verdicts.D1], ['PY', 'PY', 'low']);
});
// Review of #953 @6555153d: a sequence that is predictable (odd or even day, day of the week, quasi-random, order
// of admission) has no cue on the concealment side, so the engine filled 1.1 PN, 1.2 NI. Main's rule gave High for
// 1.1 PN; under the guidance table 1.2 NI gives Some concerns. The guidance answers 1.2 "No" when the next
// allocation can be known in advance, so 1.2 is PN and D1 stays High, as on main; the sentence is named.
test('quasi-random allocation with no concealment cue keeps D1 High (1.2 PN) and names the sentence', () => {
  for (const t of [
    'Patients were allocated quasi-randomly according to the day of the week of admission.',
    'Allocation was by odd or even day of presentation.',
    'Patients were assigned in order of admission to the ward.',
    'Quasi-randomised trial: patients were allocated according to odd or even days of admission.',
    'Patients were assigned to groups in order of enrolment.',
  ]) {
    const r = RC.suggestRoB2(t);
    assert.deepEqual([r.answers.D1['1.1'], r.answers.D1['1.2'], r.verdicts.D1, r.verdicts.overall], ['PN', 'PN', 'high', 'high'], t);
    assert.deepEqual(r.warnings.D1, ["predictable allocation: '" + t + "' — 1.2 set to Probably no; check manually"], t);
    // the RoB 1 reading of the allocation domain is unchanged
    assert.equal(RC.scoreDomain(t, RC.DOMAINS.allocation).judgment, 'unclear', t);
  }
  // a weak concealment cue beside a predictable sequence: main gave High, and still does
  const weak = RC.suggestRoB2('Allocation was by odd or even day of presentation. Allocation concealment was unclear.');
  assert.deepEqual([weak.answers.D1['1.1'], weak.answers.D1['1.2'], weak.verdicts.D1], ['PN', 'PN', 'high']);
});
test('controls: predictable methods with their own concealment cue, and a concealed quasi-random trial, are not touched', () => {
  for (const t of ['Patients were allocated alternately.', 'Allocation was by date of birth.', 'Allocation was by hospital number.']) {
    const r = RC.suggestRoB2(t);
    assert.deepEqual([r.answers.D1['1.1'], r.answers.D1['1.2'], r.verdicts.D1], ['PN', 'PN', 'high'], t);
    assert.deepEqual(r.warnings.D1, [], t);
  }
  // Table 3: concealed but not random is Some concerns (the change this PR makes on purpose)
  const c = RC.suggestRoB2('This was a quasi-randomised trial. Allocation was concealed using sealed opaque envelopes.');
  assert.deepEqual([c.answers.D1['1.1'], c.answers.D1['1.2'], c.verdicts.D1], ['PN', 'PY', 'some']);
  assert.deepEqual(c.warnings.D1, []);
  // no sequence cue at all: 1.2 stays NI
  const n = RC.suggestRoB2('Participants were randomised. No details given.');
  assert.deepEqual([n.answers.D1['1.1'], n.answers.D1['1.2'], n.verdicts.D1], ['NI', 'NI', 'some']);
});
// Review of #953 @6555153d, edge cases ruled regressions (12 Dec): three more sentences where a concealment cue
// fires on something that is not concealment from the recruiters. Main gave D1 Some concerns (Low also needed a
// sequence cue); under the guidance table 1.2 PY alone gives Low. Main's reading is kept (1.2 NI, Some concerns)
// with the weak-cue warning naming the sentence.
const weakSome = t => {
  const r = RC.suggestRoB2(t);
  assert.deepEqual([r.answers.D1['1.2'], r.verdicts.D1], ['NI', 'some'], t);
  assert.deepEqual(r.warnings.D1, ["weak concealment cue: '" + t + "' — check manually"], t);
  assert.equal(RC.scoreDomain(t, RC.DOMAINS.allocation).judgment, 'low', t);   // the RoB 1 reading is unchanged
};
const lowNoWarning = t => {
  const r = RC.suggestRoB2(t);
  assert.deepEqual([r.answers.D1['1.2'], r.verdicts.D1], ['PY', 'low'], t);
  assert.deepEqual(r.warnings.D1, [], t);
};
test('a drug that is "centrally administered" is not central randomisation: D1 Some concerns, sentence named', () => {
  for (const t of ['The study drug was centrally administered.', 'Infusions were centrally administered by the hospital pharmacy.']) weakSome(t);
  for (const t of ['Randomisation was centrally administered.', 'Patients were centrally randomised.', 'The allocation list was centrally administered by the trials unit.']) lowNoWarning(t);
});
test('allocation "concealed from" assessors, participants or patients is blinding, not concealment: D1 Some concerns, sentence named', () => {
  for (const t of [
    'Allocation was concealed from the outcome assessors.',
    'Allocation was concealed from participants and outcome assessors.',
    'Concealment of allocation from the patients was maintained throughout.',
    'Treatment allocation was concealed from the statistician.',
  ]) weakSome(t);
  for (const t of [
    'Allocation was concealed from the recruiting investigators.',
    'Allocation was concealed from investigators and participants.',
    'Allocation was concealed from those enrolling patients.',
    'Allocation was concealed.',
  ]) lowNoWarning(t);
});
test('envelopes said to be not sealed, not opaque or not numbered do not give D1 Low: Some concerns, sentence named', () => {
  for (const t of [
    'Opaque envelopes were used but were not sealed.',
    'Allocation used opaque sealed envelopes, which were not sequentially numbered.',
    'Sealed opaque envelopes that were not numbered were used.',
    'Unsealed opaque envelopes were used.',
  ]) weakSome(t);
  for (const t of [
    'Sequentially numbered, opaque, sealed envelopes were used.',
    'Opaque sealed envelopes were not opened until consent was obtained.',
  ]) lowNoWarning(t);
  // with a sequence cue main gave Low, and still does
  const both = RC.suggestRoB2('The sequence was computer-generated. Opaque envelopes were used but were not sealed.');
  assert.deepEqual([both.answers.D1['1.1'], both.answers.D1['1.2'], both.verdicts.D1], ['PY', 'PY', 'low']);
});
