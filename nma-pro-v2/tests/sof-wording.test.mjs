import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, countsRow } from '../../hub/shared/tests/unit/helpers/nma-pro-vm.mjs';

// Offline counterpart of the draft's browser regression, using only its simulated studies.
test('draft SoF wording, certainty badges and publication-bias status', () => {
  const get = loadNmaPro();
  const studies = [
    ['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148],
    ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
    ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128],
    ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112],
  ].map(row => countsRow(...row, { year: 2000, rob: 'low' }));
  Object.assign(get('AppState'), { studies, effectMeasure: 'OR', direction: 'lower' });
  const results = get('FrequentistNMA').analyze(studies, {
    reference: 'P', effectMeasure: 'OR', estimator: 'REML', smallStudyCorrection: 'none',
  });
  const ranking = get('TreatmentRanking').rank(results.effects, results.treatments, 'lower', { seed: 2059 });
  const cinema = get('CINeMA').assess(results, studies, { reference: 'P' });
  const grade = get('GRADE_NMA').assess(results, studies, { reference: 'P' });
  const sof = get('GRADESoFTable');
  const read = () => sof.generate(results, ranking, cinema, grade);
  const shown = Object.fromEntries(read().rows.map(r => [r.treatment, r.conclusion]));
  assert.match(shown.A, /^It is not clear whether A differs from P/);
  assert.match(shown.C, /^It is not clear whether C differs from P/);
  assert.equal(shown.B, 'B may improve outcomes compared to P');
  for (const a of grade.assessments) {
    assert.equal(a.domains.pubBias.concern, 'Not assessed');
    assert.match(a.domains.pubBias.reason, /Pub Bias tab/);
  }
  cinema.assessments.forEach(a => { a.overall = 'very-low'; });
  assert.ok(read().rows.every(r => r.conclusion.startsWith('The evidence is very uncertain')));
  assert.match(sof.renderHTML(read()), /evidence-badge--very-low/);
  assert.doesNotMatch(sof.renderHTML(read()), /evidence-badge--low"/);
  cinema.assessments.forEach(a => { a.overall = 'high'; });
  Object.assign(results.effects.effects.A, { estimate: 0.01, ci_lower: -0.05, ci_upper: 0.07, pValue: 0.75 });
  assert.equal(read().rows.find(r => r.treatment === 'A').conclusion,
    'A results in little to no difference compared to P');
});

function scenario({ measure = 'OR', direction = 'lower', certainty = 'high',
  estimate = -0.08, lower = -0.12, upper = -0.04, pValue = 0.0000886, mid } = {}) {
  const get = loadNmaPro();
  Object.assign(get('AppState'), { effectMeasure: measure, direction, studies: [] });
  if (mid !== undefined) {
    const document = get('document'), original = document.getElementById;
    document.getElementById = id => id === 'midThresholdInput' ? { value: String(mid) } : original(id);
  }
  const results = { reference: 'P', effects: { effects: {
    A: { estimate, ci_lower: lower, ci_upper: upper, pValue },
  } } };
  const sof = get('GRADESoFTable');
  const table = sof.generate(results, [{ treatment: 'A', rank: 1, pScore: 0.9 }],
    { assessments: [{ comparison: 'A vs P', overall: certainty }] });
  return { row: table.rows[0], html: sof.renderHTML(table) };
}

test('a significant interval wholly inside the MID takes precedence over improves or worsens', () => {
  for (const measure of ['OR', 'RR', 'HR', 'MD', 'SMD', 'RD']) {
    for (const direction of ['lower', 'higher']) for (const sign of [-1, 1]) {
      for (const [certainty, verb] of [['high', 'results'], ['moderate', 'probably results'], ['low', 'may result']]) {
        const { row } = scenario({ measure, direction, certainty,
          estimate: sign * 0.02, lower: sign * 0.02 - 0.01, upper: sign * 0.02 + 0.01 });
        assert.equal(row.significant, true);
        assert.equal(row.conclusion, `A ${verb} in little to no difference compared to P`,
          `${measure}, ${direction}, ${sign}, ${certainty}`);
      }
    }
  }
});

test('the whole interval must be strictly inside the configured MID', () => {
  assert.match(scenario().row.conclusion, /little to no difference/);
  assert.match(scenario({ mid: 0.1 }).row.conclusion, /improves outcomes/);
  assert.match(scenario({ lower: -0.18 }).row.conclusion, /improves outcomes/);
  assert.match(scenario({ estimate: 0.08, lower: 0.04, upper: 0.18 }).row.conclusion, /worsens outcomes/);
});

test('very low or unassessed certainty still takes precedence over a narrow significant interval', () => {
  for (const certainty of ['very-low', 'very low', 'not assessed']) {
    assert.match(scenario({ certainty }).row.conclusion, /^The evidence is very uncertain/);
  }
});

test('significant effects beyond the MID retain the outcome direction', () => {
  assert.equal(scenario({ estimate: -0.4, lower: -0.5, upper: -0.3 }).row.conclusion,
    'A improves outcomes compared to P');
  assert.equal(scenario({ estimate: -0.4, lower: -0.5, upper: -0.3, direction: 'higher' }).row.conclusion,
    'A worsens outcomes compared to P');
});

test('the rendered estimate and interval stay unchanged when wording changes', () => {
  const { row, html } = scenario();
  // R: exp(c(-0.08, -0.12, -0.04)); sprintf('%.2f', ...) = 0.92, 0.89, 0.96.
  assert.ok(Math.abs(row.estimate - 0.923116346386636) < 1e-14);
  assert.ok(Math.abs(row.ci_lower - 0.886920436717157) < 1e-14);
  assert.ok(Math.abs(row.ci_upper - 0.960789439152323) < 1e-14);
  assert.match(html, />0\.92<\/td>/);
  assert.match(html, />0\.89 to 0\.96<\/td>/);
  assert.match(html, /A results in little to no difference compared to P/);
});
