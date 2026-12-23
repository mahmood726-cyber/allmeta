// Runs the cinema page's own engine (script lines from "const DOMAINS" to the end of exportJson,
// the DOM-free part) in a node vm, on the B10 use-case inputs. Verbatim page code, no re-implementation.
import fs from "node:fs"; import vm from "node:vm"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const html = fs.readFileSync(path.resolve(here, "../../cinema/index.html"), "utf8").split("\n");
const a = html.findIndex(l => l.includes('const DOMAINS = ["within"'));
const b = html.findIndex(l => l.includes("function justificationHtml"));
const src = html.slice(a, b).join("\n") + "\nthis.api={DOMAINS,suggestedRating,finalRating,exportJson,setRows:r=>{ROWS=r},DEFAULT_ROWS};";
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx); const api = ctx.api;
const U = "unclear";
const rows = [
 {comparison:"row1 rosi vs plac (imprecision none, hetero some, incoherence some, other three unresolved)", within:U, reporting:U, indirect:U, imprecision:"none", hetero:"some", incoherence:"some"},
 {comparison:"row2 rosi vs plac (all six rated)", within:"none", reporting:"undetected", indirect:"none", imprecision:"none", hetero:"some", incoherence:"some",
   rationale:{hetero:"tau-squared 0.1063, I-squared 80.4% (bayesian-nma page)", incoherence:"global test dQ 22.45 on 6 df, p 0.001 (nma-global-inconsistency page)"}},
 {comparison:"row3 sulf vs plac", within:"none", reporting:"undetected", indirect:"none", imprecision:"some", hetero:"some", incoherence:"some",
   rationale:{imprecision:"95% interval -0.887 to 0.040 includes zero", hetero:"tau-squared 0.1063", incoherence:"global test p 0.001; rosi vs sulf departs by -0.440"}},
];
console.log("== loaded default rows (page as shipped) ==");
for (const r of api.DEFAULT_ROWS) { const s = api.suggestedRating(r); console.log(r.comparison, "->", s.label, s.unresolved.join("; ")); }
console.log("== B10 use-case rows ==");
api.setRows(rows);
for (const r of rows) { const s = api.suggestedRating(r), f = api.finalRating(r); console.log(r.comparison, "-> suggested:", s.label, "| complete:", s.complete, "| unresolved:", JSON.stringify(s.unresolved), "| final:", f.label, f.source); }
const j = JSON.parse(api.exportJson());
for (const c of j.comparisons) { console.log("\n" + c.comparison); for (const [k,v] of Object.entries(c.domains)) console.log("  ", v.label.padEnd(18), "level=" + v.level, "levelsDropped=" + v.levelsDropped, "rationale=" + JSON.stringify(v.rationale)); console.log("   missing rationale:", JSON.stringify(c.domainsWithConcernsAndNoRationale)); }
