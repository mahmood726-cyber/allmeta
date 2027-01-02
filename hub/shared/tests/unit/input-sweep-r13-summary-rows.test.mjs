// Analyse my data: "All studies combined" under the data is a total line, named like "Total" and "Overall" already are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
globalThis.window = globalThis;
const A = require(resolve(ROOT, 'shared/analyse-my-data.js')), api = A.AlmAnalyse || A;
const codes = (last) => { const t = api.parseTable('Study,Effect,SE\nA,0.5,0.2\nB,0.3,0.1\nC,0.4,0.15\n' + last), d = api.detect(t); return api.validate(t, d).map((x) => x.code); };
test('total-like labels are named as summary rows', () => {
  for (const l of ['All studies combined', 'All studies together', 'All trials pooled', 'All studies', 'Total', 'Overall (random)', 'Total general', 'Gesamt', 'Gesamtergebnis', 'Somme', 'Totale', 'Totaal'])
    assert.ok(codes(l + ',0.36,0.08').includes('SUMMARY_ROW'), l);
});
test('an ordinary study label is not', () => {
  for (const l of ['Combined Modality Trial 2019', 'All of Us 2020', 'Totality 2018', 'Sommer 2019', 'Summerhill Trial', 'Gesamtschule 2020'])
    assert.ok(!codes(l + ',0.36,0.08').includes('SUMMARY_ROW'), l);
});
