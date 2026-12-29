// Offline counterpart of ../rbug-b4pkg-mbnma-ranking.spec.mjs. Exercise the page's
// real fitting, resampling and summary rendering with its bundled synthetic sample.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadPage } from '../../../../nma-dose-response-app/tests/p61_page.cjs';

test('M1/M2: bootstrap ranks reverse with direction and exclude the chosen reference', async () => {
  const p = await loadPage(fileURLToPath(new URL('../../../../nma-dose-response-app', import.meta.url)));
  const el = id => p.document.getElementById(id);
  const state = p.ctx.__p61.state;
  el('modelSelect').value = 'log_linear';
  el('targetDose').value = '10';
  el('bootstrapIter').value = '200';
  el('bootstrapSeed').value = '2412';
  p.ctx.setTimeout = fn => { setImmediate(fn); return 0; };

  async function run(higher, reference = '') {
    el('higherBetterToggle').checked = higher;
    el('referenceSelect').value = reference;
    el('parseCsv').click();
    // The minimal DOM does not clear children when innerHTML is assigned.
    el('summaryBody').children.length = 0;
    el('runBootstrap').click();
    for (let i = 0; i < 20000 && state.bootstrap.running; i++) await new Promise(setImmediate);
    assert.equal(state.bootstrap.running, false, 'bootstrap finished');
    assert.match(el('bootstrapStatus').textContent, /^Completed \(\d+\/200 bands, \d+\/200 ranks\)\.$/);
    assert.ok(state.bootstrapResult.validRankIterations > 0, 'complete ranking replicates exist');
    const rows = el('summaryBody').children.slice(-4).map(tr =>
      [...tr.innerHTML.matchAll(/<td>([\s\S]*?)<\/td>/g)].map(m => m[1].replace(/<[^>]*>/g, '').trim()));
    assert.equal(rows.length, 4);
    return Object.fromEntries(rows.map(r => [r[0], { target: Number(r[20]), sucra: r[24], pbest: r[25] }]));
  }
  const pct = s => Number(s.replace('%', ''));
  const hi = await run(true), lo = await run(false), ref = await run(true, 'DrugB');
  const order = ['Placebo', 'DrugC', 'DrugB', 'DrugA'];
  for (let i = 1; i < order.length; i++) {
    const a = order[i - 1], b = order[i];
    assert.ok(hi[a].target < hi[b].target, `${a} target < ${b}`);
    assert.ok(pct(hi[a].sucra) < pct(hi[b].sucra), `${a} SUCRA < ${b}, higher is better`);
    assert.ok(pct(lo[a].sucra) > pct(lo[b].sucra), `${a} SUCRA > ${b}, lower is better`);
  }
  for (const name of order) {
    assert.equal(lo[name].target, hi[name].target, 'direction does not change effects');
    assert.ok(Math.abs(pct(hi[name].sucra) + pct(lo[name].sucra) - 100) < 0.21, 'mirrored ranks');
  }
  assert.ok(pct(hi.DrugA.pbest) > 50);
  assert.ok(pct(hi.Placebo.sucra) < 1);
  assert.ok(Math.abs(order.reduce((sum, name) => sum + pct(hi[name].pbest), 0) - 100) < 0.41);
  assert.ok(pct(lo.Placebo.sucra) > 99 && pct(lo.Placebo.pbest) > 95);
  assert.equal(ref.DrugB.sucra, '-');
  assert.equal(ref.DrugB.pbest, '-');
  assert.ok(ref.DrugA.target > 0 && ref.Placebo.target < ref.DrugC.target);
  assert.ok(pct(ref.DrugA.sucra) > pct(ref.DrugC.sucra));
  assert.ok(pct(ref.DrugC.sucra) > pct(ref.Placebo.sucra));
  assert.deepEqual(p.consoleErrors, []);
});
