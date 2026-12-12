// Sample size / events for a group-sequential design (gsDesign n.fix -> n.I, en), checked against R.
// Reference: sample-size-fixture.json, written by sample-size-reference.R (base R + mvtnorm, exact multivariate-normal
// integrals; independent of the page's Jennison-Turnbull grid). gsDesign itself: sample-size-gsdesign-check.R (desktop R).
// Run: node --test gsdesign/tests/sample-size.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../..');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'sample-size-fixture.json'), 'utf8'));
const S = () => require(path.join(ROOT, 'shared/gsd-sample-size.js'));
const G = () => require(path.join(ROOT, 'shared/gsdesign.js'));

// Tolerances. n.fix is closed form: 1e-9 relative. Boundaries: 1e-6 absolute (the page integrates on gsDesign's
// r = 18 grid, the reference integrates exactly). Sample sizes: 1e-6 relative (0.0003 subjects at N = 300),
// i.e. the grid error of the boundary/power integrals carried into the sample-size root.
const TOL_NFIX_REL = 1e-9, TOL_B = 1e-6, TOL_N_REL = 1e-6;

function pageOpts(inp) {
  return {
    alpha: inp.alpha, beta: inp.beta, infoFracs: inp.timing, spend: inp.spend, param: inp.param,
    twoSided: inp.sided === 2, futility: inp.testType === 4 ? 'betaspend' : 'none',
    futSpend: inp.fut, futParam: inp.fparam, binding: false,
  };
}
function endpoint(inp) {
  return { type: inp.endpoint, ratio: inp.ratio, delta1: inp.delta1, sd: inp.sd, sd2: inp.sd2, p1: inp.p1, p2: inp.p2, hr: inp.hr };
}
function close(got, exp, tol, what) {
  assert.ok(Number.isFinite(got) && Math.abs(got - exp) <= tol, `${what}: page ${got} vs R ${exp} (|diff| ${Math.abs(got - exp)} > ${tol})`);
  return Math.abs(got - exp);
}

for (const sc of FIX.scenarios) {
  test(`${sc.name}: n.fix, n.I, max and expected N and boundaries match the R reference`, () => {
    const r = S().size(pageOpts(sc.input), endpoint(sc.input));
    assert.equal(r.testType, sc.input.testType);
    close(r.nFix, sc.nfix, TOL_NFIX_REL * sc.nfix, 'n.fix');
    assert.equal(r.nI.length, sc.nI.length);
    sc.nI.forEach((n, k) => close(r.nI[k], n, TOL_N_REL * n, `n.I[${k + 1}]`));
    close(r.nMax, sc.nI[sc.nI.length - 1], TOL_N_REL * sc.nI[sc.nI.length - 1], 'max N');
    sc.en.forEach((n, j) => close(r.en[j], n, TOL_N_REL * n, `E[N] under ${j ? 'H1' : 'H0'}`));
    sc.upper.forEach((b, k) => close(r.design.upper.bound[k], b, TOL_B, `efficacy bound ${k + 1}`));
    if (sc.lower) sc.lower.forEach((a, k) => close(r.design.lower.bound[k], a, TOL_B, `lower bound ${k + 1}`));
    if (r.perArm) r.perArm.forEach((arms, k) => {
      close(arms[0] + arms[1], r.nI[k], 1e-9 * r.nI[k], 'arms add up');
      close(arms[1] / arms[0], sc.input.ratio, 1e-12, 'arm ratio');
    });
  });
}

test('the page default (n.fix = 1, relative information) is unchanged by the n.fix pass-through', () => {
  const o = { alpha: 0.025, infoFracs: [0.25, 0.5, 0.75, 1], spend: 'hsd', param: -4, futility: 'betaspend', futSpend: 'hsd', futParam: -2, beta: 0.1 };
  const a = G().boundaries(o), b = G().boundaries(Object.assign({}, o, { nFix: 1 }));
  assert.deepEqual(a.map(r => [r.z_eff, r.z_fut, r.infoRatio]), b.map(r => [r.z_eff, r.z_fut, r.infoRatio]));
  assert.equal(a.design.nFix, 1);
});

test('inputs that cannot be sized are refused, never returned as numbers', () => {
  const o = { alpha: 0.025, beta: 0.1, infoFracs: [0.5, 1], spend: 'obf' };
  const bad = [
    { type: 'binary', p1: 0.2, p2: 0.2, ratio: 1 },
    { type: 'binary', p1: 0, p2: 0.2, ratio: 1 },
    { type: 'binary', p1: 0.3, p2: 1, ratio: 1 },
    { type: 'means', delta1: 0, sd: 1, ratio: 1 },
    { type: 'means', delta1: 1, sd: -1, ratio: 1 },
    { type: 'means', delta1: 1, sd: 1, ratio: 0 },
    { type: 'survival', hr: 1, ratio: 1 },
    { type: 'survival', hr: -0.5, ratio: 1 },
    { type: 'survival', hr: NaN, ratio: 1 },
    { type: 'counts', ratio: 1 },
  ];
  const mod = S();
  for (const e of bad) assert.throws(() => mod.size(o, e), err => err instanceof Error && !/Cannot find module/.test(err.message), JSON.stringify(e));
});

test('the gsdesign page shows the sample-size panel and sizes the displayed design', async () => {
  const { open } = require('./page-harness.cjs');
  const p = open();
  const ctx = p.context;
  assert.ok(ctx.AlmGSDSampleSize, 'the page does not load shared/gsd-sample-size.js');
  assert.ok(ctx.AlmGSDSampleSizePanel, 'the page does not load gsdesign/sample-size.js');
  assert.ok(p.els['ss-mount'], 'the page has no sample-size mount');
  // Design: the fixture's survival scenario entered on the page.
  const sc = FIX.scenarios.find(s => s.name === 'survival_hsd_k3_t4');
  await p.set('K', '3'); await p.set('timing', '0.4, 0.7, 1'); await p.set('spend', 'hsd'); await p.set('param', '-4');
  await p.set('fut', 'hsd'); await p.set('fparam', '-2'); await p.set('bind', '0'); await p.set('power', '0.9');
  await p.set('alpha', '0.025');
  await p.els.run.click();
  const r = ctx.AlmGSDSampleSizePanel.compute({ type: 'survival', hr: 0.7, ratio: 1 });
  close(r.nMax, sc.nI[2], TOL_N_REL * sc.nI[2], 'page max events');
  const txt = p.els['ss-mount'].textContent;
  assert.match(txt, /355\.07/, 'the panel does not show the maximum number of events');
  assert.match(txt, /\b356\b/, 'the panel does not show the rounded-up maximum');
  // A new design withdraws the earlier sample size.
  await p.set('K', '2'); await p.set('timing', ''); await p.els.run.click();
  assert.doesNotMatch(p.els['ss-mount'].textContent, /355\.07/);
});

// Codex and agy reviews of #863
test('a single look is the fixed design', () => {
  for (const two of [true, false]) {
    const r = S().size({ alpha: two ? 0.05 : 0.025, beta: 0.1, infoFracs: [1], spend: 'obf', twoSided: two }, { type: 'means', delta1: 0.3, sd: 1, ratio: 1 });
    close(r.nFix, 466.9966, 1e-4, 'n.fix'); close(r.nMax, r.nFix, 1e-9 * r.nFix, 'max N');
  }
});
test('the inflation does not depend on the size of n.fix', () => {
  for (const [o, K] of [
    [{ alpha: 0.025, beta: 0.1, infoFracs: [0.4, 0.7, 1], spend: 'hsd', param: -4, futility: 'betaspend', futSpend: 'hsd', futParam: -2, binding: false }, 3],
    [{ alpha: 0.025, beta: 0.1, infoFracs: [0.5, 1], spend: 'obf' }, 2]]) {
    const want = S().size(o, { type: 'means', delta1: 0.3, sd: 1, ratio: 1 });
    for (const [delta1, sd] of [[10, 0.05], [100, 0.05], [1e-4, 1]]) {
      const r = S().size(o, { type: 'means', delta1, sd, ratio: 1 });
      close(r.inflation, want.inflation, 1e-9, 'inflation'); close(r.nI[K - 1] / r.nFix, want.inflation, 1e-9, 'max N / n.fix');
      close(r.en[0] / r.nFix, want.en[0] / want.nFix, 1e-9, 'E[N] / n.fix');
    }
  }
});

// Numbers below: R 4.6.0, gsDesign 4.0.0.
test('binding futility (test.type 3) with 3:1 allocation matches gsDesign', () => {
  // nf <- nEvents(hr=.7, alpha=.025, beta=.1, ratio=3)
  // gsDesign(k=3, test.type=3, alpha=.025, beta=.1, timing=c(.4,.7,1), n.fix=nf, sfu=sfHSD, sfupar=-4, sfl=sfHSD, sflpar=-2)
  const r = S().size({ alpha: 0.025, beta: 0.1, infoFracs: [0.4, 0.7, 1], spend: 'hsd', param: -4, futility: 'betaspend', futSpend: 'hsd', futParam: -2, binding: true },
    { type: 'survival', hr: 0.7, ratio: 3 });
  assert.equal(r.testType, 3);
  close(r.nFix, 440.503885285, 1e-8, 'n.fix');
  [185.239223119, 324.168640459, 463.098057798].forEach((n, k) => close(r.nI[k], n, 1e-5 * n, `n.I[${k + 1}]`));
  [271.911756583, 338.666530924].forEach((n, j) => close(r.en[j], n, 1e-5 * n, `E[N] ${j}`));
  [2.90371323820, 2.50113029090, 1.96465060667].forEach((b, k) => close(r.design.upper.bound[k], b, 1e-5, `upper ${k + 1}`));
  [0.0310869537022, 1.0185781937449, 1.9646506066661].forEach((b, k) => close(r.design.lower.bound[k], b, 1e-5, `lower ${k + 1}`));
});

function panel(p) {
  const all = e => [e, ...e.children.flatMap(all)], els = () => all(p.els['ss-mount']);
  return {
    text: () => p.els['ss-mount'].textContent,
    size: () => els().find(e => e.tagName === 'button').click(),
    set: async (label, v) => { const i = els().find(e => e.tagName === 'input' && (e.attrs['aria-label'] || '').startsWith(label)); i.value = v; await i.fire('input'); },
    cells: () => els().filter(e => e.tagName === 'td').map(e => e.textContent),
  };
}
test('the panel puts each number under its own heading, and withdraws it when an input changes', async () => {
  const p = require('./page-harness.cjs').open(), s = panel(p);
  await p.set('K', '2'); await p.els.run.click();
  await s.set('Allocation ratio', '2');
  await s.size();   // sd2 left blank = the control SD
  const r = p.context.AlmGSDSampleSizePanel.current();
  assert.deepEqual(s.cells().slice(0, 6), ['1', '0.500', r.nI[0].toFixed(2), String(Math.ceil(r.nI[0])), r.perArm[0][0].toFixed(2), r.perArm[0][1].toFixed(2)]);
  assert.notEqual(Math.ceil(r.nI[0]), Math.floor(r.nI[0]));
  assert.ok(s.text().includes(`${r.en[0].toFixed(1)} under H0 and ${r.en[1].toFixed(1)} under H1`), s.text());
  await s.set('SD, control', '2');
  assert.equal(s.cells().length, 0, 'a sample size for the earlier inputs is still shown');
});
test('"Compute boundaries" clears a message asking for it', async () => {
  const p = require('./page-harness.cjs').open(), s = panel(p);
  await p.set('K', '99'); await p.els.run.click(); await s.size();
  assert.match(s.text(), /Compute boundaries first/);
  await p.set('K', '3'); await p.els.run.click();
  assert.doesNotMatch(s.text(), /Compute boundaries first/, 'still asks for boundaries that are on screen');
  await s.size(); await p.set('K', '2');
  await s.set('SD, control', '2');
  assert.match(s.text(), /press Compute boundaries to size/);
  await p.els.run.click();
  assert.doesNotMatch(s.text(), /press Compute boundaries to size/);
  assert.match(s.text(), /press Size this design/i);
});
