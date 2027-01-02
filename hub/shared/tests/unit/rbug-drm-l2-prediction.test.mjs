// dosresmeta 2.2.0 fault register, lane l2, topic Prediction (I016-I020, I074-I077, I136-I146).
// The dose-response-ma page and shared/dose-response.js do not show these specific faults on the tested inputs.
// Each test names the register row and what dosresmeta does (reproduced in webR, R 4.5.1, dosresmeta 2.2.0).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dosePage } from './helpers/rbug-drm-dose-page.mjs';

const require = createRequire(import.meta.url);
const DR = require('../../../../shared/dose-response.js');
globalThis.AlmDoseResponse = DR;
const FP = require('../../../../dose-response-ma/fracpol.js');
const page = dosePage();
const rows = page.exampleRows;
const studies = (() => {
  const by = new Map();
  for (const line of rows) { const p = line.split(',').map(s => s.trim()); if (!by.has(p[0])) by.set(p[0], { id: p[0], rows: [] });
    by.get(p[0]).rows.push({ dose: +p[1], cases: +p[2], n: +p[3], logrr: +p[4], se: p[5] === '' ? null : +p[5], type: p[6] }); }
  return [...by.values()];
})();
const shifted = rows.map(line => { const p = line.split(','); p[1] = ' ' + (+p[1] + 5); return p.join(','); }); // lowest dose 5, not 0
const close = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} against ${b}`);

// I016: dosresmeta recomputes the fractional polynomial shift and scale from newdata, so the same model gave
// log RR -0.13 at dose 60 on a coarse grid and +0.31 on a fine grid.
test('I016: a fractional polynomial prediction does not depend on which other doses are requested', () => {
  const grids = { coarse: [0, 20, 40, 60, 80], fine: Array.from({ length: 161 }, (_, i) => i * 0.5), single: [60], reversed: [80, 60, 40, 20, 5], outside: [60, 150, 0.001] };
  for (const [shift, scale] of [[undefined, undefined], [1, 10], [0.5, 100], [5, 2]])
    for (const powers of [[-2], [0], [0.5], [1], [3], [0, 0], [1, 1], [-2, -2], [0.5, 0.5], [0, 1], [-0.5, 3], [1, 2]]) {
      const fit = FP.fit(studies, powers, { shift, scale, method: 'fixed' });
      assert.ok(fit.ok, `FP(${powers}) shift ${shift}: ${fit.error}`);
      const at60 = Object.entries(grids).map(([name, grid]) => {
        const out = fit.predict(grid, 10);
        out.forEach((p, i) => assert.equal(p.dose, grid[i], `${name}: predictions come back in the order asked`));
        return out.find(p => p.dose === 60);
      });
      for (const p of at60) { assert.equal(p.logRR, at60[0].logRR); assert.equal(p.se, at60[0].se); }
      // by hand: x = (dose + shift) / scale, terms x^p (log x for 0; x^p log x for a repeated power), measured from the reference
      const term = (d, j) => { const z = (d + fit.shift) / fit.scale, f = p => (p === 0 ? Math.log(z) : z ** p); return j === 1 && powers[0] === powers[1] ? f(powers[1]) * Math.log(z) : f(powers[j]); };
      const x = powers.map((_, j) => term(60, j) - term(10, j));
      const byHand = x.reduce((s, v, j) => s + v * fit.coef[j], 0);
      const se = Math.sqrt(x.reduce((s, v, j) => s + x.reduce((t, w, l) => t + v * w * fit.vcov[j][l], 0), 0));
      close(at60[0].logRR, byHand, 1e-12 * (1 + Math.abs(byHand)), `FP(${powers}) log RR at 60 against 10`);
      close(at60[0].se, se, 1e-12 * (1 + se), `FP(${powers}) SE at 60 against 10`);
    }
});

// I136: dosresmeta drops a typed shift and scale when scaling = FALSE. Here a typed pair is the one used.
test('I136: a typed shift and scale are the ones used and reported', () => {
  const fit = FP.fit(studies, [0, 1], { shift: 5, scale: 2, method: 'fixed' });
  assert.equal(fit.shift, 5); assert.equal(fit.scale, 2);
  const blank = FP.fit(studies, [0, 1], { method: 'fixed' });
  assert.equal(blank.shift, 0.1); assert.equal(blank.scale, 10); // dosresmeta's default for these doses (lowest dose 0)
});

// I074: fracpol(60, p = c(.5, .5)) fails in dosresmeta ("attempt to set 'colnames'..."); I138: all-zero doses give an infinite shift.
test('I074, I138: one dose can be predicted; doses with no variation are refused in words', () => {
  const fit = FP.fit(studies, [0.5, 0.5], { method: 'fixed' });
  assert.equal(fit.predict([60], 10).length, 1);
  assert.throws(() => DR.fpScaling([0, 0, 0]), /at least two different doses/);
  assert.throws(() => DR.fpScaling([-1, 2], 0.5), /must be greater than 0/);
});

// I017: dosresmeta takes the first row as the reference, whatever its dose. The page takes the lowest dose in the data.
test('I017: a blank reference dose is the lowest dose in the data, whatever the row order', () => {
  const reversed = shifted.slice().reverse();
  const interleaved = shifted.slice().sort((a, b) => +b.split(',')[1] - +a.split(',')[1]); // studies interleaved, highest dose first
  for (const shape of ['linear', 'quadratic', 'spline3']) for (const method of ['REML', 'FE', 'PM', 'DL']) {
    if (shape !== 'linear' && (method === 'PM' || method === 'DL')) continue;
    const base = page.run({ data: shifted.join('\n'), shape, method, pdoses: '20, 5, 10, 60' });
    assert.equal(base.last.referenceDose, 5, `${shape} ${method}`);
    assert.equal(base.last.predictions[1].logRR, 0, 'the lowest dose against itself');
    for (const data of [reversed, interleaved]) {
      const r = page.run({ data: data.join('\n'), shape, method, pdoses: '20, 5, 10, 60' });
      assert.equal(r.last.referenceDose, 5);
      r.last.predictions.forEach((p, i) => { assert.equal(p.dose, [20, 5, 10, 60][i]); // the order of the studies changes the last digits of an iterative fit (seen: 3e-9 on an SE of 0.9)
        close(p.logRR, base.last.predictions[i].logRR, 1e-6 * (1 + base.last.predictions[i].se), `${shape} ${method} dose ${p.dose}`); close(p.se, base.last.predictions[i].se, 1e-6 * (1 + base.last.predictions[i].se), 'se'); });
    }
  }
});

// I019, I075: in dosresmeta xref must equal a requested dose exactly ("subscript out of bounds" for 3 on 0, 5, 10 and for
// 0.3 on seq(0, 1, .1)) and is compared with the first model column. I020: order = TRUE sorts by the first model column.
test('I019, I020, I075: a typed reference that is not a data dose, or 0.1 + 0.2, works; predictions stay matched to their doses', () => {
  for (const method of ['REML', 'FE', 'PM', 'DL']) {
    const slopeRun = page.run({ data: shifted.join('\n'), method, xref: '0', pdoses: '1' });
    const slope = slopeRun.last.beta[0], se = Math.sqrt(slopeRun.last.cov[0][0]);
    for (const xref of [3, 0, 0.1 + 0.2, 12.5, -4, 1000]) {
      const r = page.run({ data: shifted.join('\n'), method, xref: String(xref), pdoses: '20, 0.3, 10' });
      assert.equal(r.last.referenceDose, xref);
      r.last.predictions.forEach((p, i) => { const d = [20, 0.3, 10][i]; assert.equal(p.dose, d);
        close(p.logRR, (d - xref) * slope, 1e-12 * (1 + Math.abs((d - xref) * slope)), `${method} reference ${xref} dose ${d}`);
        close(p.se, Math.abs(d - xref) * se, 1e-12 * (1 + Math.abs(d - xref) * se), 'se'); });
    }
  }
  // quadratic: the reference enters every dose term (dosresmeta compared xref = 9 with dose^2 and silently used dose 3)
  const q = page.run({ data: rows.join('\n'), shape: 'quadratic', method: 'FE', xref: '9', pdoses: '20, 3, 0' });
  q.last.predictions.forEach(p => close(p.logRR, (p.dose - 9) * q.last.beta[0] + (p.dose ** 2 - 81) * q.last.beta[1], 1e-12, `quadratic reference 9, dose ${p.dose}`));
});

test('reference dose 0 is not read as blank (Paule-Mandel / DerSimonian-Laird predictor included)', () => {
  for (const method of ['REML', 'PM', 'DL']) {
    const zero = page.run({ data: shifted.join('\n'), method, xref: '0', pdoses: '20' }), blank = page.run({ data: shifted.join('\n'), method, pdoses: '20' });
    assert.equal(zero.last.referenceDose, 0); assert.equal(blank.last.referenceDose, 5);
    close(zero.last.predictions[0].logRR, 20 * zero.last.beta[0], 1e-14, `${method} reference 0`);
    close(blank.last.predictions[0].logRR, 15 * blank.last.beta[0], 1e-14, `${method} blank reference`);
  }
});

// I018, I069, I077, I139, I140: predict(delta = ) counts units of the transformed variable. The page has no delta;
// it gives a "per unit of dose" figure only for a linear curve without a covariate, where it is the slope itself.
test('I018: "per unit of dose" is shown only for a linear curve without a covariate', () => {
  const lin = page.run({ method: 'FE' });
  assert.match(lin.headline, /log RR per unit of dose/);
  const m = lin.headline.match(/RR per unit = ([\d.]+)/);
  close(+m[1], Math.exp(lin.last.beta[0]), 5e-5, 'RR per unit is exp(slope)');
  const mod = rows.map(l => l + ', ' + (1 + (+l.split(',')[0] * 7) % 5));
  for (const o of [{ shape: 'quadratic' }, { shape: 'spline3' }, { shape: 'spline4', proc: '1stage', method: 'FE' }, { data: mod.join('\n'), mod: true }])
    assert.doesNotMatch(page.run(o).headline, /per unit/, JSON.stringify(o).slice(0, 40));
});

// I143 (rows with missing doses dropped silently), I144 (one row of newdata is always 0), I141 (ci.level not validated: fixed at 95% here)
test('I143, I144: a blank or non-numeric dose to report is refused; one dose is predicted against the reference', () => {
  assert.match(page.run({ pdoses: '5,,10' }).messages, /Doses to report, entry 2: a number is required/);
  assert.match(page.run({ pdoses: '5, NA, 10' }).messages, /Doses to report, entry 2: enter a finite number/);
  const one = page.run({ method: 'FE', pdoses: '10' });
  assert.equal(one.last.predictions.length, 1);
  close(one.last.predictions[0].logRR, 10 * one.last.beta[0], 1e-15, 'dose 10 against the lowest dose 0');
  assert.match(page.run({ pdoses: '500' }).messages, /outside the observed range/);
});
