// Egger's test when every study has the same SE: the precision column is constant, so the regression has no
// slope and no test exists (R 4.6.0 metafor::regtest(y, sei = rep(.15, 7), model = "lm"): "Model matrix no longer
// of full rank ... Cannot fit model"). Rounding in 1/0.15 left a 1e-17 spread, so shared/egger.js reported
// "p = 1.000, intercept 0.403 (SE 40014345)" - read on the reporting-bias page and the GRADE integrity panel as
// "no funnel asymmetry" - and the workbench tile printed its own t and intercept.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const E = createRequire(import.meta.url)(path.join(ROOT, 'shared/egger.js'));
const ys = (k) => Array.from({ length: k }, (_, i) => Math.round(Math.sin(i * 7) * 3000) / 10000);

test('shared egger: equal SEs give no test (null), for SEs whose reciprocal rounds', () => {
  for (const se of [0.07, 0.1, 0.15, 0.17, 0.2, 0.3]) for (const k of [3, 5, 7, 10, 11]) {
    assert.equal(E.eggerTest(ys(k).map((y) => ({ y, se }))), null, 'se ' + se + ' k ' + k);
  }
});

test('shared egger: unchanged where R fits it (R: lm(I(y/s) ~ I(1/s)), intercept -3.1758, p 0.0013)', () => {
  const r = E.eggerTest([[-.42, .18], [-.31, .2], [-.55, .25], [-.18, .15], [-.62, .3], [-.27, .17], [-.1, .12]].map(([y, se]) => ({ y, se })));
  assert.ok(Math.abs(r.intercept + 3.1758) < 1e-4 && Math.abs(r.p - 0.0013) < 1e-4);
});

// R 4.5.1, metafor 4.8-0 regtest(yi, sei = .15 * (1 + 1e-7 * (0:6)), model = "lm"): t -34.0364239486, p 4.11695384458e-07
test('shared egger: SEs that differ by one part in ten million are fitted, as regtest does', () => {
  const noise = [.1, .3, -.2, .4, .05, .25, 0];
  const r = E.eggerTest(noise.map((v, i) => ({ y: v - 10 * (i + 1) / 7, se: .15 * (1 + 1e-7 * i) })));
  assert.ok(Math.abs(r.t + 34.0364239486) < 1e-6 && Math.abs(r.p / 4.11695384458e-07 - 1) < 1e-6, `t ${r?.t}, p ${r?.p}`);
});

test('reporting-bias page says why there is no test, not "enter 3 studies"', () => {
  const els = {};
  const mk = () => ({ value: '', innerHTML: '', textContent: '', addEventListener() {} });
  const el = (id) => (els[id] ||= mk());
  const ctx = vm.createContext({ document: { getElementById: el, getElementsByName: () => [], querySelector: mk }, console });
  ctx.window = ctx;
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'shared/egger.js'), 'utf8'), ctx);
  const html = fs.readFileSync(path.join(ROOT, 'reporting-bias/index.html'), 'utf8');
  vm.runInContext([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1], ctx);
  el('eff').value = ys(7).map((y) => y + ', 0.15').join('\n');
  ctx.renderEgger();
  assert.doesNotMatch(el('egger-out').innerHTML, /p =/);
  assert.match(el('egger-out').innerHTML, /same SE/);
  // SEs that differ, with every effect exactly 2 SE: no scatter, and the reason must not be "the same SE"
  el('eff').value = '0.25, 0.125\n0.5, 0.25\n1, 0.5';
  ctx.renderEgger();
  assert.doesNotMatch(el('egger-out').innerHTML, /p =|same SE/);
  assert.match(el('egger-out').innerHTML, /no scatter/);
});

test('workbench tile shows no Egger statistic for equal SEs', () => {
  const html = fs.readFileSync(path.join(ROOT, 'workbench/index.html'), 'utf8');
  const src = html.match(/\/\/ Egger's test \(lightweight\)\s*(function egger[\s\S]*?\r?\n    \})\r?\n/)[1];
  const egger = vm.runInNewContext('(' + src + ')');
  assert.equal(egger(ys(7).map((est) => ({ est, se: 0.15 }))), null);
  assert.ok(egger([[-.42, .18], [-.31, .2], [-.55, .25], [-.18, .15]].map(([est, se]) => ({ est, se }))));
  // the same data as for the shared test above: the tile said "no test when all are equal"
  const r = egger([.1, .3, -.2, .4, .05, .25, 0].map((v, i) => ({ est: v - 10 * (i + 1) / 7, se: .15 * (1 + 1e-7 * i) })));
  assert.ok(r && Math.abs(r.tAlpha + 34.0364239486) < 1e-6, `t ${r?.tAlpha}`);
});

// registry-pubbias reads the shared engine too: an unavailable test (null) was worded "Egger shows no asymmetry (p=n/a)".
test('registry-pubbias: an unavailable Egger test is not reported as "no asymmetry"', () => {
  const ctx = vm.createContext({ console, Math, isFinite }); ctx.window = ctx;
  for (const f of ['shared/ma-core.js', 'shared/egger.js', 'shared/registry-pubbias-v1.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx);
  const pub = ys(7).map((est, i) => ({ label: 'S' + i, est, se: 0.2 }));
  for (const input of [{ published: pub }, { published: pub, ghosts: [{ est: 0.01, se: 0.2 }] },
                       { published: pub.slice(0, 2) }]) {
    const r = ctx.AlmRegistryPubbias.assess(input);
    assert.equal(r.egger, null);
    assert.doesNotMatch(r.verdict, /no asymmetry/i, r.verdict);
    assert.match(r.verdict, /Egger[^.]*not available/i, r.verdict);
  }
  // an available test keeps its wording
  const ok = ctx.AlmRegistryPubbias.assess({ published: ys(7).map((est, i) => ({ est, se: 0.1 + 0.03 * i })) });
  assert.ok(ok.egger && Number.isFinite(ok.egger.p));
  assert.match(ok.verdict, /Egger (shows no asymmetry|.*flags)/);
});
