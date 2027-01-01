// Builds index.html (one self-contained file) from template.html, the shared beta-binomial engine and the Nissen data.
// Run from the repository root: node paper-interactive/b1-rosiglitazone/build.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const paper = JSON.parse(fs.readFileSync(path.join(here, "paper-text.json"), "utf8")).map((t) => "<p>" + esc(t) + "</p>").join("\n");
const bbma = fs.readFileSync(path.join(root, "shared", "beta-binomial-ma.js"), "utf8");
if (/<\/script/i.test(bbma)) throw new Error("engine contains a closing script tag");
const exporter = fs.readFileSync(path.join(root, "hub", "shared", "chart-export-auto.js"), "utf8");
if (/<\/script/i.test(exporter)) throw new Error("export code contains a closing script tag");
const data = JSON.parse(fs.readFileSync(path.join(root, "beta-binomial-ma", "tests", "fixtures", "oracle.json"), "utf8")).cases.nissen_mi;
let t = fs.readFileSync(path.join(here, "template.html"), "utf8");
t = t.split("@@PAPER@@").join(paper).split("@@BBMA@@").join(bbma).split("@@EXPORT@@").join(exporter).split("@@DATA@@").join(JSON.stringify(data));
fs.writeFileSync(path.join(here, "index.html"), t);
console.log("wrote index.html", t.length, "bytes");
