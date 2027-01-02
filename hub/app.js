(function () {
  // Hub layout (hub/groups.js): list only non-retired, non-unlisted entries and
  // show them under the 10 groups instead of the free-form catalogue categories.
  // projects.js is left untouched; entries are copied, so the original
  // category/subcategory stay available as `topic` for search.
  const HUB_GROUPS = Array.isArray(window.HUB_GROUPS) ? window.HUB_GROUPS : [];
  const HUB_GROUP_OF = window.HUB_GROUP_OF || {};
  const HUB_OFF = new Set([].concat(window.HUB_RETIRED || [], window.HUB_UNLISTED || []));
  const HUB_LABEL = {};
  HUB_GROUPS.forEach((g) => { HUB_LABEL[g.id] = g.label; });
  function hubKey(p) { return String((p && p.folder) || "").replace(/^allmeta\//, ""); }
  const projects = (Array.isArray(window.HTML_APPS_PROJECTS) ? window.HTML_APPS_PROJECTS : [])
    .filter((p) => !HUB_OFF.has(hubKey(p)))
    .map((p) => {
      const label = HUB_LABEL[HUB_GROUP_OF[hubKey(p)]];
      if (!label) return p;
      return Object.assign({}, p, { topic: [p.category, p.subcategory].filter(Boolean).join(" "), category: label, subcategory: undefined });
    });

  // Triage atlas — fail-open. If ./triage.json is missing, malformed, or
  // returns an unknown major version, the hub renders exactly as it did before.
  // Map from canonical app key (folder name) -> {tier, reasons}.
  let triageByKey = Object.create(null);
  const SUPPORTED_TRIAGE_MAJOR = 0;

  function projectKey(project) {
    const path = (project && project.path) || "";
    if (!path) return "";
    if (/^https?:/i.test(path)) {
      try { const parts = new URL(path).pathname.split("/").filter(Boolean); return parts[parts.length - 1] || ""; }
      catch (_) { return ""; }
    }
    let p = path;
    if (p.startsWith("./")) p = p.slice(2);
    if (p.endsWith("/index.html")) p = p.slice(0, -"/index.html".length);
    return p.replace(/^\/+|\/+$/g, "").split("/")[0];
  }

  function loadTriage() {
    return fetch("./triage.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("triage.json HTTP " + r.status); return r.json(); })
      .then(function (payload) {
        const ver = String(payload && payload.scanner_version || "0.0.0");
        const major = parseInt(ver.split(".")[0], 10);
        if (!Number.isFinite(major) || major > SUPPORTED_TRIAGE_MAJOR) {
          console.warn("[triage] unknown major version " + ver + "; ignoring");
          return;
        }
        const apps = (payload && payload.apps) || {};
        const map = Object.create(null);
        for (const k of Object.keys(apps)) {
          const a = apps[k] || {};
          map[k] = { tier: a.tier, reasons: a.reasons || [], confidence: a.confidence };
        }
        triageByKey = map;
      })
      .catch(function (err) { console.warn("[triage] fail-open:", err && err.message || err); });
  }

  // Inline-SVG thumbnail set. Offline-first (no CDN), CSP-friendly.
  // Each icon is 40x40 with a viewBox of 0 0 40 40 and uses currentColor so the
  // CSS .project-thumb-* gradient backgrounds render through. Pick by
  // subcategory first, then category, then default.
  const THUMBS = {
    "pooling":     '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><line x1="20" y1="6" x2="20" y2="34" stroke="currentColor" stroke-width="1" opacity="0.4"/><line x1="8" y1="11" x2="32" y2="11" stroke="currentColor" stroke-width="2"/><circle cx="22" cy="11" r="2.5" fill="currentColor"/><line x1="11" y1="20" x2="29" y2="20" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="20" r="2.5" fill="currentColor"/><line x1="6" y1="29" x2="34" y2="29" stroke="currentColor" stroke-width="2"/><circle cx="24" cy="29" r="2.5" fill="currentColor"/></svg>',
    "heterogeneity": '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="10" cy="14" r="2.4" fill="currentColor"/><circle cx="18" cy="9"  r="2.4" fill="currentColor"/><circle cx="22" cy="20" r="2.4" fill="currentColor"/><circle cx="14" cy="24" r="2.4" fill="currentColor"/><circle cx="29" cy="16" r="2.4" fill="currentColor"/><circle cx="32" cy="29" r="2.4" fill="currentColor"/><circle cx="20" cy="32" r="2.4" fill="currentColor"/><circle cx="8"  cy="30" r="2.4" fill="currentColor"/></svg>',
    "pubbias":     '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><polygon points="20,6 6,34 34,34" fill="none" stroke="currentColor" stroke-width="1.5"/><line x1="20" y1="6" x2="20" y2="34" stroke="currentColor" stroke-width="0.8" opacity="0.5"/><circle cx="20" cy="14" r="1.6" fill="currentColor"/><circle cx="16" cy="22" r="1.6" fill="currentColor"/><circle cx="24" cy="22" r="1.6" fill="currentColor"/><circle cx="13" cy="29" r="1.6" fill="currentColor"/><circle cx="27" cy="29" r="1.6" fill="currentColor"/></svg>',
    "nma":         '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><line x1="20" y1="8" x2="32" y2="20" stroke="currentColor" stroke-width="1.4"/><line x1="20" y1="8" x2="8"  y2="20" stroke="currentColor" stroke-width="1.4"/><line x1="32" y1="20" x2="26" y2="32" stroke="currentColor" stroke-width="1.4"/><line x1="8"  y1="20" x2="14" y2="32" stroke="currentColor" stroke-width="1.4"/><line x1="14" y1="32" x2="26" y2="32" stroke="currentColor" stroke-width="1.4"/><line x1="20" y1="8"  x2="14" y2="32" stroke="currentColor" stroke-width="0.8" opacity="0.6"/><circle cx="20" cy="8"  r="3.2" fill="currentColor"/><circle cx="32" cy="20" r="3.2" fill="currentColor"/><circle cx="26" cy="32" r="3.2" fill="currentColor"/><circle cx="14" cy="32" r="3.2" fill="currentColor"/><circle cx="8"  cy="20" r="3.2" fill="currentColor"/></svg>',
    "dta":         '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect x="6" y="6" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.5"/><line x1="6" y1="20" x2="34" y2="20" stroke="currentColor" stroke-width="0.8" opacity="0.4"/><line x1="20" y1="6" x2="20" y2="34" stroke="currentColor" stroke-width="0.8" opacity="0.4"/><path d="M 6 34 Q 14 18 22 14 Q 30 11 34 6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="22" cy="14" r="1.8" fill="currentColor"/></svg>',
    "rob":         '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect x="14" y="5" width="12" height="30" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="20" cy="11" r="3.2" fill="currentColor" opacity="0.85"/><circle cx="20" cy="20" r="3.2" fill="currentColor" opacity="0.55"/><circle cx="20" cy="29" r="3.2" fill="currentColor" opacity="0.25"/></svg>',
    "reporting":   '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect x="9" y="6" width="22" height="28" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><line x1="13" y1="13" x2="27" y2="13" stroke="currentColor" stroke-width="1.4"/><line x1="13" y1="19" x2="27" y2="19" stroke="currentColor" stroke-width="1.4"/><line x1="13" y1="25" x2="22" y2="25" stroke="currentColor" stroke-width="1.4"/><circle cx="11" cy="13" r="0.9" fill="currentColor"/><circle cx="11" cy="19" r="0.9" fill="currentColor"/><circle cx="11" cy="25" r="0.9" fill="currentColor"/></svg>',
    "screening":   '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect x="7" y="7" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="7" y="23" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><polyline points="9,12 12,15 19,9" fill="none" stroke="currentColor" stroke-width="1.8"/><line x1="9" y1="28" x2="19" y2="28" stroke="currentColor" stroke-width="1.4"/><line x1="9" y1="31" x2="16" y2="31" stroke="currentColor" stroke-width="1.4"/><polyline points="26,12 30,16 34,12" fill="none" stroke="currentColor" stroke-width="1.4"/><polyline points="26,28 30,32 34,28" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    "search":      '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="17" cy="17" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><line x1="24" y1="24" x2="33" y2="33" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    "planning":    '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="13" fill="none" stroke="currentColor" stroke-width="1.4"/><line x1="7"  y1="20" x2="33" y2="20" stroke="currentColor" stroke-width="1.4"/><line x1="20" y1="7"  x2="20" y2="33" stroke="currentColor" stroke-width="1.4"/><circle cx="20" cy="20" r="2.2" fill="currentColor"/></svg>',
    "rwasm":       '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect x="6" y="9" width="28" height="22" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><line x1="6" y1="14" x2="34" y2="14" stroke="currentColor" stroke-width="1.2"/><polyline points="11,21 14,24 11,27" fill="none" stroke="currentColor" stroke-width="1.6"/><line x1="18" y1="27" x2="26" y2="27" stroke="currentColor" stroke-width="1.6"/></svg>',
    "trial":       '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><polyline points="6,32 6,24 14,24 14,16 22,16 22,10 30,10 30,6 34,6" fill="none" stroke="currentColor" stroke-width="1.8"/><line x1="6" y1="34" x2="34" y2="34" stroke="currentColor" stroke-width="1.2" opacity="0.5"/></svg>',
    "qualitative": '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect x="9" y="11" width="18" height="22" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.55"/><rect x="13" y="7" width="18" height="22" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><line x1="17" y1="13" x2="27" y2="13" stroke="currentColor" stroke-width="1.2"/><line x1="17" y1="18" x2="27" y2="18" stroke="currentColor" stroke-width="1.2"/><line x1="17" y1="23" x2="23" y2="23" stroke="currentColor" stroke-width="1.2"/></svg>',
    "living":      '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path d="M 32 14 A 12 12 0 1 0 33 25" fill="none" stroke="currentColor" stroke-width="1.8"/><polyline points="33,8 33,14 27,14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><polyline points="13,26 17,21 22,24 28,17" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
    "hta":         '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/><line x1="20" y1="12" x2="20" y2="20" stroke="currentColor" stroke-width="1.4"/><line x1="11" y1="20" x2="29" y2="20" stroke="currentColor" stroke-width="1.4"/><circle cx="11" cy="26" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="20" cy="26" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="29" cy="26" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/><line x1="11" y1="20" x2="11" y2="23" stroke="currentColor" stroke-width="1.4"/><line x1="20" y1="20" x2="20" y2="23" stroke="currentColor" stroke-width="1.4"/><line x1="29" y1="20" x2="29" y2="23" stroke="currentColor" stroke-width="1.4"/></svg>',
    "productivity": '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="22" r="11" fill="none" stroke="currentColor" stroke-width="1.6"/><line x1="20" y1="22" x2="20" y2="14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="20" y1="22" x2="26" y2="24" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="16" y1="6" x2="24" y2="6" stroke="currentColor" stroke-width="1.6"/><line x1="20" y1="6" x2="20" y2="10" stroke="currentColor" stroke-width="1.6"/></svg>',
    "default":     '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><polyline points="6,30 13,22 19,26 27,14 34,20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="34" cy="20" r="2" fill="currentColor"/></svg>'
  };

  // Map (subcategory || category) → thumb key.
  const SUB_TO_THUMB = {
    "Pooling": "pooling",
    "Heterogeneity": "heterogeneity",
    "Publication bias": "pubbias",
    "Effect-size tools": "default",
    "Sensitivity": "default",
    "Reporting": "reporting"
  };
  const CAT_TO_THUMB = {
    "Network Meta-Analysis": "nma",
    "Diagnostic Test Accuracy": "dta",
    "Risk of Bias": "rob",
    "Reporting": "reporting",
    "Screening & Extraction": "screening",
    "Search": "search",
    "Planning": "planning",
    "R / WASM": "rwasm",
    "Trial Design": "trial",
    "Qualitative Synthesis": "qualitative",
    "Living Meta-Analysis": "living",
    "Health Technology Assessment": "hta",
    "Productivity": "productivity",
    "Research Notes": "qualitative",
    "Clinical Prediction": "default",
    "Clinical Dashboard": "default",
    "Evidence Synthesis": "pooling"
  };

  function getThumbKey(project) {
    if (project.subcategory && SUB_TO_THUMB[project.subcategory]) return SUB_TO_THUMB[project.subcategory];
    if (project.category && CAT_TO_THUMB[project.category]) return CAT_TO_THUMB[project.category];
    return "default";
  }

  function makeThumb(project, sizeClass) {
    const key = getThumbKey(project);
    const wrap = document.createElement("span");
    wrap.className = "project-thumb project-thumb-" + key + (sizeClass ? " " + sizeClass : "");
    wrap.setAttribute("aria-hidden", "true");
    // SVG content is hardcoded per key (no project data interpolated) — innerHTML
    // is safe here. project.name reaches the page via textContent in the head.
    wrap.innerHTML = THUMBS[key] || THUMBS.default;
    return wrap;
  }

  const searchInput = document.getElementById("search-input");
  const grid = document.getElementById("project-grid");
  const filterBar = document.getElementById("filter-bar");
  const resultsSummary = document.getElementById("results-summary");
  const featuredStrip = document.getElementById("featured-strip");
  const recentStrip = document.getElementById("recent-strip");

  // "Recently added" / "New App" pill window. Apps with `added` within this
  // many days of today are surfaced in the recent strip (top 5 by recency)
  // and badged "New App" on their catalog card.
  const NEW_WINDOW_DAYS = 60;
  const RECENT_STRIP_LIMIT = 5;

  // Parse an ISO YYYY-MM-DD `added` field into a Date in UTC midnight. Returns
  // null on missing or unparseable input so callers can skip those entries.
  function parseAdded(p) {
    if (!p || typeof p.added !== "string") return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.added);
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return isNaN(d.getTime()) ? null : d;
  }

  function daysSince(date) {
    if (!date) return Infinity;
    return (Date.now() - date.getTime()) / 86400000;
  }

  function formatDaysAgo(days) {
    if (!isFinite(days)) return "";
    const d = Math.floor(days);
    if (d <= 0) return "added today";
    if (d === 1) return "added 1 day ago";
    if (d < 14) return "added " + d + " days ago";
    const weeks = Math.floor(d / 7);
    if (weeks < 8) return "added " + weeks + (weeks === 1 ? " week ago" : " weeks ago");
    const months = Math.floor(d / 30);
    return "added " + months + (months === 1 ? " month ago" : " months ago");
  }

  const counts = {
    total: document.getElementById("total-count"),
    launchable: document.getElementById("launchable-count"),
    server: document.getElementById("server-count"),
    validated: document.getElementById("validated-count"),
    categories: document.getElementById("category-count")
  };

  let activeFilter = "All";
  let activeSubcategory = "All";
  let filterButtons = [];
  let subcategoryButtons = [];

  // Safe scheme prefixes for launch links. Rejects javascript:, data:, vbscript:,
  // about:, etc. file: is intentionally accepted at the resolved-URL stage so the
  // hub still works when index.html is opened directly from disk (offline-first
  // design). External (http(s)) links are also accepted via the same gate.
  const SAFE_SCHEMES = /^(https?:|\.|\/|#)/i;

  function safeHref(path) {
    if (typeof path !== "string" || !path) return "#";
    // V9-E04: reject protocol-relative URLs (//evil.com/x). The leading-slash
    // branch of SAFE_SCHEMES is intentional for /-rooted relative paths, but
    // // would resolve to a cross-origin URL via the URL constructor.
    if (path.startsWith("//")) return "#";
    if (!SAFE_SCHEMES.test(path) && !/^\.\.?\//.test(path)) return "#";
    try {
      const u = new URL(path, window.location.href);
      if (u.protocol === "http:" || u.protocol === "https:" || u.protocol === "file:") {
        return u.toString();
      }
      return "#";
    } catch (_) {
      return "#";
    }
  }

  function getFilters() {
    const present = new Set(projects.map((project) => project.category));
    const inOrder = HUB_GROUPS.map((g) => g.label).filter((l) => present.has(l));
    const categoryFilters = inOrder.concat(Array.from(present).filter((c) => inOrder.indexOf(c) < 0).sort());
    // "Needs polish" only appears once triage.json has loaded with at least one
    // tier 3-5 app. Until then, it's hidden — the hub doesn't surface a filter
    // that filters to zero results.
    const polishCount = projects.reduce((n, p) => {
      const t = (triageByKey[projectKey(p)] || {}).tier;
      return n + ((t === 3 || t === 4 || t === 5) ? 1 : 0);
    }, 0);
    const polish = polishCount > 0 ? ["Needs polish"] : [];
    return ["All"].concat(polish).concat(categoryFilters).concat(["Existing", "New"]);
  }

  // Subcategory chips appear when a top-level category that has subcategorised
  // entries is selected. Currently only "Evidence Synthesis" uses subcategories.
  function getSubcategories(category) {
    if (!category || category === "All" || category === "Existing" || category === "New") return [];
    const subs = projects
      .filter((p) => p.category === category && typeof p.subcategory === "string" && p.subcategory)
      .map((p) => p.subcategory);
    if (!subs.length) return [];
    return ["All"].concat(Array.from(new Set(subs)).sort());
  }

  function countForFilter(label) {
    if (label === "All") return projects.length;
    if (label === "Existing" || label === "New") {
      return projects.filter((p) => p.collection === label.toLowerCase()).length;
    }
    if (label === "Needs polish") {
      return projects.filter((p) => {
        const t = (triageByKey[projectKey(p)] || {}).tier;
        return t === 3 || t === 4 || t === 5;
      }).length;
    }
    return projects.filter((p) => p.category === label).length;
  }

  function countForSubcategory(category, sub) {
    if (sub === "All") return projects.filter((p) => p.category === category).length;
    return projects.filter((p) => p.category === category && p.subcategory === sub).length;
  }

  function updateMetrics() {
    const categories = new Set(projects.map((project) => project.category));
    if (counts.total) counts.total.textContent = String(projects.length);
    counts.launchable.textContent = String(projects.filter((project) => project.mode === "file").length);
    counts.server.textContent = String(projects.filter((project) => project.mode === "url").length);
    // Apps with tests or a recorded exemption = tier 1 (not an R check). Falls back to 0 when triage.json hasn't loaded yet.
    counts.validated.textContent = String(
      projects.filter((p) => (triageByKey[projectKey(p)] || {}).tier === 1).length
    );
    counts.categories.textContent = String(categories.size);
    const vli = counts.validated.closest ? counts.validated.closest("li") : null;
    if (vli) vli.hidden = counts.validated.textContent === "0";
  }

  // "Existing"/"New" are release-set filters, not review stages: show them last and say what they are.
  const FILTER_TEXT = { All: "All tools", Existing: "Original set", New: "Later additions" };

  function createFilterButtons() {
    filterBar.innerHTML = "";
    filterButtons = [];
    getFilters().forEach((label) => {
      const button = document.createElement("button");
      button.type = "button";
      const isActive = label === activeFilter;
      button.className = `filter-chip${isActive ? " is-active" : ""}${(label === "Existing" || label === "New") ? " filter-chip-set" : ""}`;
      button.setAttribute("aria-pressed", isActive ? "true" : "false");
      button.dataset.filter = label;
      const labelSpan = document.createElement("span"); labelSpan.textContent = FILTER_TEXT[label] || label;
      const count = document.createElement("span");
      count.className = "filter-chip-count";
      count.textContent = " (" + countForFilter(label) + ")";
      count.setAttribute("aria-hidden", "true"); // SR reads from labelSpan + aria-pressed
      button.appendChild(labelSpan);
      button.appendChild(count);
      // D1-P2-01: pluralisation — "1 tool" not "1 tools".
      const filterCount = countForFilter(label);
      button.setAttribute("aria-label", (FILTER_TEXT[label] || label) + ", " + filterCount + (filterCount === 1 ? " tool" : " tools"));
      button.addEventListener("click", function () {
        activeFilter = label;
        activeSubcategory = "All"; // top-level change resets subcategory
        filterButtons.forEach((b) => {
          const on = b.dataset.filter === activeFilter;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        renderSubcategoryBar();
        syncUrl();
        render();
      });
      filterBar.appendChild(button);
      filterButtons.push(button);
    });
    renderSubcategoryBar();
  }

  function renderSubcategoryBar() {
    let bar = document.getElementById("subcategory-bar");
    if (!bar) {
      bar = document.createElement("nav");
      bar.id = "subcategory-bar";
      bar.className = "filters subfilters";
      bar.setAttribute("aria-label", "Subcategory filter");
      // No aria-live here — re-announcing 6-12 chips on every category change is
      // verbose. The existing #results-summary live region announces the
      // post-filter result count, which is the actionable signal.
    }
    // Always re-position next to filterBar so re-runs of createFilterButtons
    // can't leave the bar orphaned (P1-01 idempotency).
    if (bar.previousElementSibling !== filterBar) {
      filterBar.parentNode.insertBefore(bar, filterBar.nextSibling);
    }
    bar.replaceChildren();
    subcategoryButtons = [];
    const subs = getSubcategories(activeFilter);
    if (!subs.length) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    subs.forEach((sub) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isActive = sub === activeSubcategory;
      btn.className = `filter-chip filter-chip-sub${isActive ? " is-active" : ""}`;
      btn.setAttribute("aria-pressed", isActive ? "true" : "false");
      btn.dataset.sub = sub;
      const labelSpan = document.createElement("span"); labelSpan.textContent = sub;
      const count = document.createElement("span");
      count.className = "filter-chip-count";
      count.textContent = " (" + countForSubcategory(activeFilter, sub) + ")";
      count.setAttribute("aria-hidden", "true");
      btn.appendChild(labelSpan);
      btn.appendChild(count);
      const subCount = countForSubcategory(activeFilter, sub);
      btn.setAttribute("aria-label", sub + ", " + subCount + (subCount === 1 ? " tool" : " tools"));
      btn.addEventListener("click", function () {
        activeSubcategory = sub;
        subcategoryButtons.forEach((b) => {
          const on = b.dataset.sub === activeSubcategory;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        syncUrl();
        render();
      });
      bar.appendChild(btn);
      subcategoryButtons.push(btn);
    });
  }

  function matchesFilter(project) {
    if (activeFilter === "All") return true;
    if (activeFilter === "Existing" || activeFilter === "New") {
      return project.collection === activeFilter.toLowerCase();
    }
    if (activeFilter === "Needs polish") {
      const t = (triageByKey[projectKey(project)] || {}).tier;
      return t === 3 || t === 4 || t === 5;
    }
    if (project.category !== activeFilter) return false;
    if (activeSubcategory && activeSubcategory !== "All") {
      return project.subcategory === activeSubcategory;
    }
    return true;
  }

  // 2026-05-25: build a per-project derived index ONCE so search can match
  // app-flow blurbs (a different short description than projects.js summary)
  // and method-paper citations (authors, titles, journal names). Lets users
  // type "GLMM", "Stijnen", "RVE", "Hedges" and find the right app.
  const _SEARCH_INDEX = new Map();   // path → " ... " lowercase haystack
  function _appKeyFromPath(p) {
    // "./forest-plot/" → "forest-plot"; "./nma-pro-v2/nma-pro-v8.0.html" → "nma-pro-v2"
    const m = String(p || "").match(/^\.\/([^\/]+)\//);
    return m ? m[1] : null;
  }
  function _extraSearchTokens(project) {
    const key = _appKeyFromPath(project.path);
    if (!key) return "";
    const parts = [key, key.replace(/-/g, " ")];   // "rare-events-glmm" → "rare events glmm"
    if (window.AlmFlow && window.AlmFlow.CATALOG && window.AlmFlow.CATALOG[key]) {
      const cat = window.AlmFlow.CATALOG[key];
      parts.push(cat.label || "", cat.blurb || "", cat.category || "", cat.kind || "");
    }
    if (window.AlmCitation && window.AlmCitation.CITATIONS && window.AlmCitation.CITATIONS[key]) {
      const cites = window.AlmCitation.CITATIONS[key];
      if (Array.isArray(cites)) {
        cites.forEach(c => {
          parts.push(c.vancouver || "", c.text || "", c.bibtex || "");
        });
      }
    }
    return parts.join(" ");
  }
  function _haystackFor(project) {
    if (_SEARCH_INDEX.has(project.path)) return _SEARCH_INDEX.get(project.path);
    const h = [
      project.name,
      project.summary,
      project.note,
      project.category,
      project.subcategory,
      project.topic,
      (project.tags || []).join(" "),
      (project.keywords || []).join(" "),
      _extraSearchTokens(project),
    ].join(" ").toLowerCase();
    _SEARCH_INDEX.set(project.path, h);
    return h;
  }
  // Search text is compared in a plain form: no accents, Greek tau/chi spelled out, superscript 2 as 2, hyphens
  // and underscores as spaces ("publication-bias" finds "publication bias", "tau2" finds the tau² pages).
  function _plain(s) {
    return String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .replace(/\u03c4/g, "tau").replace(/\u03c7/g, "chi").replace(/\u03b9/g, "i").replace(/[-_\u2010-\u2015]+/g, " ");
  }
  // Words people use for a method that the pages spell another way. Each row is one set of equivalent terms: a query
  // word that is in the set matches a page that has any of them. Single words only, in plain form.
  const _SYNONYMS = [
    ["tau", "tau2", "tausquared", "heterogeneity", "i2", "isquared"],
    ["prevalence", "proportion", "proportions", "incidence"],
    ["credible", "bayesian", "posterior", "prior"],
    ["radial", "galbraith"],
    ["labbe", "l'abbe"],
    ["beginner", "newcomer", "tutorial", "help", "spreadsheet"],
    ["trimfill", "trim"],
    ["bibtex", "citation", "citations", "reference", "references"],
    ["drawer", "bias"],
    ["sucra", "ranking", "rankings"],
  ];
  const _SYN_OF = new Map();
  _SYNONYMS.forEach((row) => row.forEach((t) => { if (!_SYN_OF.has(t)) _SYN_OF.set(t, []); _SYN_OF.get(t).push(row); }));
  const _PLAIN_INDEX = new Map();
  function _plainHaystack(project) {
    if (!_PLAIN_INDEX.has(project.path)) _PLAIN_INDEX.set(project.path, _plain(_haystackFor(project)));
    return _PLAIN_INDEX.get(project.path);
  }
  function matchesSearch(project, query) {
    if (!query) return true;
    const haystack = _plainHaystack(project);
    const words = _plain(query).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    return words.every((token) => {
      if (haystack.includes(token)) return true;
      // Only a word with no match of its own is widened, so a word that already finds pages is never diluted.
      const rows = _SYN_OF.get(token.replace(/\s+/g, ""));
      return !!rows && rows.some((row) => row.some((t) => haystack.includes(t)));
    });
  }

  function makeTag(text) {
    const span = document.createElement("span");
    span.className = "meta-tag";
    span.textContent = text;
    return span;
  }

  // DOM builder — never use innerHTML with user-controlled content. Projects.js is
  // developer-controlled but we treat it defensively per the P0-Sec5 review finding.
  // U-P1-05: stable anchor per card so deep-links like #card-forest-plot-viewer
  // round-trip on share. Slugified from project name; safe-charset only.
  function slugify(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60);
  }

  function renderCard(project) {
    const article = document.createElement("article");
    article.className = "project-card";
    if (project.featured) article.classList.add("project-card-featured");
    const slug = slugify(project.name);
    if (slug) article.id = "card-" + slug;

    const head = document.createElement("div"); head.className = "project-head";
    head.appendChild(makeThumb(project));
    const headText = document.createElement("div");
    const h3 = document.createElement("h3"); h3.textContent = project.name || "";
    headText.appendChild(h3);
    head.appendChild(headText);

    // Pill: "New App" is a freshness signal — true only when the entry was
    // added to the catalog within NEW_WINDOW_DAYS. Previously this read
    // project.collection === "new", which was set on 89 of 90 entries and
    // therefore conveyed no information. The `collection` field is preserved
    // because the top-bar filter chips ("All / Existing / New") still use it.
    const isNew = daysSince(parseAdded(project)) < NEW_WINDOW_DAYS;
    const isServer = project.mode === "server";
    const pill = document.createElement("span");
    pill.className = "pill " + (isNew ? "pill-new" : isServer ? "pill-server" : "pill-ready");
    const needsSetup = /^requires?\b[^.]*\b(install|python|server|local)/i.test((project.note || "").trim());
    pill.textContent = isNew ? "New App" : isServer ? "Needs HTTP" : project.mode === "url" ? "Hosted elsewhere" : needsSetup ? "Needs setup" : "Launchable";
    head.appendChild(pill);
    // Triage atlas — only Tier 1 is positively badged on the main grid.
    // Tiers 2–5 stay unbadged; the improvement queue is in triage.html.
    const triageRec = triageByKey[projectKey(project)];
    if (triageRec && triageRec.tier === 1) {
      const badge = document.createElement("span");
      badge.className = "tier-badge tier-badge--validated";
      badge.textContent = "Has tests";   // tier 1 comes from tests and recorded exemptions, not from agreement with R
      badge.tabIndex = 0;
      const reasons = (triageRec.reasons || []).join("\n");
      if (reasons) badge.setAttribute("data-reasons", reasons);
      badge.setAttribute("aria-label", "Has tests (not an R check) — " + (reasons || "tier 1"));
      head.appendChild(badge);
    }
    article.appendChild(head);

    // Setup requirement stays visible on the card (first sentence of the card's own note, only
    // when that note opens with Requires/Needs); the rest sits in the disclosure below.
    const firstSentence = (project.note || "").split(/(?<=[.!?])\s/)[0];
    if (firstSentence && /^(requires?|needs)\b/i.test(firstSentence)) {
      const req = document.createElement("p");
      req.className = "project-req";
      req.textContent = (firstSentence.length > 120 ? firstSentence.slice(0, 117) + "…" : firstSentence);
      article.appendChild(req);
    }

    const summary = document.createElement("p");
    summary.className = "project-summary";
    summary.textContent = project.summary || "";
    article.appendChild(summary);

    // Tags and the limits/setup note sit in a native disclosure so the card stays
    // short; the setup note is NOT clipped, it is one click away (and searchable).
    // The card shows three lines of the description, about 100 characters on the narrowest card.
    const isLong = (project.summary || "").length > 90;
    const more = document.createElement("details");
    more.className = "card-more";
    const moreSum = document.createElement("summary");
    moreSum.textContent = (project.note || isLong) ? "Full description, setup and tags" : "Tags";
    more.appendChild(moreSum);
    if (isLong) {
      const full = document.createElement("p");
      full.className = "card-full";
      full.textContent = project.summary;
      more.appendChild(full);
    }
    const tagRow = document.createElement("div");
    tagRow.className = "meta-row";
    [project.category].concat(project.tags || []).slice(0, 4).forEach((tag) => {
      if (tag) tagRow.appendChild(makeTag(tag));
    });
    more.appendChild(tagRow);
    if (project.note) {
      const note = document.createElement("div");
      note.className = "project-note";
      note.textContent = project.note;
      more.appendChild(note);
    }
    article.appendChild(more);

    const actions = document.createElement("div");
    actions.className = "project-actions";
    const href = safeHref(project.path);
    const canLaunch = !isServer && href !== "#";
    const launch = document.createElement(canLaunch ? "a" : "span");
    launch.className = "project-link project-link-primary" + (canLaunch ? "" : " project-link-disabled");
    launch.textContent = canLaunch ? "Open App" : (isServer ? "Use Local Server" : "Unavailable");
    if (canLaunch) {
      launch.href = href;
      // WCAG 2.4.4 — link purpose disambiguated for screen readers
      // WCAG 2.5.3: the accessible name must contain the visible text "Open App".
      launch.setAttribute("aria-label", "Open App: " + project.name);
      // Open external (URL-mode) cards in a new tab
      if (project.mode === "url") {
        launch.target = "_blank";
        launch.rel = "noopener noreferrer";
      }
    }
    actions.appendChild(launch);

    // Course cross-link — opens in new tab. Only rendered when project.course is set.
    if (typeof project.course === "string" && project.course) {
      const courseLink = document.createElement("a");
      courseLink.className = "project-link project-link-course";
      courseLink.href = project.course;
      courseLink.target = "_blank";
      courseLink.rel = "noopener noreferrer";
      courseLink.textContent = "Learn the theory →";
      courseLink.setAttribute("aria-label", "Learn the theory: companion course for " + project.name + " (opens in new tab)");
      more.appendChild(courseLink);
    }

    article.appendChild(actions);

    return article;
  }

  function renderFeaturedStrip() {
    if (!featuredStrip) return;
    // Featured cards render in array order, but `featuredRank` (lower first)
    // overrides — lets us pin the canonical anchor app at position 1 without
    // having to physically move it in projects.js.
    // Triage atlas teeth: a project is featured if it's Tier 1 OR has an explicit
    // featured=true flag in projects.js (backward compat for when triage.json is
    // missing or hasn't been generated yet).
    const startKeys = Array.isArray(window.HUB_STARTING_POINTS) ? window.HUB_STARTING_POINTS : [];
    const byKey = {};
    projects.forEach((p) => { byKey[hubKey(p)] = p; });
    const featured = startKeys.map((k) => byKey[k]).filter((p) => p && p.mode !== "server");
    if (!featured.length) {
      featuredStrip.hidden = true;
      featuredStrip.innerHTML = "";
      return;
    }
    featuredStrip.hidden = false;
    featuredStrip.innerHTML = "";

    const fbox = document.createElement("details");
    fbox.className = "strip-box";
    fbox.open = false;
    const heading = document.createElement("summary");
    heading.className = "featured-strip-heading";
    heading.textContent = "Recommended starting points (" + featured.length + ")";
    fbox.appendChild(heading);
    const sub = document.createElement("p");
    sub.className = "featured-strip-sub";
    sub.textContent = "Recommended starting points: hand-picked entry points, not a usage ranking. Every tool is in the list below.";
    fbox.appendChild(sub);
    featuredStrip.appendChild(fbox);

    const row = document.createElement("div");
    row.className = "featured-strip-row";
    featured.forEach((p) => {
      const href = safeHref(p.path);
      const card = document.createElement("a");
      card.className = "featured-card";
      card.href = href;
      card.appendChild(makeThumb(p, "project-thumb-lg"));
      const cardBody = document.createElement("span");
      cardBody.className = "featured-card-body";
      const cardName = document.createElement("strong");
      cardName.className = "featured-card-name";
      cardName.textContent = p.name;
      cardBody.appendChild(cardName);
      const cardCat = document.createElement("span");
      cardCat.className = "featured-card-cat";
      cardCat.textContent = p.category;
      cardBody.appendChild(cardCat);
      card.appendChild(cardBody);
      row.appendChild(card);
    });
    fbox.appendChild(row);
  }

  // Render the "Recently added" strip — top N entries by `added` date,
  // skipping anything without a parseable date. Hidden by render() when a
  // filter/search is active (it's a browse affordance, not a result).
  function renderRecentStrip() {
    if (!recentStrip) return;
    const dated = projects
      .map((p) => ({ p, d: parseAdded(p) }))
      .filter((x) => x.d && x.p.mode !== "server");
    if (!dated.length) {
      recentStrip.hidden = true;
      recentStrip.innerHTML = "";
      return;
    }
    dated.sort((a, b) => b.d.getTime() - a.d.getTime());
    const top = dated.slice(0, RECENT_STRIP_LIMIT);

    recentStrip.hidden = false;
    recentStrip.innerHTML = "";

    // Native disclosure: open on desktop, closed on phones so it does not push the catalogue down.
    const box = document.createElement("details");
    box.className = "recent-box";
    box.open = false;
    const heading = document.createElement("summary");
    heading.className = "recent-strip-heading";
    heading.textContent = "Recently added (" + top.length + ")";
    box.appendChild(heading);
    recentStrip.appendChild(box);

    const row = document.createElement("div");
    row.className = "recent-strip-row";
    top.forEach(({ p, d }) => {
      const card = document.createElement("a");
      card.className = "recent-card";
      card.href = safeHref(p.path);

      const head = document.createElement("span");
      head.className = "recent-card-head";
      head.appendChild(makeThumb(p));
      const name = document.createElement("strong");
      name.className = "recent-card-name";
      name.textContent = p.name;
      head.appendChild(name);
      card.appendChild(head);

      if (p.summary) {
        const sm = document.createElement("span");
        sm.className = "recent-card-summary";
        sm.textContent = p.summary;
        card.appendChild(sm);
      }

      const meta = document.createElement("span");
      meta.className = "recent-card-meta";
      const when = document.createElement("span");
      when.className = "recent-card-when";
      when.textContent = formatDaysAgo(daysSince(d));
      meta.appendChild(when);
      card.appendChild(meta);

      row.appendChild(card);
    });
    box.appendChild(row);
  }

  // Which stages the reader has open: render() runs again when triage.json arrives and when a search is cleared.
  const openStages = {};

  function render() {
    const query = (searchInput.value || "").trim().toLowerCase();
    const visible = projects.filter((project) => matchesFilter(project) && matchesSearch(project, query));

    grid.innerHTML = "";

    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.appendChild(document.createTextNode("No tools match the current search and filter. Try clearing one of them, or try the "));
      [["./finder/", "Method finder"], ["./workflow/", "workflow picker"], ["./courses/", "courses"]].forEach((l, i) => {
        if (i) empty.appendChild(document.createTextNode(i === 2 ? ", or the " : ", the "));
        const a = document.createElement("a"); a.href = l[0]; a.textContent = l[1]; empty.appendChild(a);
      });
      empty.appendChild(document.createTextNode("."));
      grid.appendChild(empty);
    } else {
      const frag = document.createDocumentFragment();
      const grouped = activeFilter === "All" && !query;
      grid.classList.toggle("is-grouped", grouped);
      if (grouped) {
        // One headed section per review stage so the long list has landmarks to scan and jump to.
        HUB_GROUPS.forEach((g) => {
          const members = visible.filter((p) => p.category === g.label);
          if (!members.length) return;
          const sec = document.createElement("details");
          sec.className = "group-section";
          // The stage list starts collapsed so the front door stays in view (133 cards would be ~36,000 px of scrolling);
          // clicking a stage opens it. Search and the stage chips still show everything.
          sec.open = g.id in openStages ? openStages[g.id] : false;
          sec.addEventListener("toggle", () => { openStages[g.id] = sec.open; });
          const hid = "group-" + g.id;
          const hd = document.createElement("summary"); hd.className = "group-head";
          const h = document.createElement("span");
          h.id = hid; h.className = "group-heading";
          h.setAttribute("role", "heading"); h.setAttribute("aria-level", "3");
          h.textContent = g.label + " (" + members.length + ")";
          hd.appendChild(h);
          sec.appendChild(hd);
          const inner = document.createElement("div"); inner.className = "group-grid";
          members.forEach((project) => inner.appendChild(renderCard(project)));
          sec.appendChild(inner);
          const up = document.createElement("a");
          up.className = "group-top"; up.href = "#search-input"; up.textContent = "Back to search";
          sec.appendChild(up);
          frag.appendChild(sec);
        });
        const other = visible.filter((p) => !HUB_GROUPS.some((g) => g.label === p.category));
        if (other.length) {
          const inner = document.createElement("div"); inner.className = "group-grid";
          other.forEach((project) => inner.appendChild(renderCard(project)));
          frag.appendChild(inner);
        }
      } else {
        visible.forEach((project) => frag.appendChild(renderCard(project)));
      }
      grid.appendChild(frag);
    }

    const narrowed = activeFilter !== "All" || !!query;
    resultsSummary.textContent = narrowed
      ? `${visible.length} matching tool${visible.length === 1 ? "" : "s"}`
      : `${visible.length} tools available`;
    // Hide featured strip when actively filtering / searching — it's a "browse" affordance.
    // V9-E13: use the .hidden attribute consistently (was previously mixing
    // .hidden in renderFeaturedStrip with style.display here, which created a
    // potential race where a filter-clear couldn't unhide if .hidden=true).
    if (featuredStrip) {
      const filtering = activeFilter !== "All" || !!query;
      const noFeatured = !featuredStrip.children.length;
      featuredStrip.hidden = filtering || noFeatured;
    }
    // Recent strip mirrors the featured strip's hide-when-filtering behaviour
    // for the same reason: it's a browse affordance, not a result.
    if (recentStrip) {
      const filtering = activeFilter !== "All" || !!query;
      const noDated = !projects.some((p) => parseAdded(p));
      recentStrip.hidden = filtering || noDated;
    }
  }

  // URL-state sync. ?q=foo&cat=Pairwise%20MA&sub=Pooling round-trips on share/refresh.
  function readUrlState() {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get("q") || "";
      const cat = params.get("cat") || "All";
      const sub = params.get("sub") || "All";
      if (q && searchInput) searchInput.value = q;
      const valid = new Set(getFilters());
      // Keep this deep-link pending until the asynchronous triage data arrives.
      valid.add("Needs polish");
      activeFilter = valid.has(cat) ? cat : "All";
      const validSubs = new Set(getSubcategories(activeFilter));
      activeSubcategory = validSubs.has(sub) ? sub : "All";
    } catch (_) { /* malformed URL — ignore */ }
  }
  function syncUrl() {
    try {
      const params = new URLSearchParams();
      const q = (searchInput.value || "").trim();
      if (q) params.set("q", q);
      if (activeFilter && activeFilter !== "All") params.set("cat", activeFilter);
      if (activeSubcategory && activeSubcategory !== "All") params.set("sub", activeSubcategory);
      const qs = params.toString();
      const newUrl = window.location.pathname + (qs ? "?" + qs : "") + window.location.hash;
      window.history.replaceState(null, "", newUrl);
    } catch (_) { /* history API not available — ignore */ }
  }

  // Debounce search to avoid 71-card rebuilds on every keystroke (V4-P1-27).
  let searchTimer = null;
  function onSearchInput() {
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      syncUrl();
      render();
    }, 120);
  }

  readUrlState();
  updateMetrics();
  // Initial render runs synchronously; triage is layered on top once loaded.
  // This keeps the hub usable even on networks where ./triage.json is slow.
  createFilterButtons();
  renderFeaturedStrip();
  renderRecentStrip();
  render();
  // Has the reader started to scroll or type? Then do not move the page under them.
  let touched = false;
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach(function (type) {
    window.addEventListener(type, function () { touched = true; }, { once: true, passive: true });
  });
  // A link like #card-gosh-plot: render() replaced the card the browser had scrolled to.
  // The browser's own scroll to the link is a smooth one (styles.css) and can still be running then; it would carry the
  // page on past the card. So the card is put back until it has stayed in place for ten frames.
  function showLinkedCard() {
    const id = location.hash.startsWith("#card-") && location.hash.slice(1);
    let still = 0, left = 180; // about three seconds at most
    (function place() {
      const card = !touched && id && location.hash.slice(1) === id && document.getElementById(id);
      if (!card) return;
      const sec = left === 180 && card.closest ? card.closest("details.group-section") : null;
      if (sec) sec.open = true;
      const before = window.scrollY;
      card.scrollIntoView({ behavior: "instant", block: "start" });
      still = Math.abs(window.scrollY - before) < 1 ? still + 1 : 0;
      if (still < 10 && --left > 0) requestAnimationFrame(place);
    })();
  }
  loadTriage().then(function () {
    // Re-render the parts that depend on tier data.
    if (!getFilters().includes(activeFilter)) activeFilter = "All";
    createFilterButtons();
    updateMetrics();
    renderFeaturedStrip();
    render();
    showLinkedCard();
    if (document.readyState !== "complete") window.addEventListener("load", showLinkedCard, { once: true });
  });

  searchInput.addEventListener("input", onSearchInput);
  // E6: clear pending timer on pagehide so we don't fire after navigation away.
  window.addEventListener("pagehide", function () {
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
  });

  // U-P2-01: "/" focuses the search input (GitHub-style power-user shortcut).
  // Ignored when the user is already typing in any form field, when a
  // modifier is held, or when the slash is the first char of intentional
  // input (e.g., regex search).
  window.addEventListener("keydown", function (e) {
    if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (!searchInput) return;
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  });
})();
