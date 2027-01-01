import test from 'node:test';
import { legacyCases } from './helpers/stat-rule-legacy-cases.mjs';
import { checkRow } from './helpers/stat-rule-assert.mjs';
for (const c of legacyCases) {
  test(`${c.id}: rule ${c.rule}`, ()=>checkRow(c));
}
