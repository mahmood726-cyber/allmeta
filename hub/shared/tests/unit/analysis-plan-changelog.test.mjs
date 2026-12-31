// Moe B3: the change log compared a setting only with the previous one, and listed a change that was never run.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const R = createRequire(import.meta.url), A = R("../../../../shared/analyse-my-data.js"), P = R("../../../../shared/analysis-plan.js");
const T = A.parseTable("Study\tEffect\tSE\na\t-0.5\t0.2\nb\t-0.4\t0.15\nc\t-0.7\t0.25\nd\t-0.2\t0.1\ne\t-0.6\t0.3\nf\t-0.45\t0.2");
const make = () => { const det = A.detect(T), plan = P.propose(P.design(T, det)); return { det, plan }; };
const withOption = (plan) => { for (const i of plan.items) for (const o of i.options) if (o.choices.length > 2 && i.state !== "no") return { i, o }; throw new Error("no option with 3 choices"); };
const other = (o, skip) => o.choices.map((c) => c[0]).filter((v) => !skip.includes(v));
test("after two successive changes the log still compares with the suggestion, not with the earlier choice", () => {
  const { plan } = make(), { i, o } = withOption(plan), adv = o.advised, [b, c] = other(o, [adv]);
  P.markSeen(plan, "run"); P.markRun(plan);
  P.setOption(plan, i.id, o.id, b); P.markRun(plan);
  P.setOption(plan, i.id, o.id, c); P.markRun(plan);
  const text = plan.log.map((l) => l.text).join(" | "), advLabel = o.choices.find((x) => x[0] === adv)[1];
  assert.equal(plan.log.length, 2);
  assert.ok(plan.log.every((l) => l.text.includes("instead of the suggested " + advLabel)), text);
});
test("a setting changed after a result and never run is not in the record; running it puts it there", () => {
  const { plan, det } = make(), { i, o } = withOption(plan), [b] = other(o, [o.advised]);
  P.markSeen(plan, "run"); P.markRun(plan); P.setOption(plan, i.id, o.id, b);
  assert.doesNotMatch(P.protocolText(plan, T, det).join(" "), /Changed after results had been seen/);
  P.markRun(plan);
  assert.match(P.protocolText(plan, T, det).join(" "), /Changed after results had been seen/);
});
test("a change that is undone before it is run leaves no trace", () => {
  const { plan, det } = make(), { i, o } = withOption(plan), [b] = other(o, [o.advised]);
  P.markSeen(plan, "run"); P.markRun(plan); P.setOption(plan, i.id, o.id, b); P.setOption(plan, i.id, o.id, o.advised); P.markRun(plan);
  assert.equal(plan.log.length, 0);
  assert.doesNotMatch(P.protocolText(plan, T, det).join(" "), /Changed after/);
});
