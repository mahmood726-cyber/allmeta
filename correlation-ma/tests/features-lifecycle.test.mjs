import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const app = 'correlation-ma';
const hostSource = readFileSync(new URL('../../shared/alm-features.js', import.meta.url), 'utf8');
const adapterSource = readFileSync(new URL('../alm-features.js', import.meta.url), 'utf8');

function load() {
  const calls = [];
  let revision = 'initial';
  const context = vm.createContext({
    AlmEntryUI: { mount(panel, options) {
      calls.push({ type: 'entry', panel, options });
      return { destroy() { calls.push({ type: 'destroy' }); } };
    } },
    AlmTextUI: { mount(panel, options) {
      calls.push({ type: 'text', panel, options, revision });
      return { regenerate() { calls.push({ type: 'regenerate', revision }); } };
    } },
  });
  vm.runInContext(hostSource, context);
  vm.runInContext(adapterSource, context);
  return { context, calls, change() { revision = 'edited'; } };
}

function closedPanel(harness, key) {
  const host = harness.context.AlmFeatures, spec = host.get(app), panel = {};
  const module = host.moduleFor(key);
  const hooks = module.render(panel, { app, spec, block: spec[key] });
  assert.equal(harness.calls.length, 0, 'a hidden tab must not mount a UI or its analysis listeners');
  return { module, hooks, panel, spec };
}

test('correlation entry mounts only when shown and retains its apply contract', () => {
  const harness = load(), { module, hooks, panel, spec } = closedPanel(harness, 'entry');
  hooks.onShow();
  assert.equal(harness.calls.length, 1);
  assert.equal(harness.calls[0].panel, panel);
  assert.equal(harness.calls[0].options.schema, 'correlation');
  assert.equal(harness.calls[0].options.apply, spec.entry.apply);
  hooks.onShow();
  assert.equal(harness.calls.length, 1, 'reopening entry preserves the existing editor');
  module.destroy(panel);
  assert.equal(harness.calls.at(-1).type, 'destroy');
});

test('correlation report text mounts only when shown and refreshes on reopening', () => {
  const harness = load(), { hooks, panel, spec } = closedPanel(harness, 'text');
  hooks.onShow();
  assert.equal(harness.calls.length, 1);
  assert.equal(harness.calls[0].panel, panel);
  assert.equal(harness.calls[0].options.app, app);
  assert.equal(harness.calls[0].options.text, spec.text);
  assert.equal(harness.calls[0].revision, 'initial');
  harness.change();
  hooks.onShow();
  assert.deepEqual(harness.calls.slice(1), [{ type: 'regenerate', revision: 'edited' }]);
});

for (const key of ['entry', 'text']) {
  test(`PLANTED: an eager ${key} override fails the hidden-panel gate`, () => {
    const harness = load();
    const component = key === 'entry' ? harness.context.AlmEntryUI : harness.context.AlmTextUI;
    harness.context.AlmFeatures.registerModule(key, {
      render(panel, ctx) { return component.mount(panel, ctx.block); },
    });
    assert.throws(() => closedPanel(harness, key), /a hidden tab must not mount/);
  });
}

// Codex verdict on #219 (d7c1734a): with the fixed-effect estimator (A 0.3/40, B 0.4/60) the app and R agree on
// all 10 computed quantities, and neither computes a prediction interval, but Verify in R said
// "10 of 10 computed quantities match R; 2 not computed — FAIL". R: pooled r 0.361600286,
// CI 0.174758436 to 0.523305126, mu_z 0.378725685, SE 0.103142125 (re-run: R 4.6.0, metafor 5.2.1, rma(method='FE') on ZCOR).
test('fixed-effect Verify in R passes: prediction limits are declared not applicable', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const V = require('../../shared/alm-verify-r.js');
  require('../../shared/alm-validate.js');
  const spec = load().context.AlmFeatures.get(app);
  assert.equal(typeof spec.verify.optional, 'function');
  assert.deepEqual(Array.from(spec.verify.optional({ method: 'REML' })), []);
  const notApplicable = Array.from(spec.verify.optional({ method: 'FE' }));
  assert.deepEqual(notApplicable, ['r_pi_lo', 'r_pi_hi']);
  const fit = { mu_z: 0.378725685, se_z: 0.103142125, tau2_z: 0, I2: 0, r: 0.361600286, r_lo: 0.174758436, r_hi: 0.523305126,
    r_pi_lo: null, r_pi_hi: null, k: 2, display: true, controls: true };
  const kind = { k: 'exact', display: 'exact', controls: 'exact' };
  const values = Object.keys(fit).map(key => ({ key, label: key, value: fit[key] }));
  const run = extra => V.evaluate(values, { ...fit }, { kind, tolerance: { default: 1e-9 } },
    { compare: globalThis.AlmValidate.compare, hook: null, ...extra });
  assert.match(V.summaryText(run({})), /2 not computed — FAIL/);
  const res = run({ notApplicable });
  assert.equal(res.passed, true);
  assert.match(V.summaryText(res), /^10 of 10 computed quantities match R; 0 not computed/);
  // A limit computed on one side only is still a failure, even when declared not applicable.
  const oneSided = V.evaluate(values, { ...fit, r_pi_lo: 0.1 }, { kind, tolerance: { default: 1e-9 } },
    { compare: globalThis.AlmValidate.compare, hook: null, notApplicable });
  assert.equal(oneSided.passed, false);
});
