// Score records with the page's own engine (shared/rob-core.js, plus rob/RobEvidence.js for RoB 2) and dump what the
// learned candidate needs (cue votes, domain-vocabulary sentences). "page" = rob-core-v1 (cue rules, read from git at the
// base commit), "v2" = the engine in the working tree. Usage: ROB_WORK=dir node run_page.mjs set [set...]
import { readFileSync, writeFileSync } from "fs"; import { createRequire } from "module"; import { execFileSync } from "child_process";
const BASE = "d9eead9c9", src = execFileSync("git", ["show", BASE + ":shared/rob-core.js"], { cwd: new URL("../../", import.meta.url), encoding: "utf8", maxBuffer: 1e8 });
const box = { exports: {} }; new Function("module", "window", src)(box, undefined); const R = box.exports;
const req = createRequire(import.meta.url), R2 = req("../../shared/rob-core.js"), E = req("../../rob/RobEvidence.js"), W = process.env.ROB_WORK;
const KW = JSON.parse(readFileSync(new URL("./domain_vocabulary.json", import.meta.url), "utf8"));
const RX = Object.fromEntries(Object.entries(KW).map(([k, v]) => [k, new RegExp(v, "i")]));
export function sentences(t) { return String(t).replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z(\[])/).filter((s) => s.length > 20 && s.length < 900); }
for (const s of process.argv.slice(2)) {
  const out = []; let bad = 0; const cache = new Map();
  for (const r of JSON.parse(readFileSync(`${W}/data/${s}.json`, "utf8"))) {
    if (!r.dom) continue; const o = { id: r.id, set: r.set, paper: r.paper, dom: r.dom, label: r.label, text: r.text };
    if (r.dom[0] === "D" && r.dom.length === 2) { let v = cache.get(r.text); if (!v) { v = [R, R2].map((c) => E.combine(c.suggestRoB2(r.full_paper)).verdicts); cache.set(r.text, v); } o.page = v[0][r.dom]; o.v2 = v[1][r.dom]; }
    else {
      if (R.canonicalDomain(r.bias) !== r.dom) bad++;
      const p = R.predict(r.full_paper, r.bias); o.page = p.judgment; o.v2 = R2.predict(r.full_paper, r.bias).judgment; o.votes = {};
      for (const v of p.votes) o.votes[v.side + ":" + v.note] = v.w;
      let S = cache.get(r.text); if (!S) { S = sentences(r.full_paper); cache.set(r.text, S); }
      o.ev = S.filter((x) => RX[r.dom].test(x)).slice(0, 40);
    }
    out.push(o);
  }
  writeFileSync(`${W}/data/${s}.page.json`, JSON.stringify(out)); console.log(s, "scored", out.length, "domain-map mismatches", bad);
}
