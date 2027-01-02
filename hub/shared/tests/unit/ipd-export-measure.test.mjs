// IPD-Meta-Pro CSV export writes a Measure column; Analyse my data reads it (log ratio is not logged twice, pooled result is back on the ratio scale).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url), ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
globalThis.window = globalThis;
try { require(resolve(ROOT, 'shared/input-guard.js')); } catch (e) { /* optional */ }
const A = require(resolve(ROOT, 'shared/analyse-my-data.js')), api = A.AlmAnalyse || A;
const html = readFileSync(resolve(ROOT, 'IPD-Meta-Pro/ipd-meta-pro.html'), 'utf8');
function exportMeasure(m) {
  const i = html.indexOf('function ipdExportMeasure('); let d = 0, j = html.indexOf('{', i), end;
  for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) { end = k + 1; break; } }
  const ctx = vm.createContext({ APP: { config: { effectMeasure: m } } });
  vm.runInContext(html.slice(i, end) + ';this.f=ipdExportMeasure;', ctx); return ctx.f();
}
const pool = (csv) => { const t = api.parseTable(csv), d = api.detect(t), v = (api.validate ? api.validate(t, d) : []), fx = api.toEffects(t, d); let r = null; try { r = api.analyse(fx); } catch (e) { /* a refused table may not analyse */ } return { d, v, fx, r }; };
const mu = (r) => r.r.mu, ratio = (r) => r.r.shown.est;
const HEAD = 'Study,N,Events,Effect,SE,Lower,Upper,Weight,P-value';
const rows = (m) => [HEAD + (m === null ? '' : ',Measure'),
  'A,100,10,' + Math.log(0.5) + ',0.2,-0.79,0.0,50,0.01' + (m === null ? '' : ',' + m),
  'B,100,12,' + Math.log(0.7) + ',0.2,-0.75,0.04,50,0.01' + (m === null ? '' : ',' + m)].join('\n');
test('the export names the scale of Effect and SE from the page measure', () => {
  assert.equal(exportMeasure('OR'), 'log OR'); assert.equal(exportMeasure('HR'), 'log HR'); assert.equal(exportMeasure('RR'), 'log RR');
  assert.equal(exportMeasure('MD'), 'MD'); assert.equal(exportMeasure('SMD'), 'SMD'); assert.equal(exportMeasure('RD'), 'RD');
  assert.equal(exportMeasure('weird'), '');
  assert.match(html, /Study,N,Events,Effect,SE,Lower,Upper,Weight,P-value,Measure/);
});
test('a log-OR export re-imports as an odds ratio (0.592), not a difference (-0.525)', () => {
  const r = pool(rows('log OR'));
  assert.equal(r.fx.measure, 'OR'); assert.equal(r.fx.scale, 'log');
  assert.ok(Math.abs(ratio(r) - 0.5916) < 1e-3, String(ratio(r)));
  assert.ok(Math.abs(mu(r) - -0.5249) < 1e-3);   // the log-scale fit is the same number; it is now shown back as the ratio
});
test('an old two-column file (no Measure column) reads exactly as before: a plain difference', () => {
  const r = pool(rows(null));
  assert.equal(r.fx.scale, 'identity');
  assert.ok(Math.abs(mu(r) - -0.5249) < 1e-3, String(mu(r)));
  assert.equal(r.r.measure === 'OR', false);
  assert.ok(Math.abs(r.r.shown.est - -0.5249) < 1e-3);
});
test('MD and SMD in the Measure column stay on the identity scale', () => {
  for (const m of ['MD', 'SMD']) assert.equal(pool(rows(m)).fx.scale, 'identity', m);
});
test('an unknown Measure value is refused with a named error, not guessed', () => {
  const r = pool(rows('log banana'));
  assert.ok(JSON.stringify(r.v).includes('MEASURE_NOT_RECOGNISED'), JSON.stringify(r.v).slice(0, 300));
});
test('a table mixing log OR and OR rows is refused as mixed measures', () => {
  const t = rows('log OR').split('\n'); t[2] = t[2].replace(/log OR$/, 'OR'); assert.ok(/,OR$/.test(t[2]), t[2]);
  const out = pool(t.join('\n')); assert.ok(JSON.stringify(out.v).includes('MIXED_MEASURES'), t.join(' | ') + ' => ' + JSON.stringify(out.v));
});
