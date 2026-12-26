// Project file: the living-meta HMAC signing key and the account session (access and refresh tokens) must not be
// written into the file, and a loaded file must not overwrite them. The key names are read from the pages that
// store them, so a renamed key fails here.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL("../../../../" + p, import.meta.url), "utf8");
const KEYS = [
  /SIGN_KEY_LS = '([^']+)'/.exec(read("living-meta/living-meta-complete.html"))[1],
  /SESSION_KEY = "([^"]+)"/.exec(read("shared/alm-auth.js"))[1],
  /KEY_STORE = "([^"]+)"/.exec(read("shared/truthcert-ui.js"))[1],
];

const m = new Map();
globalThis.localStorage = {
  get length() { return m.size; }, key: (i) => [...m.keys()][i],
  getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
  removeItem: (k) => m.delete(k), clear: () => m.clear(),
};
const project = require("../../../../shared/project-save.js");

test("signing keys and the account session are not saved into a project file", () => {
  m.clear();
  KEYS.forEach((k) => m.set(k, "SECRET"));
  m.set("ma-studies-v1", "[1]");
  assert.deepEqual(Object.keys(project.snapshot().entries), ["ma-studies-v1"]);
});

test("a loaded project file does not overwrite them", () => {
  m.clear();
  KEYS.forEach((k) => m.set(k, "MINE"));
  const n = project.restore({ _schema: project.SCHEMA, entries: Object.fromEntries([...KEYS.map((k) => [k, "planted"]), ["ma-studies-v1", "[2]"]]) });
  assert.equal(n, 1);
  KEYS.forEach((k) => assert.equal(m.get(k), "MINE", k));
});
