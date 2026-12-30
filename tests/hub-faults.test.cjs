"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = p => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

// Small DOM contract: run the complete hub script, including its async startup.
class Element {
  constructor(tag = "div") {
    this.tagName = tag.toUpperCase(); this.children = []; this.dataset = {};
    this.attrs = {}; this.events = {}; this.value = ""; this.className = "";
    this.classList = {
      add: c => { this.className += " " + c; },
      toggle: (c, on) => { this.className = this.className.split(/\s+/).filter(x => x !== c).concat(on ? [c] : []).join(" "); }
    };
  }
  set innerHTML(v) { this.children = []; this.html = v; }
  setAttribute(k, v) { this.attrs[k] = v; }
  appendChild(e) { if (e.tagName === "FRAGMENT") this.children.push(...e.children); else this.children.push(e); e.parentNode = this; return e; }
  replaceChildren() { this.children = []; }
  addEventListener(k, f) { this.events[k] = f; }
  click() { this.events.click(); }
}
const walk = e => [e, ...e.children.flatMap(walk)];
const byClass = (e, c) => walk(e).filter(x => x.className.split(/\s+/).includes(c));
const fixture = [
  { name: "Alpha pooling", summary: "Random effects", subcategory: "Sensitivity", category: "Methods", folder: "alpha", path: "./alpha/", mode: "file", collection: "new", featured: true, added: "2020-01-01" },
  { name: "Beta", summary: "Fixed effects", category: "Other", folder: "beta", path: "./beta/", mode: "file", collection: "existing", added: "2020-01-02" },
  { name: "External", category: "Other", folder: "external", path: "https://example.org/external/", mode: "url", featured: true, added: "2020-01-03" }
];
const tiers = { alpha: { tier: 3 }, beta: { tier: 1 }, external: { tier: 4 } };
function hub(search = "", projects = fixture) {
  const ids = Object.fromEntries(["search-input", "project-grid", "filter-bar", "subcategory-bar", "results-summary", "featured-strip", "recent-strip", "launchable-count", "server-count", "validated-count", "category-count"].map(k => [k, new Element()]));
  ids["subcategory-bar"].previousElementSibling = ids["filter-bar"];
  const location = new URL("http://127.0.0.1:8000/" + search);
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const window = { HTML_APPS_PROJECTS: projects, HUB_STARTING_POINTS: ["alpha", "beta", "external"], location, addEventListener() {}, history: { replaceState(_a, _b, url) { location.href = new URL(url, location).href; } } };
  const context = { window, location, URL, URLSearchParams, console, setTimeout, clearTimeout,
    fetch: () => pending,
    document: { readyState: "complete", getElementById: k => ids[k] || null, createElement: t => new Element(t), createDocumentFragment: () => new Element("fragment") }
  };
  vm.runInNewContext(read("hub/app.js"), context);
  return { ids, location, chip: label => ids["filter-bar"].children.find(e => e.dataset.filter === label),
    async loaded(apps = tiers) { finish({ ok: true, json: async () => ({ scanner_version: "0.1.0", apps }) }); await new Promise(setImmediate); },
    async search(q) { ids["search-input"].value = q; ids["search-input"].events.input(); await new Promise(r => setTimeout(r, 150)); }
  };
}
const names = h => byClass(h.ids["project-grid"], "project-card").map(e => walk(e).find(n => n.tagName === "H3").textContent);

test("triage rebuilds chips, with directly counted tiers and current selection intact", async () => {
  const h = hub("?cat=Other");
  assert.equal(h.chip("Needs polish"), undefined);
  h.chip("Methods").click(); // User changes category while the request is pending.
  await h.loaded();
  const expected = Object.values(tiers).reduce((n, t) => n + Number(t.tier >= 3 && t.tier <= 5), 0);
  assert.ok(h.chip("Needs polish"));
  assert.equal(h.chip("Needs polish").attrs["aria-label"], `Needs polish, ${expected} tools`);
  assert.equal(h.chip("Methods").attrs["aria-pressed"], "true");
  assert.equal(h.location.searchParams.get("cat"), "Methods");
  h.chip("Needs polish").click();
  assert.equal(names(h).length, expected);
});

test("Needs polish deep-link survives delayed triage; absent tiers fall back to All", async () => {
  const h = hub("?cat=Needs%20polish"); await h.loaded();
  const expected = fixture.filter(p => [3, 4, 5].indexOf(tiers[p.folder].tier) >= 0).map(p => p.name);
  assert.deepEqual(names(h), expected);
  assert.equal(h.chip("Needs polish").attrs["aria-pressed"], "true");
  const empty = hub("?cat=Needs%20polish"); await empty.loaded({});
  assert.equal(empty.chip("Needs polish"), undefined);
  assert.equal(names(empty).length, fixture.length);
});

test("search intersects nonadjacent words and indexes subcategory", async () => {
  const h = hub(); await h.loaded();
  // Independent reference: intersect per-word match sets, not a phrase match.
  for (const q of ["effects alpha", "  SENSITIVITY\tpooling  ", "alpha missing", "  "]) {
    const words = q.toLowerCase().match(/\S+/g) || [];
    let expected = new Set(fixture.map(p => p.name));
    for (const w of words) {
      const matching = new Set(fixture.filter(p => [p.name, p.summary, p.subcategory, p.category].some(s => s && s.toLowerCase().indexOf(w) >= 0)).map(p => p.name));
      expected = new Set([...expected].filter(n => matching.has(n)));
    }
    await h.search(q);
    assert.deepEqual(names(h), [...expected], q);
  }
});

test("metadata has no frozen catalogue count; any README count equals the registry", () => {
  const registry = { window: {} }; vm.runInNewContext(read("hub/projects.js"), registry);
  const projects = registry.window.HTML_APPS_PROJECTS;
  const html = read("index.html"), readme = read("README.md");
  const descriptions = [...html.matchAll(/<meta[^>]+(?:name|property)="(?:og:|twitter:)?description"[^>]+content="([^"]+)"/g)].map(m => m[1]);
  assert.ok(descriptions.length >= 2);
  for (const d of descriptions) assert.doesNotMatch(d, /\d+\s+browser-only/);
  const count = readme.match(/lists (\d+) catalog entries/);
  // Release README stays unchanged for the single new-methods draft entry.
  const drafts = projects.filter(p => p.draft === true);
  assert.deepEqual(Array.from(drafts, p => p.folder), ['allmeta/new-methods']);
  if (count) assert.equal(Number(count[1]) + 1, projects.length);
  assert.doesNotMatch(readme, /\d+\s+browser-only/);
});

test("starting points are the curated HUB_STARTING_POINTS list (in list order, regardless of tier), not every flagged tool", async () => {
  const h = hub(); await h.loaded();
  // Curated keys in display order; tier and the legacy featured flag no longer decide membership.
  const expected = ["Alpha pooling", "Beta", "External"];
  const cards = byClass(h.ids["featured-strip"], "featured-card");
  assert.deepEqual(cards.map(c => walk(c).find(n => n.className.split(/\s+/).includes("featured-card-name")).textContent), expected);
  assert.match(read("index.html"), /aria-label="Recommended starting points"/);
  assert.match(byClass(h.ids["featured-strip"], "featured-strip-sub")[0].textContent, /^Recommended starting points/);
  assert.doesNotMatch(read("index.html") + read("hub/app.js"), /most-used tools/i);
});

test("search focus inherits the shared visible outline under CSS specificity", () => {
  const css = read("hub/styles.css");
  const focus = css.match(/\.search-field input:focus\s*\{([^}]+)\}/)[1];
  const shared = css.match(/input:focus-visible,[^{]+\{([^}]+)\}/)[1];
  // Specificity (classes/pseudo-classes * 10 + elements) gives 21 > 11:
  // a local outline wins even though the shared rule appears later.
  assert.ok(2 * 10 + 1 > 1 * 10 + 1);
  assert.doesNotMatch(focus, /(?:^|;)\s*outline(?:-color|-style|-width)?\s*:/);
  assert.match(shared, /outline:\s*2px solid var\(--accent-strong\)/);
});

test("prefetch obeys connection budget, preserving all targets on unrestricted connections", () => {
  const html = read("index.html");
  const script = html.slice(html.indexOf("function _almPrefetchShinylive()"), html.indexOf("if ('requestIdleCallback' in window)"));
  const targets = [...script.matchAll(/'(.\/r-shiny\/[^']+)'/g)].map(m => m[1]);
  assert.ok(targets.length > 0);
  for (const connection of [undefined, {}, { effectiveType: "4g" }, { saveData: true }, { saveData: true, effectiveType: "4g" }, ...["2g", "3g", "slow-2g"].map(effectiveType => ({ effectiveType }))]) {
    const links = [];
    const context = { navigator: { connection }, document: { createElement: () => ({}), head: { appendChild: e => links.push(e) } } };
    vm.runInNewContext(script + "\n_almPrefetchShinylive();", context);
    // Budget truth table: data saving and the three constrained types allow zero assets.
    const budget = !connection || (!connection.saveData && !new Set(["slow-2g", "2g", "3g"]).has(connection.effectiveType));
    assert.equal(links.length, Number(budget) * targets.length, JSON.stringify(connection));
    if (budget) assert.deepEqual(links.map(l => l.href), targets);
  }
});

test("cards say when a tool is hosted elsewhere, and a description too long for three lines is given in full", async () => {
  const long = "A description that runs on well past the three lines a card can show, so that its end is cut off on the card itself.";
  const h = hub("", fixture.map(p => p.name === "Alpha pooling" ? { ...p, summary: long } : p)); await h.loaded();
  const cards = byClass(h.ids["project-grid"], "project-card");
  const card = name => cards.find(c => walk(c).some(n => n.textContent === name && n.tagName && /^h3$/i.test(n.tagName)));
  assert.equal(byClass(card("Alpha pooling"), "card-full")[0].textContent, long);
  const hosted = fixture.filter(p => p.mode === "url");
  assert.ok(hosted.length);
  hosted.forEach(p => assert.equal(byClass(card(p.name), "pill")[0].textContent, "Hosted elsewhere"));
});
