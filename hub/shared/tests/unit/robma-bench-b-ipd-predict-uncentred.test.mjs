// RoBMA 5.0.0 fault-register benchmark, lane B, fault class F1(d): a prediction at a covariate value that does not
// undo the centring of the fitted model.
// IPD-Meta-Pro, window.TreatmentInteraction (dev/modules/02_26_treatment-interactions.js; in the served page, with no
// button calling it): centeredGLMMInteraction() fits  logit p = a + b1 trt + b2 (x - mean_study) + b3 trt (x - mean_study)
// + b4 mean_study, so b1 is the treatment effect at the study-mean covariate. predictTreatmentEffect(result, x) then
// returns b1 + b3 * x with x "assumed centred": a caller who passes an age gets b1 + b3 * age, as if b1 were the
// effect at age 0. The result object does not carry the centring value, so the caller cannot centre x either.
// On the data below (6 trials, 1800 patients, mean age 59.93 in every trial) the function returns log OR 4.029
// (OR 56) for age 60 where the treatment effect at age 60 is 0.452 (OR 1.57).
//
// Independent reference (python 3 + numpy, 24 Dec 2026): logistic regression by Newton-Raphson on the UNCENTRED age,
// y ~ 0 + study + trt + age + trt:age (one intercept per trial); treatment effect at age a = b_trt + a * b_int with its
// delta-method SE:  age 50: -0.14585 (SE 0.16041);  age 60: 0.45165 (SE 0.09797);  age 70: 1.04916 (SE 0.15971).
// (b_trt at age 0 = -3.13336, interaction 0.059750.) The page's model has a random treatment effect, so it is compared
// with a tolerance of 0.05 on the log OR scale; the fault is an error of 3.6.
//
// Decided 26 Dec 2026: the covariate value is on its own scale and is centred at the mean over all patients. When the study
// means differ, the prediction is the patient-weighted average over the studies of the effect at that value.
// Confirmed in R 4.5: glm(y ~ 0 + study + trt * age, binomial) gives -0.146, 0.452 and 1.049 at ages 50, 60 and 70.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('../../../../IPD-Meta-Pro/', import.meta.url));
process.env.IPD_TEST_PAGE = process.env.IPD_TEST_PAGE || path.join(app, 'ipd-meta-pro.html');
const { page } = createRequire(import.meta.url)(path.join(app, 'tests', 'lane-harness.cjs'));
const p = page();
// per trial: age * 10 + outcome, patients in order; treatment alternates 0, 1, 0, 1, ...
const ENC = {"T1":[580,600,750,610,641,601,570,640,670,781,581,601,680,490,491,470,541,680,550,641,571,621,721,761,650,501,500,640,470,710,570,511,630,530,500,531,620,620,750,721,600,580,681,680,600,451,560,530,480,660,500,671,620,641,611,610,651,530,620,470,680,641,741,690,610,520,640,721,751,641,790,500,710,770,580,660,570,680,610,581,610,561,450,611,540,610,561,590,440,641,700,650,510,630,600,501,590,571,690,591,490,580,580,620,591,551,580,681,650,490,731,500,570,631,510,590,560,570,630,601,450,530,610,731,571,610,630,660,480,600,651,570,640,400,660,701,530,630,630,760,550,550,620,590,750,670,691,541,481,660,600,560,620,500,681,560,751,580,700,661,610,621,571,621,640,670,450,530,430,680,501,621,690,581,510,630,811,601,710,561,791,651,540,530,530,591,571,631,570,550,700,690,630,751,521,530,491,691,591,551,631,600,700,591,571,691,600,710,470,610,570,681,611,630,661,571,650,610,580,520,560,430,560,590,560,560,570,561,670,471,730,490,551,731,670,711,630,480,641,690,511,721,590,651,490,631,521,650,520,620,710,611,600,600,621,591,720,670,580,570,601,581,560,520,480,461,700,661,780,650,440,520,680,511,560,631,560,620,520,581,611,540,660,661,680,410,630,761,750,490,380,661,610,700,541,721,610,730,611,390],"T2":[450,530,571,661,560,510,550,651,450,621,621,620,520,590,660,500,550,651,500,701,560,741,650,700,611,480,750,590,710,560,460,681,591,621,560,591,431,681,741,560,630,701,651,621,570,501,571,611,660,581,720,520,651,690,611,580,550,691,501,591,720,491,641,530,510,651,660,440,621,511,611,490,560,540,640,551,651,530,700,580,511,480,501,570,640,620,500,670,581,631,630,670,590,540,560,590,731,601,690,701,541,711,470,670,571,481,450,530,600,631,570,571,560,550,460,451,550,630,590,630,630,610,691,621,520,811,720,640,570,681,631,661,660,661,660,721,831,521,550,691,620,550,600,621,550,581,630,631,521,680,640,690,620,771,720,581,790,650,620,541,690,720,721,651,590,570,681,650,471,511,560,501,570,630,641,631,560,590,570,670,460,420,521,741,550,430,610,721,560,650,670,591,621,661,590,671,691,611,640,640,560,680,640,671,580,480,580,701,520,580,730,711,701,760,521,580,580,550,580,591,581,560,501,521,760,681,511,600,690,390,551,630,481,571,581,671,520,540,700,540,481,651,520,650,440,521,750,671,530,480,641,590,660,661,611,680,531,570,510,530,720,610,670,640,530,650,611,641,700,531,581,610,640,550,630,530,541,501,620,580,610,670,531,691,600,550,541,530,651,641,570,591,490,560,560,540,641,620,500,551],"T3":[800,560,680,640,570,671,700,680,601,631,571,621,520,701,510,601,710,560,630,530,671,580,670,621,570,631,451,450,651,410,681,480,680,520,591,540,610,590,691,601,650,621,471,640,760,680,491,461,520,580,660,490,520,610,491,450,531,671,560,761,550,631,770,681,601,561,700,631,641,491,781,621,610,550,681,550,621,631,521,710,461,570,570,630,650,470,791,550,680,591,610,821,540,520,620,570,691,610,581,430,611,620,610,511,621,610,680,610,620,630,570,651,620,610,661,580,621,600,590,550,550,761,411,610,470,621,541,540,540,711,790,521,591,661,621,580,511,711,570,710,710,751,520,561,690,780,540,550,561,621,650,591,711,480,650,580,600,590,510,700,581,570,551,620,520,581,600,560,621,611,500,460,481,691,561,640,590,481,620,700,710,591,550,591,690,420,621,611,681,680,530,600,661,591,530,530,750,610,490,711,710,600,680,661,630,641,420,591,660,601,620,630,521,560,531,591,690,540,570,571,521,611,490,551,531,720,670,601,540,500,551,380,560,591,740,670,590,441,620,750,470,561,480,610,530,580,550,521,570,750,630,630,590,590,551,480,550,671,720,470,610,521,560,480,511,541,480,670,591,590,761,680,660,830,520,610,560,711,580,581,570,720,641,640,571,600,560,480,410,490,730,671,611,501,440,730,540,640,560,581],"T4":[530,600,611,581,451,590,761,520,621,701,580,520,470,680,450,530,480,931,530,600,661,611,671,531,631,630,660,571,591,651,550,641,631,651,620,721,320,551,460,680,661,500,660,581,531,540,480,570,551,701,600,570,541,610,630,581,580,540,630,580,761,631,751,560,731,580,550,621,591,691,631,680,600,450,691,660,651,530,690,541,450,470,571,621,620,650,571,750,580,621,570,550,550,581,621,561,491,651,620,600,580,701,580,651,490,571,750,591,641,521,530,731,580,670,540,620,620,550,600,540,680,551,580,621,511,630,611,650,600,651,760,620,540,620,540,551,450,711,520,651,620,651,480,561,591,700,511,491,551,751,531,570,580,581,700,520,610,600,691,561,510,601,530,681,600,600,651,531,591,631,700,721,560,520,681,580,650,751,710,601,720,490,590,491,551,640,560,540,600,640,591,641,590,631,630,510,530,580,600,491,660,710,570,521,520,590,601,691,570,601,590,561,650,470,660,591,570,520,540,590,621,661,610,530,710,630,740,620,721,380,581,540,710,640,600,600,651,580,770,720,530,560,430,700,560,571,470,681,510,581,590,591,620,670,491,741,610,500,761,550,610,741,680,530,540,731,590,650,581,530,551,541,550,591,581,531,520,670,741,551,551,591,591,721,470,631,650,641,650,490,550,590,580,550,570,681,471,551,631,561],"T5":[620,540,641,720,761,641,501,681,411,781,490,591,550,551,470,380,540,711,501,531,371,630,660,681,690,591,660,550,590,661,600,600,531,560,521,650,680,630,631,611,650,701,700,510,581,591,631,530,531,751,491,621,610,611,440,631,451,591,541,670,610,701,541,701,491,590,630,551,620,601,660,631,551,521,441,580,600,560,690,410,521,560,491,610,480,561,601,491,580,640,630,681,611,550,780,501,510,580,590,511,520,591,680,710,591,630,630,580,451,681,671,540,640,761,631,661,601,611,590,631,620,760,691,550,581,621,661,730,530,620,591,500,691,560,781,631,661,550,580,640,441,510,690,580,501,630,800,611,590,620,510,580,591,701,581,570,680,581,501,611,611,641,610,580,641,661,601,640,601,390,560,540,640,671,570,641,640,701,590,551,581,601,560,600,500,580,580,541,740,621,530,450,730,620,670,450,600,601,570,601,690,680,580,591,560,500,510,611,580,530,631,651,681,690,480,721,671,510,520,600,640,460,641,541,541,531,630,621,471,551,600,540,600,531,521,661,611,621,570,641,631,720,491,741,601,771,580,651,780,670,560,680,680,490,570,691,641,481,550,620,590,551,590,561,600,641,550,681,720,700,700,720,590,531,571,540,580,531,551,621,590,530,640,650,831,621,461,590,560,671,650,650,611,601,620,551,521,621,561,541],"T6":[511,681,570,571,571,530,720,530,530,691,530,471,520,630,550,601,630,591,690,520,551,520,621,581,651,631,600,621,590,570,600,680,731,641,661,471,571,550,511,671,500,610,660,740,661,611,530,510,711,480,770,520,510,520,701,671,550,490,521,520,530,600,560,650,621,681,740,650,590,611,431,601,590,591,610,671,550,570,511,530,571,540,621,710,741,640,720,571,660,741,531,631,641,531,670,651,591,520,630,731,651,490,520,671,590,550,641,600,560,530,691,640,600,690,440,741,530,661,680,671,650,680,640,621,600,470,550,621,661,730,530,520,631,701,650,531,611,510,661,551,650,560,501,741,590,501,681,490,680,611,641,460,560,531,591,700,540,591,571,611,530,580,520,721,490,491,541,500,481,420,580,580,620,490,571,651,591,610,681,710,501,630,700,450,661,651,600,580,631,611,640,671,581,520,551,560,490,370,531,561,580,551,550,581,630,600,450,601,510,550,691,620,570,530,600,611,570,730,470,590,571,690,691,690,570,641,691,581,621,720,551,560,601,490,521,730,750,710,650,811,730,801,700,701,511,600,611,520,531,641,640,470,550,600,661,440,640,571,751,611,700,681,610,600,590,510,430,610,630,710,550,700,670,501,540,570,551,640,501,770,590,661,531,550,681,701,710,741,571,561,541,521,580,711,550,661,500,700,651,621]};
const rows = Object.entries(ENC).flatMap(([study, a]) => a.map((v, i) => ({ study, trt: i % 2, age: Math.floor(v / 10), y: v % 10 })));
p.sandbox.__d = rows;
const out = JSON.parse(p.run(`(function () { var r = TreatmentInteraction.centeredGLMMInteraction(__d, 'y', 'trt', 'study', 'age', {});
  return JSON.stringify({ r: r, at: [50, 60, 70].map(function (a) { return TreatmentInteraction.predictTreatmentEffect(r, a); }) }); })()`));
const REF = { 50: [-0.14585, 0.16041], 60: [0.45165, 0.09797], 70: [1.04916, 0.15971] };

test('the fitted model is as the reference: effect at the mean age 0.4455 vs 0.4517, interaction 0.05972 vs 0.05975', () => {
  assert.equal(out.r.error, undefined);
  assert.ok(Math.abs(out.r.treatmentEffect.logOR - REF[60][0]) < 0.05, `effect at the study-mean age: ${out.r.treatmentEffect.logOR}`);
  assert.ok(Math.abs(out.r.withinTrialInteraction.estimate - 0.059750) < 0.002, `interaction: ${out.r.withinTrialInteraction.estimate}`);
});

test('predictTreatmentEffect(result, age) is the treatment effect AT that age', () => {
  [50, 60, 70].forEach((age, i) => {
    const got = out.at[i];
    assert.ok(Math.abs(got.predictedEffect - REF[age][0]) < 0.05, `age ${age}: page log OR ${got.predictedEffect} (OR ${got.OR}), reference ${REF[age][0]} (OR ${Math.exp(REF[age][0]).toFixed(2)})`);
  });
});

test('its standard error is smallest near the mean age, where the model is centred', () => {
  const se = out.at.map(a => a.se);
  assert.ok(se[1] < se[0] && se[1] < se[2], `SE at 50, 60, 70: ${se.join(', ')} (reference ${[50, 60, 70].map(a => REF[a][1]).join(', ')})`);
  assert.ok(Math.abs(se[1] - REF[60][1]) < 0.01, `SE at age 60: ${se[1]}, reference ${REF[60][1]}`);
});

test('every standard error matches the reference, not only the one near the mean', () => {
  [50, 60, 70].forEach((age, i) => assert.ok(Math.abs(out.at[i].se - REF[age][1]) < 0.01, `SE at ${age}: ${out.at[i].se}, reference ${REF[age][1]}`));
});

test('with study means that differ, the prediction is centred at the mean over all patients', () => {
  const shift = { T1: -10, T2: -10, T3: 0, T4: 0, T5: 0, T6: 0 };
  p.sandbox.__e = rows.map((r) => ({ ...r, age: r.age + shift[r.study] }));
  const e = JSON.parse(p.run(`(function () { var r = TreatmentInteraction.centeredGLMMInteraction(__e, 'y', 'trt', 'study', 'age', {});
    return JSON.stringify({ r: r, at: TreatmentInteraction.predictTreatmentEffect(r, 60) }); })()`));
  const mean = p.sandbox.__e.reduce((s, r) => s + r.age, 0) / rows.length;
  assert.ok(Math.abs(e.at.covariateReference - mean) < 1e-9);
  const b1 = e.r.treatmentEffect.logOR, b3 = e.r.withinTrialInteraction.estimate;
  const bySt = {}; for (const r of p.sandbox.__e) (bySt[r.study] ||= []).push(r.age);
  const avg = Object.values(bySt).reduce((s, a) => s + a.length * (b1 + b3 * (60 - a.reduce((x, y) => x + y, 0) / a.length)), 0) / rows.length;
  assert.ok(Math.abs(e.at.predictedEffect - avg) < 1e-9, `${e.at.predictedEffect} vs ${avg}`);
});

test('the uncentred one-stage model gives the same answer from its own coefficients, covariance included', () => {
  const g = JSON.parse(p.run(`(function () { var r = OneStageGLMM.fitBinary(__d, 'y', 'trt', 'study', ['age'], { interaction: true, maxIter: 100 });
    return JSON.stringify([50, 60, 70].map(function (a) { return TreatmentInteraction.predictTreatmentEffect(r, a); })); })()`));
  [50, 60, 70].forEach((age, i) => {
    assert.ok(Math.abs(g[i].predictedEffect - REF[age][0]) < 0.05, `age ${age}: ${g[i].predictedEffect}, reference ${REF[age][0]}`);
    assert.ok(Math.abs(g[i].se - REF[age][1]) < 0.01, `SE at ${age}: ${g[i].se}, reference ${REF[age][1]}`);
  });
});

test('a result with an interaction but no treatment effect is refused, not predicted from an effect of 0', () => {
  const r = JSON.parse(p.run(`JSON.stringify(TreatmentInteraction.predictTreatmentEffect({ withinTrialInteraction: { estimate: 0.1, se: 0.02 } }, 60))`));
  assert.match(r.error, /interaction only/);
});
