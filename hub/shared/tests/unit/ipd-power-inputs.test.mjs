// IPD-Meta-Pro power calculators: the page's own normal quantile (no stand-in), both rejection regions of a two-sided test,
// refusal of blank or impossible inputs, and Power Monitor with one study.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const read = (p) => readFileSync(new URL('../../../../' + p, import.meta.url), 'utf8');
const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const block = (src, start) => { const at = src.indexOf(start); assert.ok(at >= 0, start); let i = src.indexOf('{', src.indexOf(start.endsWith('{') ? '{' : ')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; } return src.slice(at, i + 1); };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a}, R ${b}`);
// qnorm of R 4.5.1
const QNORM = [[0.975, 1.959963984540054], [0.025, -1.959963984540054], [0.8, 0.8416212335729143], [0.95, 1.6448536269514722], [0.5, 0], [0.999, 3.090232306167813], [1e-10, -6.361340902404056], [0.6, 0.2533471031357997]];
for (const [math, power] of [['IPD-Meta-Pro/ipd-meta-pro.html', 'IPD-Meta-Pro/ipd-meta-pro.html'], ['IPD-Meta-Pro/dev/modules/02_01_math-utils.js', 'IPD-Meta-Pro/dev/modules/02_20_virtual-scroller.js']]) {
  const src = read(math), at = src.indexOf('normQuantile: function(p)');
  const quantile = vm.runInNewContext('(' + src.slice(src.indexOf('function(p)', at), at) + block(src.slice(at + 'normQuantile: '.length), 'function(p)') + ')', { Math, isNaN });
  const load = (values) => { const els = {}, notes = [], ctx = { Math, Number, Object, Array, isNaN, parseFloat, parseInt, console, AlmTail, notes, MathUtils: { normQuantile: quantile },
    document: { getElementById: (id) => (els[id] ??= { value: values[id] ?? '', innerHTML: 'OLD' }) }, showNotification: (m) => notes.push(m) };
    vm.createContext(ctx); const p = read(power);
    vm.runInContext([block(p, 'function wholeNumberIn(id)'), block(p, 'function calculateSampleSize()'), block(p, 'function calculatePower()'), block(p, 'function runPowerCalculation(type)'), block(p, 'const IPDPowerCalculator = {') + '; this.C = IPDPowerCalculator;'].join('\n'), ctx); return { ctx, els, notes }; };
  test(`${math}: normQuantile is R's qnorm`, () => { for (const [p, q] of QNORM) near(quantile(p), q, 1e-14 * Math.max(1, Math.abs(q)) * 5, 'p = ' + p); });
  test(`${power}: Power Calculator with the page's own quantile; both rejection regions of a two-sided test`, () => {
    const shown = (o) => { const { ctx, els } = load({ pwrEffect: '0', pwrStudies: '10', pwrN: '200', pwrTau2: '0.1', pwrAlpha: '0.05', pwrTest: 'two-sided', ...o }); vm.runInContext('calculatePower()', ctx); return els.powerResult.innerHTML; };
    const pc = (h) => Number(/([\d.]+)%/.exec(h)[1]);
    assert.equal(pc(shown({})), 5);                                  // no effect: the type I error (was 2.5%)
    assert.equal(pc(shown({ pwrTest: 'one-sided' })), 5);
    assert.equal(pc(shown({ pwrEffect: '-0.5' })), 99.5);
    assert.equal(pc(shown({ pwrEffect: '0.05' })), 7.4);             // z = 0.4564: pnorm(z - 1.96) + pnorm(-z - 1.96) = 0.07424
    for (const bad of [{ pwrEffect: '' }, { pwrTau2: '-0.1' }, { pwrTau2: '' }, { pwrStudies: '0' }, { pwrN: '' }, { pwrAlpha: '2' }]) { const h = shown(bad); assert.match(h, /Not computed/, JSON.stringify(bad)); assert.doesNotMatch(h, /NaN|%/); }
  });
  test(`${power}: Power & Sample Size: both regions, blank and impossible inputs refused, old result cleared`, () => {
    const { ctx } = load({}); near(ctx.C.calculatePower({ effectSize: 0, tau2: 0.05, numStudies: 10 }).power, 0.05, 1e-6, 'type I error');
    const good = { pwrEffectSize2: '0.3', pwrTau22: '0.05', pwrNumStudies: '10', pwrAvgN2: '200' };
    for (const bad of [{ pwrEffectSize2: '' }, { pwrTau22: '-0.2' }, { pwrNumStudies: '0' }, { pwrAvgN2: '' }]) { const l = load({ ...good, ...bad }); vm.runInContext("runPowerCalculation('power')", l.ctx); assert.equal(l.els.powerResults.innerHTML, ''); assert.match(l.notes[0], /^Not computed/); }
    const l = load(good); vm.runInContext("runPowerCalculation('power')", l.ctx); assert.match(l.els.powerResults.innerHTML, /Power Analysis Results/);
  });
  test(`${power}: a count typed as 1e3 is a thousand, 1.5 is refused, and an endless number of studies is not shown`, () => {
    const run = (o, call = 'calculatePower()') => { const l = load({ pwrEffect: '-0.5', pwrStudies: '10', pwrN: '1000', pwrTau2: '0.1', pwrAlpha: '0.05', pwrTest: 'two-sided', ...o }); vm.runInContext(call, l.ctx); return l; };
    assert.equal(run({ pwrN: '1e3' }).els.powerResult.innerHTML, run({}).els.powerResult.innerHTML);   // it was read as 1 patient: 12.2% for 99.8%
    for (const bad of [{ pwrN: '1.5' }, { pwrStudies: '2.5' }]) assert.match(run(bad).els.powerResult.innerHTML, /Not computed: .* whole number/);
    const studies = { pwrEffectSize: '0.3', pwrTau2: '0.05', pwrAvgN: '200', pwrEvents: '50', pwrPower: '0.8', pwrOutcome: 'binary' }, call = "runPowerCalculation('studies')";
    assert.equal(run({ ...studies, pwrEvents: '5e1', pwrAvgN: '2e2' }, call).els.powerResults.innerHTML, run(studies, call).els.powerResults.innerHTML);
    for (const type of ['mde', 'studies', 'power']) assert.match(run({ ...studies, pwrEffectSize2: '0.3', pwrTau22: '0.05', pwrTau23: '0.05', pwrNumStudies: '1.5', pwrNumStudies3: '1.5', pwrEvents: '1.5', pwrEvents3: '50', pwrPower3: '0.8', pwrAvgN2: '200' }, `runPowerCalculation('${type}')`).notes[0], /^Not computed: .* whole number/, type);
    assert.match(run({ ssDesiredPower: '0.8', ssEffect: '1e-200', ssTau2: '0.1', ssWithinVar: '0.05' }, 'calculateSampleSize()').els.sampleSizeResult.innerHTML, /Not computed/);
  });
  if (power.endsWith('.html')) test(`${power}: Power Monitor needs two studies (one gave NaN, shown as 0.0%)`, () => {
    const ctx = { Math, Number, Array, AlmTail, IPD_STUDY_MEASURES: {}, ipdConfiguredStudyEstimates: () => ({ estimates: [{ effect: 0.4, se: 0.1 }] }) }; vm.createContext(ctx);
    vm.runInContext(block(read(power), 'const PowerMonitor = {') + '; this.P = PowerMonitor;', ctx);
    const r = ctx.P.calculateCurrentPower([{}, {}], {}); assert.equal(r.refused, true); assert.match(r.message, /at least two studies/);
  });
}
