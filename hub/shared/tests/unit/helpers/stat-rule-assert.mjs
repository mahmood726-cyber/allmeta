import assert from 'node:assert/strict';
export const decisionReason = 'decision needed: fix changes numbers';
export function assertRule(c, result = c.evaluate()) {
  const {now, expected}=result;
  if(expected===null) assert.ok(!Number.isFinite(now), `${c.id}: finite PI ${now} for k<2`);
  else assert.ok(Number.isFinite(now) && Number.isFinite(expected) && Math.abs(now-expected)<=1e-6,
    `${c.id} (${c.file}:${c.line}): upper limit ${now}; stipulated rule ${expected}. ${c.documented}`);
}
