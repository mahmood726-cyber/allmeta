"use strict";
// One set and one method per process: runs the page's own code and stores its partition.
//   node run_page.cjs <csv dir> <work dir> <page html> <Set> <rules|rulesUI|learned> <label name> [model json for held-out weights]
// rulesUI = rules with the form's default year tolerance of 1; rules = tolerance 0, as in the earlier benchmarks
const fs = require("fs"), path = require("path"), L = require("./lib.cjs");
const [dir, work, page, set, engine, name, model] = process.argv.slice(2), t0 = Date.now();
const w = L.loadPage(fs.readFileSync(page, "utf8"), model ? JSON.parse(fs.readFileSync(model, "utf8")) : null);
const lab = L.runPage(w, L.readRecords(dir, set), engine === "rulesUI" ? "rules" : engine, engine === "rulesUI" ? 1 : 0);
fs.writeFileSync(path.join(work, "labels_" + name + "_" + set + ".json"), JSON.stringify(lab));
console.log(name, set, "clusters", new Set(lab).size, "sec", (Date.now() - t0) / 1000);
