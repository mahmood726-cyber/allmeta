import assert from 'node:assert/strict';
export function assertRule(c, result = c.evaluate()) {
  const {now, expected}=result;
  if(expected===null) assert.ok(!Number.isFinite(now), `${c.id}: finite PI ${now} for k<2`);
  else assert.ok(Number.isFinite(now) && Number.isFinite(expected) && Math.abs(now-expected)<=1e-6,
    `${c.id} (${c.file}:${c.line}): upper limit ${now}; stipulated rule ${expected}. ${c.documented}`);
}

// The decision "keep or change this number" is still open, so each row records a known difference and runs: a skipped test
// would say nothing if the code moved or the number changed. When a number is changed to the rule on purpose, this fails and
// asks for the row to be marked `followsRule: true`, after which assertRule() holds it to the rule.
export function checkRow(c) {
  const result = c.evaluate();
  if (c.followsRule) return assertRule(c, result);
  assert.ok(Number.isFinite(result.now), `${c.id}: the current limit is no longer a number (${result.now})`);
  assert.throws(() => assertRule(c, result), assert.AssertionError,
    `${c.id} (${c.file}:${c.line}) now follows the rule (${result.now}). If that was decided, set followsRule: true on its row.`);
}
