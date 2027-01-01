const fs = require("node:fs");
const path = require("node:path");
const T = require("../refined-tsa.js");
const cases = require("./cases.cjs");
fs.writeFileSync(path.join(__dirname, "page-results.json"), JSON.stringify(cases.map(c => ({ ...c, result: T.analyse(c.rows, c.opts) })), null, 2) + "\n");
