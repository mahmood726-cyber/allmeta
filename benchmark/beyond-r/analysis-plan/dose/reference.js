/* node reference.js scripts <dir> | collect <dir>   see README.md */
"use strict";
var fs = require("fs"), path = require("path"), C = require("./cases.js"), mode = process.argv[2], dir = process.argv[3];
if (!dir || (mode !== "scripts" && mode !== "collect")) { console.error("usage: node reference.js scripts|collect <dir>"); process.exit(2); }
var ref = { made: "R check scripts of cases.js run in R with metafor 4.8-0 and mixmeta 1.2.2", runs: {} };
C.CASES.forEach(function (c) {
  if (mode === "scripts") { var o = C.run(c); fs.writeFileSync(path.join(dir, "dose-" + c.id + ".R"), C.P.rCheckScript(o.plan, o.out)); return; }
  var txt = fs.readFileSync(path.join(dir, "o-dose-" + c.id + ".txt"), "utf8"), v = {}, n = 0;
  if (!/^MATCH \d+\/\d+$/m.test(txt)) throw new Error(c.id + ": the R run did not end with MATCH");
  txt.split("\n").forEach(function (l) { var m = /^(\S+: .*?)\s+R =\s*(\S+)\s+page = /.exec(l); if (m) { v[m[1]] = Number(m[2]); n++; } });
  if (n !== Number(/^MATCH (\d+)/m.exec(txt)[1]) || Object.keys(v).some(function (k) { return !isFinite(v[k]); })) throw new Error(c.id + ": lines could not be read");
  ref.runs[c.id] = v; console.log(c.id, n);
});
if (mode === "collect") fs.writeFileSync(path.join(__dirname, "reference.json"), JSON.stringify(ref, null, 1) + "\n");
