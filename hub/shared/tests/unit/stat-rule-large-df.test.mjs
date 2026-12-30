import test from 'node:test';
import { largeDfCases } from './helpers/stat-rule-large-df-cases.mjs';
import { checkRow } from './helpers/stat-rule-assert.mjs';
for(const c of largeDfCases) {
 test(`${c.id}: rule ${c.rule}`,()=>checkRow(c));
}
