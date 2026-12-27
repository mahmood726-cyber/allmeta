/* node ledger.cjs - builds scripts.json from collected/index.json: every script name found in the source, either collected or with a reason why not.
 * Reasons are written by a person in not-collected.json. A script with neither gets an empty reason, and tests/lib.test.cjs then fails. */
const fs = require("fs"), path = require("path"), { derive } = require("./lib.cjs");
const D = __dirname, read = f => JSON.parse(fs.readFileSync(f, "utf8")), idx = read(path.join(process.env.OUT_DIR || D, "collected", "index.json")), why = read(path.join(D, "not-collected.json"));
const scripts = Object.entries(idx).flatMap(([app, a]) => a.files.map(f => ({ app, file: f.file, html: a.html, button: f.button, via: f.via })));
const have = new Set(scripts.map(s => s.app + "/" + s.file));
const notCollected = derive(path.join(D, "..", "..", "..")).filter(s => !have.has(s.app + "/" + s.file)).map(s => ({ ...s, reason: why[s.app + "/" + s.file] || "" }));
fs.writeFileSync(path.join(D, "scripts.json"), JSON.stringify({ scripts, notCollected }, null, 1) + "\n");
console.log(`scripts.json: ${scripts.length} collected, ${notCollected.length} not collected`);
for (const s of notCollected.filter(s => !s.reason)) console.log("NEEDS A REASON in not-collected.json: " + s.app + "/" + s.file);
