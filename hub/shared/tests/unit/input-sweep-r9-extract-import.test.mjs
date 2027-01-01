// Input sweep r9: an Extract / RCT-extractor CSV (scale in a measure/type column, interval level in ci_level) read by Analyse my data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.window = globalThis;
const require = createRequire(import.meta.url), S = resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)));
for (const f of ['input-guard', 'ma-studies-v1', 'ma-core']) try { require(resolve(S, f + '.js')); } catch (e) { /* optional */ }
const A = require(resolve(S, 'analyse-my-data.js'));
const run = (text) => { const t = A.parseTable(text), d = A.detect(t); return { d, v: A.validate(t, d), fx: d.type ? A.toEffects(t, d) : null }; };
const H = 'type,estimate,ci_lower,ci_upper,p_value,standard_error,confidence,source_text,ci_level\n';
test('an RR export is pooled on the log scale (the measure column says so), like the same table headed RR', () => {
  const a = run(H + 'RR,0.5,0.25,1,,,,A,95\nRR,0.6,0.3,1.2,,,,B,95'), b = run('study,RR,lo,hi\nA,0.5,0.25,1\nB,0.6,0.3,1.2');
  assert.ok(a.fx && a.fx.studies.length === 2, JSON.stringify(a.d.reasons));
  assert.ok(Math.abs(a.fx.studies[0].yi - Math.log(0.5)) < 1e-12); assert.ok(Math.abs(a.fx.studies[0].vi - b.fx.studies[0].vi) < 1e-12);
});
test('a declared 90% interval uses the 90% quantile, and 95 or an empty level is unchanged', () => {
  const n = run(H + 'MD,0.5,0.25,0.75,,,,A,95\nMD,0.5,0.25,0.75,,,,B,95'), x = run(H + 'MD,0.5,0.25,0.75,,,,A,90\nMD,0.5,0.25,0.75,,,,B,90');
  const sd95 = Math.sqrt(n.fx.studies[0].vi), sd90 = Math.sqrt(x.fx.studies[0].vi); assert.ok(Math.abs(sd95 - 0.5 / (2 * 1.959963984540054)) < 1e-12);
  assert.ok(Math.abs(sd90 - 0.5 / (2 * 1.6448536269514722)) < 1e-6, String(sd90));
  const e = run(H + 'MD,0.5,0.25,0.75,,,,A,\nMD,0.5,0.25,0.75,,,,B,'); assert.ok(Math.abs(Math.sqrt(e.fx.studies[0].vi) - sd95) < 1e-12);
});
test('rows of different measures in one table are refused', () => {
  const r = run(H + 'HR,0.5,0.25,1,,,,A,95\nMD,0.6,0.3,1.2,,,,B,95'); assert.ok(r.v.some((f) => f.code === 'MIXED_MEASURES' && f.severity === 'error'));
  assert.ok(!run(H + 'HR,0.5,0.25,1,,,,A,95\nHR,0.6,0.3,1.2,,,,B,95').v.some((f) => f.code === 'MIXED_MEASURES'));
});

test('a measure column never logs a value twice, overrules the reader\'s choice, or reads other words as measures', () => {
  const run = (text, scale) => { const t = A.parseTable(text), d = A.detect(t); if (scale) d.effectIs = scale; return { v: A.validate(t, d), e: A.toEffects(t, d, {}) }; };
  const close = (e, want) => { assert.equal(e.dropped.length, 0); e.studies.forEach((s, i) => assert.ok(Math.abs(s.yi - want[i]) < 1e-12, `${s.yi} vs ${want[i]}`)); };
  const rows = m => `\nA,0.10,0.02,0.18,${m}\nB,0.20,0.05,0.35,${m}\nC,0.30,0.10,0.50,${m}`;
  close(run('study,logHR,lower,upper,measure' + rows('HR')).e, [0.1, 0.2, 0.3]);
  close(run('study,yi,vi,measure\nA,0.10,0.02,RR\nB,0.20,0.05,RR\nC,-0.30,0.10,RR').e, [0.1, 0.2, -0.3]);
  close(run('study,estimate,lower,upper,measure' + rows('HR'), 'difference').e, [0.1, 0.2, 0.3]);
  const words = run('study,effect,lower,upper,type\nA,0.10,0.02,0.18,Surgical\nB,0.20,0.05,0.35,Medical\nC,0.30,0.10,0.50,Medical');
  assert.doesNotMatch(JSON.stringify(words.v), /MIXED_MEASURES/);
  close(words.e, [0.1, 0.2, 0.3]);
});
