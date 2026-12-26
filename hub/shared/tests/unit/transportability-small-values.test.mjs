// transportability: fixed decimals removed small numbers. A slope per unit of a modifier in the thousands was shown as
// "-0.0000", a mean modifier of 0.054 (baseline risk as a proportion) as "0.1", outside the trials' own range.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const page = () => loadPage('transportability/index.html', { shared: ['shared/ma-core.js', 'shared/transportability-v1.js', 'transportability/page-plot.js'], pick: s => /AlmTransport\.transport/.test(s) });
function show(data, target) {
  const p = page(); p.el('f-data').value = data; p.el('f-target').value = target; p.fire('btn-run');
  return { t: text(p.el('result').innerHTML), r: p.ctx.__lastTransport };
}
const near = (shown, full) => assert.ok(Math.abs(Number(shown) - full) <= 0.005 * Math.abs(full), `${shown} shown for ${full}`);

test('modifier in the thousands: the slope is not shown as zero', () => {
  const { t, r } = show('A,-0.10,.05,1000\nB,-0.15,.05,2500\nC,-0.22,.06,4000\nD,-0.28,.05,6000', '3000');
  near(/slope \(per unit modifier\) (\S+) \(p/.exec(t)[1], r.slope.est);
  assert.match(t, /modifier \(3323\.3\)/);
});

test('modifier as a proportion: the mean modifier is not rounded out of the trials\' range', () => {
  const { t, r } = show('A,-0.10,.05,0.02\nB,-0.22,.05,0.04\nC,-0.35,.06,0.07\nD,-0.41,.05,0.09', '0.03');
  near(/weighted mean modifier \((\S+)\)/.exec(t)[1], r.trialMean);
});

test('small effects: estimate, limits, shift and sensitivity keep their digits', () => {
  const { t, r } = show('A,-0.0010,.0002,10\nB,-0.0015,.0002,20\nC,-0.0022,.0002,40\nD,-0.0028,.0002,60', '30');
  near(/= 30 (\S+) 95% CI/.exec(t)[1], r.transported.est);
  near(/95% CI (\S+) to/.exec(t)[1], r.transported.ciLo);
  near(/shift \(modifier effect\) \+?(\S+)/.exec(t)[1], r.shift);
  near(/unmeasured shift of (\S+)/.exec(t)[1], r.sensitivity.biasToNull);
});

test('ordinary values and exact zeros are shown as before', () => {
  const { t } = show('S1,-12.4,0.6,37.9\nS2,-10.3,0.9,38.0\nS3,-17.8,0.7,38.0\nS4,-5.4,0.5,38.3\nS5,-4.2,0.6,32.9\nS6,-3.0,0.7,33.5\nS7,-2.1,1.0,30.5\nS8,-15.0,1.1,41.0', '31');
  assert.match(t, /= 31 -1\.738 95% CI -8\.118 to 4\.642/);
  assert.match(t, /\(36\.3\) -8\.755 \[-12\.134, -5\.376\]/);
  assert.match(t, /\+7\.017/); assert.match(t, /-1\.3349 \(p=0\.019\)/); assert.match(t, /14\.6420/);
  assert.match(show('A,1,.2,3\nB,2,.2,4\nC,2.5,.3,5', '4').t, /τ² 0\.0000 /);
});
