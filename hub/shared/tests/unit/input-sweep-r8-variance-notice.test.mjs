// Input sweep r8: a variance under an SE heading cannot be refused by value; a notice on implausible precision, with no false alarm on the published corpus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.window = globalThis;
const require = createRequire(import.meta.url), S = resolve(fileURLToPath(new URL('../../../../shared/', import.meta.url)));
for (const f of ['input-guard', 'ma-studies-v1']) try { require(resolve(S, f + '.js')); } catch (e) { /* optional */ }
const A = require(resolve(S, 'analyse-my-data.js'));
const codes = (text) => { const t = A.parseTable(text); return A.validate(t, A.detect(t)).map(x => x.code); };
const P = resolve(S, '../benchmark/beyond-r/analysis-plan/pairwise');
test('no published dataset in the repository fires the notice as it is given', () => {
  let n = 0;
  for (const f of readdirSync(P).filter(x => x.endsWith('.csv'))) { n++; assert.ok(!codes(readFileSync(resolve(P, f), 'utf8')).includes('SE_MAY_BE_VARIANCE'), f); }
  assert.ok(n >= 15);
});
const rows = [[0.5, 0.2], [0.4, 0.15], [0.6, 0.25], [0.3, 0.1], [0.7, 0.3], [0.45, 0.2]];
test('the same studies with the SE column replaced by its square get the notice, and only a notice', () => {
  const t = 'study,effect,se\n' + rows.map((p, i) => 'S' + i + ',' + p[0] + ',' + p[1] * p[1]).join('\n');
  const f = A.validate(A.parseTable(t), A.detect(A.parseTable(t))).filter(x => x.code === 'SE_MAY_BE_VARIANCE');
  assert.equal(f.length, 1); assert.equal(f[0].severity, 'info'); assert.match(f[0].msg, /Nothing was changed/);
});
test('with the SE as an SE there is no notice, and fewer than 5 studies never fire it', () => {
  assert.ok(!codes('study,effect,se\n' + rows.map((p, i) => 'S' + i + ',' + p[0] + ',' + p[1]).join('\n')).includes('SE_MAY_BE_VARIANCE'));
  assert.ok(!codes('study,effect,se\n' + rows.slice(0, 4).map((p, i) => 'S' + i + ',' + p[0] + ',' + p[1] * p[1]).join('\n')).includes('SE_MAY_BE_VARIANCE'));
});
test('a correct table of single-group log odds reaches the limit too, so the notice is information and says that this is common there', () => {
  // dat.bcg, risk of tuberculosis in the control groups: logit and SE from metafor escalc(measure = "PLO")
  const d = [[-2.4541, 0.3142], [-2.2458, 0.1953], [-2.9444, 0.3093], [-3.9295, 0.0641], [-4.8087, 0.1465], [-1.0649, 0.0601]];
  const t = A.parseTable('study,effect,se\n' + d.map((p, i) => 'S' + i + ',' + p[0] + ',' + p[1]).join('\n'));
  const f = A.validate(t, A.detect(t)).filter(x => x.code === 'SE_MAY_BE_VARIANCE');
  assert.equal(f.length, 1); assert.equal(f[0].severity, 'info'); assert.match(f[0].msg, /common for single-group results/);
});
