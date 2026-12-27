// Attrition evidence sentences + rule state for the ROBoto2 papers, so the attrition candidate can be pushed through the RoB 2 judges.
import { readFileSync, writeFileSync } from "fs"; import { createRequire } from "module";
const req = createRequire(import.meta.url), R = req("../../shared/rob-core.js"), W = process.env.ROB_WORK;
const rx = new RegExp(JSON.parse(readFileSync(new URL("./domain_vocabulary.json", import.meta.url), "utf8")).attrition, "i");
const sents = (t) => String(t).replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z(\[])/).filter((s) => s.length > 20 && s.length < 900);
const out = {};
for (const r of JSON.parse(readFileSync(`${W}/data/rb2.json`, "utf8"))) if (!out[r.text]) {
  const s = R.suggestRoB2(r.full_paper); const J = {};
  for (const a of ["low", "high", "unclear"]) { // verdicts the page would give for each possible attrition judgment
    const y = a === "low" ? "PY" : a === "high" ? "PN" : "NI"; const D = R.ROB2_DOMAINS;
    J[a] = { D2: D[1].judge({ ...s.answers.D2, "2.6": y }), D3: D[2].judge({ "3.1": y, "3.2": a === "low" ? "PY" : "NI" }) };
  }
  out[r.text] = { page: s.raw.attrition.judgment, ev: sents(r.full_paper).filter((x) => rx.test(x)).slice(0, 40), J };
}
writeFileSync(`${W}/rb2_attrition.json`, JSON.stringify(out)); console.log("papers", Object.keys(out).length);
