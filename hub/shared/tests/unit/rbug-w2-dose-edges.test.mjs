// Wave-2 lane w2-dose of the R-package bug registers: e-value, vibration-of-effects and sequential engines under a
// change of unit, and the small-data edges (one study, two studies, identical studies, zero cells) of the dose,
// rate and rare-event engines: each must return a finite answer or a plain message, never a silent NaN.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
globalThis.window = globalThis;
const req = (f) => require(path.join(root, f));
req("shared/ma-core.js");
const fin = (...v) => v.every((x) => typeof x === "number" && Number.isFinite(x));

test("evalue: the E-value of a regression coefficient does not depend on the outcome unit or the exposure unit", () => {
  const EV = req("shared/evalue.js");
  const a = JSON.stringify(EV.eValuesOLS(0.4, 0.1, 1.3, 1, {}), (k, v) => typeof v === "number" ? Number(v.toPrecision(12)) : v);
  for (const c of [1e-6, 1e-3, 1e3, 1e6]) {
    assert.equal(JSON.stringify(EV.eValuesOLS(0.4 * c, 0.1 * c, 1.3 * c, 1, {}), (k, v) => typeof v === "number" ? Number(v.toPrecision(12)) : v), a, `outcome x${c}`);
    assert.equal(JSON.stringify(EV.eValuesOLS(0.4 / c, 0.1 / c, 1.3, c, {}), (k, v) => typeof v === "number" ? Number(v.toPrecision(12)) : v), a, `exposure x${c}`);
  }
});

test("sequential-ma / tsa: looks and stopping boundaries do not depend on the effect unit", () => {
  const SQ = req("shared/sequential-ma.js");
  const rows = [[-0.21, 0.11, 180], [-0.15, 0.085, 300], [-0.2, 0.07, 560], [-0.19, 0.06, 770], [-0.2, 0.055, 920], [-0.18, 0.047, 1220]].map(([y_cum, se_cum, n_cum]) => ({ y_cum, se_cum, n_cum }));
  const base = SQ.looksFromRows(rows, { ris: 2500 }), b0 = JSON.stringify(SQ.computeBoundary(base, {}));
  assert.ok(base.length === 6 && base.every((l) => fin(l.t, l.z)));
  for (const c of [1e-6, 1e-3, 1e3, 1e6]) {
    const l = SQ.looksFromRows(rows.map((r) => ({ ...r, y_cum: r.y_cum * c, se_cum: r.se_cum * c })), { ris: 2500 });
    l.forEach((x, i) => assert.ok(Math.abs(x.z - base[i].z) < 1e-9 && x.t === base[i].t, `x${c}, look ${i + 1}: z ${x.z} against ${base[i].z}`));
    assert.equal(JSON.stringify(SQ.computeBoundary(l.map((x, i) => ({ t: x.t, z: base[i].z })), {})), b0);
  }
});

test("vibration-of-effects: summary numbers scale with the effect unit and ignore study order", () => {
  const V = req("shared/vibration-of-effects.js");
  const rows = [["a", 0.31, 0.11, "rct"], ["b", 0.12, 0.2, "obs"], ["c", 0.44, 0.15, "rct"], ["d", 0.05, 0.09, "obs"], ["e", 0.38, 0.22, "rct"], ["f", 0.27, 0.13, "obs"], ["g", 0.19, 0.1, "rct"]];
  const txt = (c, rs = rows) => "study,yi,sei,design\n" + rs.map((r) => [r[0], r[1] * c, r[2] * c, r[3]].join(",")).join("\n");
  const run = (c, rs) => V.run(V.parseTable(txt(c, rs)), { scale: "difference" });
  const est = (o) => o.specs.filter((s) => Number.isFinite(s.estimate ?? s.est)).map((s) => s.estimate ?? s.est);
  const base = run(1), e0 = est(base);
  assert.ok(e0.length >= 2, "specifications fitted");
  for (const c of [1e-4, 1e-2, 1e2, 1e4]) est(run(c)).forEach((v, i) => assert.ok(Math.abs(v / c - e0[i]) < 1e-9 * Math.abs(e0[i]), `x${c}, specification ${i + 1}: ${v / c} against ${e0[i]}`));
  est(run(1, rows.slice().reverse())).forEach((v, i) => assert.ok(Math.abs(v - e0[i]) < 1e-12, `reversed, specification ${i + 1}`));
});

test("dose-response-ma: one study is fitted as fixed effect with a warning; two studies give a finite curve", () => {
  const DR = req("shared/dose-response.js"), st = req("hub/shared/tests/_dr_data.json").map((rows, i) => ({ id: "s" + i, rows }));
  for (const model of ["linear", "quadratic"]) for (const proc of ["2stage", "1stage"]) {
    const one = DR.fitDR(st.slice(0, 1), { model, proc, method: "reml" }), p1 = one.predict([45])[0];
    assert.ok(fin(p1.logRR, p1.se) && one.Psi == null && /single study/i.test(one.warnings.join(" ")), `${model} ${proc}, one study`);
    const two = DR.fitDR(st.slice(0, 2), { model, proc, method: "reml" }), p2 = two.predict([45])[0];
    assert.ok(fin(p2.logRR, p2.se) && p2.se > 0, `${model} ${proc}, two studies: ${p2.logRR} +- ${p2.se}`);
  }
});

test("rate-glmm: one study, identical studies and two studies give finite answers; no events gives a message", () => {
  const RG = req("shared/rate-glmm.js");
  const a = RG.single([5], [100], {}); assert.ok(Math.abs(a.estimate - Math.log(0.05)) < 1e-9 && Math.abs(a.se - Math.sqrt(1 / 5)) < 1e-6 && a.tau2 === 0);
  const b = RG.single([5, 5, 5], [100, 100, 100], {}); assert.ok(Math.abs(b.estimate - Math.log(0.05)) < 1e-8 && Math.abs(b.se - Math.sqrt(1 / 15)) < 1e-6 && b.tau2 < 1e-12);
  assert.throws(() => RG.single([0, 0, 0], [100, 120, 90], {}), /No events/);
  for (const model of ["UM.FS", "UM.RS", "CM.EL"]) {
    const r = RG.ratio([3, 5], [100, 120], [6, 9], [100, 110], { model }); assert.ok(fin(r.estimate, r.se) && r.se > 0, model);
    assert.throws(() => RG.ratio([0, 0, 0], [100, 120, 90], [6, 9, 4], [100, 110, 95], { model }), /no events/);
  }
});

test("beta-binomial-ma and exact-rare-events: zero cells give a finite answer or a plain message", () => {
  const BB = req("shared/beta-binomial-ma.js");
  const z = BB.fit([{ events_T: 0, n_T: 50, events_C: 6, n_C: 50 }, { events_T: 0, n_T: 60, events_C: 5, n_C: 60 }, { events_T: 0, n_T: 40, events_C: 2, n_C: 40 }], {});
  assert.ok(z.ok === false && /Zero events in every treatment arm/.test(z.error));
  const k2 = BB.fit([{ events_T: 3, n_T: 50, events_C: 6, n_C: 50 }, { events_T: 2, n_T: 60, events_C: 5, n_C: 60 }], {});
  assert.ok(k2.ok && fin(k2.theta, k2.se_theta));
  const GX = req("shared/gmeta-exact.js");
  const o = GX.exact1([0, 1], [50, 60], [0, 3], [50, 60]); assert.ok(fin(o.mean, o.ci[0], o.ci[1], o.pvalue), "a double-zero study beside an informative one");
  const d = GX.exact1([0, 0], [50, 60], [0, 0], [50, 60]); assert.ok(d.ci[0] === -Infinity && d.ci[1] === Infinity && d.pvalue === 1, "no events at all: unbounded interval, p = 1");
  assert.throws(() => GX.exact1([2], [100], [6], [100]), /at least two studies/);
});
