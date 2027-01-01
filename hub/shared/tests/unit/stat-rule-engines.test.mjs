import test from 'node:test';
import { cases } from './helpers/stat-rule-cases.mjs';
import { extraCases } from './helpers/stat-rule-extra-cases.mjs';
import { checkRow } from './helpers/stat-rule-assert.mjs';
const selected=cases.filter(c=> /^(HTA|IPD-Meta-Pro|nma-dose-response-app)\//.test(c.file)).concat(extraCases);
for (const c of selected) {
  test(`${c.id}: rule ${c.rule}`, ()=>checkRow(c));
}
