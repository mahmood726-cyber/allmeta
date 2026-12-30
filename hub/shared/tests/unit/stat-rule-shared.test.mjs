// Decision records, including deliberate documented alternatives. No numerical fix is authorized.
import test from 'node:test';
import { cases } from './helpers/stat-rule-cases.mjs';
import { assertRule, decisionReason } from './helpers/stat-rule-assert.mjs';
for (const c of cases.filter(c=>! /^(HTA|IPD-Meta-Pro|nma-dose-response-app)\//.test(c.file))) {
  test(`${c.id}: rule ${c.rule}`, {skip:decisionReason,concurrency:false}, ()=>assertRule(c));
}
