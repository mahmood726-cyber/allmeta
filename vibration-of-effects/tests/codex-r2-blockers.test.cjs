// Codex review of #792 (62e229c8). Fail-first on that head.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../../shared/vibration-of-effects.js");

test("quoted CSV tags are decoded, so inclusion criteria apply", () => {
  const d = V.parseTable('study,yi,vi,quality\nA,0.1,0.04,"low"\nB,0.2,0.04,"low"\nC,2,0.04,"high"\nD,2.2,0.04,"high"');
  assert.deepEqual(d.rows.map((r) => r.tags.quality), ["low", "low", "high", "high"]);
  const r = V.run(d, { inclusion: V.parseFactors("quality: all | exclude high | only low"), models: ["FE"] });
  assert.equal(r.ok, true);
  const est = r.specs.filter((s) => s.status === "fit").map((s) => +s.estimate.toFixed(6));
  assert.deepEqual(est, [1.125, 0.15, 0.15]);
  // a quoted field may hold the separator, a '#' and a doubled quote
  const q = V.parseTable('study,yi,vi,note\n"Smith, 2001",0.1,0.04,"a # b ""x"""\nB,0.2,0.04,c');
  assert.equal(q.rows[0].study, "Smith, 2001");
  assert.equal(q.rows[0].tags.note, 'a # b "x"');
});

test("RP is 0, not NaN, when the p-value underflows (one specification)", () => {
  const r = V.run(V.parseTable("study,yi,vi\nA,1,0.001\nB,1,0.001"), { models: ["FE"] });
  assert.equal(r.ok, true);
  assert.equal(r.summary.RP, 0);
});

test("RP in log space equals the linear-space definition when p does not underflow", () => {
  const r = V.run(V.parseTable("study,yi,vi\nA,0.1,0.04\nB,0.3,0.05\nC,-0.1,0.03"), { models: ["FE", "RE"], tau2: ["REML", "DL", "PM"], ci: ["wald", "hksj"] });
  const ps = r.specs.filter((s) => s.status === "fit").map((s) => s.p).sort((a, b) => a - b);
  const lin = -Math.log10(V.quantile7(ps, 0.01)) + Math.log10(V.quantile7(ps, 0.99));
  assert.ok(Math.abs(r.summary.RP - lin) < 1e-10, `${r.summary.RP} vs ${lin}`);
});

test("deselecting both models is refused, not replaced by FE and RE", () => {
  const r = (() => { try { return V.run(V.parseTable("study,yi,vi\nA,0.1,0.04\nB,0.3,0.05"), { models: [] }); } catch (e) { return { ok: false, reason: e.message }; } })();
  assert.equal(r.ok, false);
  assert.match(r.reason || r.error, /at least one model/);
});

// Second Codex and agy reviews of #792
test("a negative, or overflowing, standard error is refused", () => {
  for (const s of ["-0.1", "1e200", "1e-200", "0"]) assert.throws(() => V.parseTable(`study,yi,sei\nA,1,${s}\nB,1,0.1`), /Line 2/, s);
});

test("an explicitly empty selection is refused, not replaced by a default", () => {
  const bin = V.parseTable("study,ai,n1i,ci,n2i\nA,0,10,5,10\nB,1,10,5,10"), full = { measures: ["OR"], cc: ["0.5"], models: ["RE"], tau2: ["REML"], ci: ["wald"] };
  assert.equal(V.run(bin, full).ok, true);
  for (const k of ["measures", "cc", "tau2", "ci"]) assert.throws(() => V.run(bin, { ...full, [k]: [] }), /at least one/, k);
  // nothing to correct, so no correction is needed
  assert.equal(V.run(V.parseTable("study,ai,n1i,ci,n2i\nA,2,10,5,10\nB,1,10,5,10"), { ...full, cc: [] }).ok, true);
});

test("alpha outside (0, 1) is refused", () => {
  const d = V.parseTable("study,yi,vi\nA,0.1,0.04\nB,0.3,0.05");
  for (const a of [0, 1, -0.05, NaN]) assert.throws(() => V.run(d, { models: ["FE"], alpha: a }), /alpha/, String(a));
});

test("a data column called analysis, or used by two factors, keeps its own labels", () => {
  const d = V.parseTable("study,yi,vi,analysis\nA,0.1,0.04,low\nB,0.2,0.04,low\nC,2,0.04,high\nD,2.2,0.04,high");
  const r = V.run(d, { inclusion: V.parseFactors("analysis: all | only low"), models: ["FE"] });
  assert.deepEqual(r.contributions[0].levels.map((l) => [l.level, l.nFit, +l.median.toFixed(6)]), [["all", 1, 1.125], ["only low", 1, 0.15]]);
  assert.equal(r.specs[1].spec.analysis, "FE");
  const two = V.run(d, { inclusion: V.parseFactors("analysis: all | only low\nanalysis: all | only high"), models: ["FE"] });
  assert.equal(new Set(two.grid.factors.map((f) => f.name)).size, 3);
  assert.equal(two.contributions.length, 2);
});

test("the exported R check reads tag columns whose names are not R identifiers, and gives the page's numbers", { skip: require("node:child_process").spawnSync("Rscript", ["-e", "library(metafor); library(jsonlite)"]).status !== 0 && "R with metafor and jsonlite not found" }, () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), cp = require("node:child_process");
  const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
  const line = html.split("\n").find((l) => l.includes('"case$rows <- do.call(rbind'));      // the export's own line
  const rowsLine = JSON.parse(line.trim().replace(/ \+$/, ""));
  const d = V.parseTable("study,yi,vi,risk-of-bias,analysis\nA,0.1,0.04,low,x\nB,0.2,0.04,low,x\nC,0.3,0.04,high,y\nD,0.9,0.04,low,y");
  const cfg = { inclusion: V.parseFactors("risk-of-bias: all | exclude high\nanalysis: all | only x"), models: ["FE"], kMin: 2, alpha: 0.05 };
  const rows = d.rows.map((r) => ({ study: r.study, yi: r.yi, vi: r.vi, ...r.tags }));
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "voe-")), "t.R");
  fs.writeFileSync(f, "suppressMessages(library(metafor)); library(jsonlite)\n" + fs.readFileSync(path.join(__dirname, "../voe-oracle-core.R"), "utf8") +
    "\ncase <- fromJSON(" + JSON.stringify(JSON.stringify({ type: "generic", scale: "ratio", rows, cfg })) + ", simplifyVector = FALSE)\n" + rowsLine +
    '\nres <- voe_run(case)\ncat("EST", sprintf("%.9f", vapply(res$specs, function(s) s$estimate, 0)), "\\n")\n');
  const out = cp.execFileSync("Rscript", ["--vanilla", f], { encoding: "utf8" });
  const got = out.match(/EST (.*)/)[1].trim().split(/\s+/).map(Number), want = V.run(d, cfg).specs.map((s) => s.estimate);
  assert.equal(got.length, 4);
  got.forEach((g, i) => assert.ok(Math.abs(g - want[i]) < 1e-8, `${i}: R ${g}, page ${want[i]}`));
});

// Codex review of aa54ba31: the exported R check rebuilt -log10 p from p after it had underflowed to 0.
test("the exported R check keeps -log10 p when p underflows (RP 0, -log10 p 436.04), as the page does", { skip: require("node:child_process").spawnSync("Rscript", ["-e", "library(metafor); library(jsonlite)"]).status !== 0 && "R with metafor and jsonlite not found" }, () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), cp = require("node:child_process");
  const d = V.parseTable("study,yi,vi\nA,1,0.001\nB,1,0.001"), cfg = { models: ["FE"], kMin: 2, alpha: 0.05 };
  const rows = d.rows.map((r) => ({ study: r.study, yi: r.yi, vi: r.vi }));
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "voe-")), "t.R");
  fs.writeFileSync(f, "suppressMessages(library(metafor)); library(jsonlite)\n" + fs.readFileSync(path.join(__dirname, "../voe-oracle-core.R"), "utf8") +
    "\ncase <- fromJSON(" + JSON.stringify(JSON.stringify({ type: "generic", scale: "ratio", rows, cfg })) + ", simplifyVector = FALSE)\n" +
    "case$rows <- do.call(rbind, lapply(case$rows, as.data.frame))\n" +
    'S <- voe_run(case)$summary\ncat("SUM", sprintf("%.9f", c(S$RP, S$RP_text, S$mlog10p_P1, S$mlog10p_P50, S$mlog10p_P99)), "\\n")\n');
  const out = cp.execFileSync("Rscript", ["--vanilla", f], { encoding: "utf8" });
  const got = out.match(/SUM (.*)/)[1].trim().split(/\s+/).map(Number), S = V.run(d, cfg).summary;
  const want = [S.RP, S.RP_text, S.mlog10p_P1, S.mlog10p_P50, S.mlog10p_P99];
  assert.ok(Math.abs(want[2] - 436.043273716) < 1e-6, String(want[2]));
  got.forEach((g, i) => assert.ok(Math.abs(g - want[i]) < 1e-6, `${i}: R ${g}, page ${want[i]}`));
});

// Codex review of 704e2e11: the exported R check marked a zero-SE HKSJ fit (identical estimates) as fitted, which the page refuses.
test("the exported R check refuses a zero-SE HKSJ fit, as the page does", { skip: require("node:child_process").spawnSync("Rscript", ["-e", "library(metafor); library(jsonlite)"]).status !== 0 && "R with metafor and jsonlite not found" }, () => {
  const fs = require("node:fs"), os = require("node:os"), path = require("node:path"), cp = require("node:child_process");
  const d = V.parseTable("study,yi,vi\nA,0.2,0.04\nB,0.2,0.04"), cfg = { models: ["FE", "RE"], tau2: ["REML"], ci: ["hksj"], kMin: 2, alpha: 0.05 };
  const rows = d.rows.map((r) => ({ study: r.study, yi: r.yi, vi: r.vi }));
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "voe-")), "t.R");
  fs.writeFileSync(f, "suppressMessages(library(metafor)); library(jsonlite)\n" + fs.readFileSync(path.join(__dirname, "../voe-oracle-core.R"), "utf8") +
    "\ncase <- fromJSON(" + JSON.stringify(JSON.stringify({ type: "generic", scale: "ratio", rows, cfg })) + ", simplifyVector = FALSE)\n" +
    "case$rows <- do.call(rbind, lapply(case$rows, as.data.frame))\n" +
    'res <- voe_run(case); S <- res$summary\ncat("ST", vapply(res$specs, function(s) s$status, ""), "\\n")\n' +
    'cat("SUM", sprintf("%.9f", c(S$n, S$shareSig, S$RP, S$RP_text, S$mlog10p_P1, S$mlog10p_P50, S$mlog10p_P99)), "\\n")\n');
  const out = cp.execFileSync("Rscript", ["--vanilla", f], { encoding: "utf8" });
  const page = V.run(d, cfg), S = page.summary;
  assert.deepEqual(out.match(/ST (.*)/)[1].trim().split(/\s+/), page.specs.map((s) => s.status));
  assert.equal(page.specs.filter((s) => s.status === "fit").length, 1);
  const got = out.match(/SUM (.*)/)[1].trim().split(/\s+/).map(Number);
  const want = [1, S.shareSig, S.RP, S.RP_text, S.mlog10p_P1, S.mlog10p_P50, S.mlog10p_P99];
  assert.ok(Math.abs(want[4] - 0.803273466662) < 1e-9, String(want[4]));
  got.forEach((g, i) => assert.ok(Math.abs(g - want[i]) < 1e-6, `${i}: R ${g}, page ${want[i]}`));
});

// Codex review of 426cf56f: three identical estimates under HKSJ (no floor) have residual variance 0, but the pooled
// mean of 0.1, 0.1, 0.1 rounds to 0.10000000000000002, so the page's SE was 9.8e-18 (p 9.6e-33): fitted and significant.
// The exported R check refuses it (R 4.6.0, metafor 5.2-1): 1 fitted, 1 refused, 0% significant, RP 0.
test("HKSJ with estimates identical up to rounding is refused, not a significant fit from a rounding-level SE", () => {
  const d = V.parseTable("study,yi,vi\nA,0.1,0.03\nB,0.1,0.03\nC,0.1,0.03"), r = V.run(d, { models: ["FE", "RE"], tau2: ["REML"], ci: ["hksj"], kMin: 2, alpha: 0.05 });
  assert.deepEqual(r.specs.map((s) => s.status), ["fit", "refused"]);
  assert.equal(r.summary.shareSig, 0); assert.equal(r.summary.RP, 0); assert.equal(r.summary.RP_text, 0);
  // the floored HKSJ (q >= 1) keeps a positive SE and is fitted
  assert.equal(V.run(d, { models: ["RE"], tau2: ["REML"], ci: ["hksj-floor"], kMin: 2 }).specs[0].status, "fit");
});
