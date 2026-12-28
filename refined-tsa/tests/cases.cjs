// Synthetic inputs only; the first case is read directly from the displayed example.
const fs = require("node:fs");
const path = require("node:path");
const T = require("../refined-tsa.js");
const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const example = T.parseText(html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1]);
const options = { profile: "allmeta", outcome: "RR", mc: 0.8, convention: "total" };
module.exports = [
  { id: "example", rows: example, opts: options },
  { id: "positive-maxima", rows: T.parseText("A,8,17,1,28\nB,254,1354,487,2096\nC,114,2899,242,4190"),
    opts: { ...options, mc: 0.5, randomAdj: "D2" } },
  { id: "single-zero-rd", rows: T.parseText("A,0,20,6,20\nB,3,50,8,50\nC,0,15,4,15"),
    opts: { ...options, outcome: "RD", mc: -0.1, pC: 0.2, fixed: true } },
  { id: "terminal", rows: T.parseText("A,90,500,100,500\nB,260,1400,280,1400\nC,1,50,25,50"),
    opts: { ...options, pC: 0.2, fixed: true } },
];
