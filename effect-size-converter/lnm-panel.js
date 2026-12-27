/* Panel for lnM (Nakagawa et al. 2026). All maths is in lnm.js. User text and results are written with textContent only. */
(function () {
  "use strict";
  const L = window.AlmLnM;
  const FIELDS = {
    independent: [["m1", "Group 1 mean"], ["m2", "Group 2 mean"], ["sd1", "Group 1 SD"], ["sd2", "Group 2 SD"], ["n1", "Group 1 n"], ["n2", "Group 2 n"]],
    paired: [["m1", "Condition 1 mean"], ["m2", "Condition 2 mean"], ["sd1", "Condition 1 SD"], ["sd2", "Condition 2 SD"], ["n1", "Number of pairs"], ["r", "Within-pair correlation r"]]
  };
  const EXAMPLES = {
    independent: "Study A, 10, 2, 30, 7, 3, 30\nStudy B, 11.5, 1.76, 14, 12.1, 1.66, 12\nStudy C, 100, 15, 60, 92, 12, 55\nStudy D, 0, 1, 10, 0.46, 1, 10",
    paired: "Study A, 10, 2, 7, 3, 30, 0.5\nStudy B, 5, 1, 5.1, 1, 40, 0.6\nStudy C, 2, 1, 3, 1.6, 12, 0.3"
  };
  const HEAD = ["Study", "MSB / MSW", "Plug-in lnM", "Delta variance", "Mean of valid draws", "lnM (yi)", "Variance (vi)", "SE", "95% CI", "Simulation error of yi", "Undefined draws", "|SMD| equivalent", "Rule for yi"];

  function fmt(x) {                      // 4 decimals, or 3 significant digits when that would hide the value
    if (x === null || !Number.isFinite(x)) return "—";
    if (x === 0) return "0";
    const a = Math.abs(x);
    return a >= 1e6 || a < 1e-6 ? x.toExponential(2) : a < 0.01 ? String(Number(x.toPrecision(3))) : a >= 1000 ? x.toFixed(1) : x.toFixed(4);
  }
  function pct(x) { return x === 0 ? "0%" : x < 0.001 ? "< 0.1%" : x > 0.999 && x < 1 ? "> 99.9%" : (100 * x).toFixed(1) + "%"; }
  // Copied text may be opened in a spreadsheet: no separators inside a label, and no label that starts a formula.
  function safeLabel(s) { const t = String(s).replace(/[,;\t\r\n"]+/g, " ").trim(); return /^[=+\-@]/.test(t) ? "'" + t : t; }
  function copyText(rows, format) {
    const ok = rows.filter(r => r.res && r.res.ok);
    return ok.map(r => {
      const y = String(Number(r.res.yi.toPrecision(8))), v = String(Number(r.res.vi.toPrecision(8))), s = String(Number(r.res.sei.toPrecision(8))), l = safeLabel(r.label);
      return format === "vi" ? [l, y, v].join(", ") : format === "se" ? [l, y, s].join(", ") : [y, s, l].join(", ");
    }).join("\n");
  }

  function init() {
    const root = document.getElementById("lnm-panel");
    if (!root || !L) return;
    const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids); return e; };
    const label = (text, control, hint) => { const l = make("label", {}, make("span", { className: "lbl", textContent: text }), control); if (hint) l.append(make("span", { className: "hint", textContent: hint })); return l; };
    const select = (id, opts) => { const s = make("select", { id }); opts.forEach(([v, t]) => s.append(make("option", { value: v, textContent: t }))); return s; };
    const button = (id, text) => make("button", { type: "button", id, className: "primary", textContent: text });
    const design = select("lnm-design", [["independent", "Independent groups"], ["paired", "Paired (same units measured twice)"]]);
    const mode = select("lnm-mode", [["one", "One comparison"], ["many", "Several studies (paste rows)"]]);
    const point = select("lnm-point", [["paper", "Paper, eq 12 and 13 (bias-corrected)"], ["mean", "Mean of valid draws (as orchaRd 2.2.1)"]]);
    const draws = make("input", { id: "lnm-draws", type: "number", step: "1000", min: "1000", max: "1000000", value: String(L.DEFAULTS.draws) });
    const seed = make("input", { id: "lnm-seed", type: "number", step: "1", min: "0", value: String(L.DEFAULTS.seed) });
    const one = make("div", { id: "lnm-one", className: "grid-2" }), many = make("div", { id: "lnm-many", hidden: true });
    const area = make("textarea", { id: "lnm-rows", rows: 7, spellcheck: false });
    area.style.cssText = "width:100%;font:0.8rem ui-monospace,Consolas,monospace;background:var(--input-bg);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:0.4rem";
    const areaHint = make("span", { className: "hint" });
    many.append(make("label", {}, make("span", { className: "lbl", textContent: "Rows" }), area, areaHint));
    const settings = make("div", { className: "grid-2" }, label("Design", design), label("Input", mode), label("Point estimate", point, "Both use the same variance. Both are in the table."),
      label("Valid bootstrap draws", draws, "Drawing goes on until this many are defined."), label("Random seed", seed, "The same seed and numbers give the same result."));
    const msg = make("div", { id: "lnm-msg" }), out = make("div", { id: "lnm-out" });
    msg.setAttribute("role", "status"); msg.setAttribute("aria-live", "polite");
    const go = button("lnm-compute", "Compute lnM"), ex = button("lnm-example", "Load example");
    const actions = make("div", {}, go, ex); actions.style.cssText = "display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.5rem";
    const box = make("div", {}, settings, one, many, actions); box.style.maxWidth = "46rem";
    const cite = make("a", { href: "https://doi.org/10.1111/ele.70428", textContent: "Nakagawa et al. 2026, Ecology Letters, doi 10.1111/ele.70428" });
    const limits = make("div", { className: "note" });
    limits.append(make("strong", { textContent: "Limits. " }),
      "lnM = 0 does not mean no difference: it means an |SMD| of about 1.41. A test of lnM against 0 does not test whether the groups differ. If the true difference is zero, the true lnM is minus infinity, so the number shown then mostly reflects the study size. In our simulated meta-analyses of 20 studies with no true difference, lnM pooled on average to an |SMD| equivalent of 0.27, and the lower limit was above 0.1 in 97% of them. Funnel or Egger-type tests on lnM gave false alarms in 7% to 94% of simulated meta-analyses without publication bias (up to 100% with the mean of valid draws). When direction is known, pooling the signed SMD and then taking its size was as accurate or more accurate. If effects differ between studies, take the average size from the pooled mean and tau together (mean of the folded normal): the absolute value of the pooled mean alone is too small, near 0 when effects go both ways.");
    root.append(make("h2", { textContent: "Size of a difference, ignoring its direction (lnM)" }),
      make("p", { className: "hint", textContent: "lnM is the log of the between-group SD over the within-group SD. It measures how far apart two means are, whichever is larger, and gives a yi and vi for each study that other pages can pool." }),
      box, msg, out, limits, make("p", { className: "hint" }, "Method: ", cite, ". Authors' R code: function magnitude_effects in the orchaRd package."));
    root.querySelector("p.hint").style.margin = "0 0 0.6rem";

    let run = 0;
    const say = (text, bad) => { msg.className = text ? (bad ? "note err" : "note") : ""; msg.textContent = text; };
    function clear(text, bad) { run++; api.result = null; out.textContent = ""; say(text || "", bad); }
    function fields() {
      one.textContent = "";
      FIELDS[design.value].forEach(([k, t]) => one.append(label(t, make("input", { id: "lnm-" + k, type: "number", step: k[0] === "n" ? "1" : "any" }))));
      areaHint.textContent = (design.value === "paired" ? "study, mean 1, SD 1, mean 2, SD 2, pairs, r" : "study, mean 1, SD 1, n 1, mean 2, SD 2, n 2") + ". One study per line; commas, semicolons or tabs; decimal point only.";
    }
    const readNumber = e => e.validity.badInput || e.value.trim() === "" ? NaN : Number(e.value);
    function show(rows, o) {
      out.textContent = "";
      const body = make("tbody"), table = make("table", {}, make("thead", {}, make("tr", {}, ...HEAD.map(h => make("th", { scope: "col", textContent: h })))), body);
      table.setAttribute("aria-label", "lnM results");
      rows.forEach((r, i) => {
        const tr = make("tr"), td = (text, q, v) => { const c = make("td", { textContent: text }); if (q) { c.dataset.q = q; c.dataset.value = String(v); } tr.append(c); return c; };
        tr.dataset.row = String(i); td(r.label);
        if (!r.res || !r.res.ok) td("Not computed: " + (r.error || r.res.reason)).colSpan = HEAD.length - 1;
        else {
          const s = r.res;
          td(fmt(s.F)); td(s.defined ? fmt(s.lnM) : "undefined", "plugin", s.lnM); td(s.defined ? fmt(s.varDelta) : "undefined", "vdelta", s.varDelta);
          td(fmt(s.bootMean), "mean", s.bootMean); td(fmt(s.yi) + (s.nearBoundary ? " *" : ""), "yi", s.yi); td(fmt(s.vi), "vi", s.vi); td(fmt(s.sei), "sei", s.sei);
          td(fmt(s.lb) + " to " + fmt(s.ub)); td(fmt(s.mcseYi), "mcse", s.mcseYi); td(pct(s.undefinedShare), "undef", s.undefinedShare); td(fmt(s.dEq), "deq", s.dEq);
          td(s.rule === "eq 12" ? "Bias-corrected (eq 12)" : s.rule === "eq 13" ? "Mean of valid draws (eq 13)" : "Mean of valid draws");
        }
        body.append(tr);
      });
      const wrap = make("div", { className: "table-scroll", tabIndex: 0 }, table); wrap.setAttribute("role", "region"); wrap.setAttribute("aria-label", "lnM results, scrollable"); wrap.style.marginTop = "0.6rem";
      out.append(wrap);
      const ok = rows.filter(r => r.res && r.res.ok), notes = [];
      const undef = ok.filter(r => !r.res.defined).length, near = ok.filter(r => r.res.nearBoundary).length;
      if (undef) notes.push("Plug-in undefined in " + undef + " of " + ok.length + ": the between-group mean square is not above the within-group one. The value shown is the mean of the valid bootstrap draws (eq 13); the paper says its accuracy cannot be checked.");
      if (near) notes.push("* " + near + " of " + ok.length + " close to the undefined region: the plug-in value there falls towards minus infinity and the bias correction doubles that, so yi can be extreme. " + (o.point === "paper" ? "Compare with the mean of valid draws." : "Here yi is the mean of valid draws, which avoids this."));
      if (ok.length) notes.push("Undefined draws were discarded, as in the paper, and drawing went on until " + o.draws.toLocaleString("en") + " were valid or the limit was reached. Seed " + o.seed + ". Simulation error is the standard error of yi from using a finite number of draws.");
      if (notes.length) { const u = make("ul", { className: "hint", id: "lnm-notes" }); notes.forEach(n => u.append(make("li", { textContent: n }))); out.append(u); }
      if (ok.length) {
        const fmtSel = select("lnm-format", [["vi", "study, yi, vi"], ["se", "study, yi, SE"], ["infl", "yi, SE, study"]]);
        const box2 = make("textarea", { id: "lnm-copy", readOnly: true, rows: Math.min(8, ok.length + 1), value: copyText(rows, "vi") });
        box2.style.cssText = area.style.cssText;
        const copy = button("lnm-copy-btn", "Copy"), said = make("span", { className: "hint", id: "lnm-copied" }); said.setAttribute("role", "status");
        fmtSel.addEventListener("change", e => { e.stopPropagation(); box2.value = copyText(rows, fmtSel.value); said.textContent = ""; });
        copy.addEventListener("click", async () => {
          try { await navigator.clipboard.writeText(box2.value); said.textContent = "Copied."; }
          catch (_) { box2.focus(); box2.select(); said.textContent = "Press Ctrl+C (or Cmd+C) to copy the selected text."; }
        });
        const c = make("div", {}, label("Copy for another page, as", fmtSel, "Studies that were not computed are left out. On the other page choose an analysis scale without exponentiating."), label("Text to copy", box2), copy, said);
        c.style.cssText = "max-width:46rem;margin-top:0.6rem"; out.append(c);
      }
    }
    function compute() {
      clear(""); const mine = run; let rows, o;
      try {
        if (mode.value === "many") rows = L.parseRows(area.value, design.value);
        else { const input = { design: design.value }; FIELDS[design.value].forEach(([k]) => { input[k] = readNumber(document.getElementById("lnm-" + k)); }); rows = [{ label: "This comparison", input }]; }
        o = { draws: readNumber(draws), seed: readNumber(seed), point: point.value };
        if (!Number.isFinite(o.draws)) throw new RangeError("Enter the number of valid bootstrap draws.");
        if (!Number.isFinite(o.seed)) throw new RangeError("Enter a random seed.");
        L.checkOptions(o);
      } catch (e) { if (!(e instanceof RangeError)) throw e; clear("Refused: " + e.message, true); return; }
      let i = 0;
      (function slice() {                 // a few rows at a time, so the page stays responsive
        if (mine !== run) return;
        const t = performance.now();
        while (i < rows.length && performance.now() - t < 40) {
          const r = rows[i++];
          if (r.error) continue;
          try { r.res = L.safe(r.input, o); } catch (e) { if (!(e instanceof RangeError)) throw e; r.error = e.message; }
        }
        if (i < rows.length) { say("Computing: " + i + " of " + rows.length + " studies."); setTimeout(slice, 0); return; }
        const good = rows.filter(r => r.res && r.res.ok).length;
        if (rows.length === 1 && !good) { clear("Refused: " + (rows[0].error || rows[0].res.reason), true); return; }
        show(rows, o); api.result = { rows, options: o };
        say("lnM computed for " + good + " of " + rows.length + (rows.length === 1 ? " comparison." : " studies.") + (good < rows.length ? " The others are listed with the reason." : ""), good === 0);
      })();
    }
    const stale = () => { if (api.result || msg.textContent) clear("Inputs changed: press Compute lnM again."); };
    box.addEventListener("input", stale);
    design.addEventListener("change", () => { fields(); stale(); });
    mode.addEventListener("change", () => { one.hidden = mode.value !== "one"; one.style.display = one.hidden ? "none" : ""; many.hidden = mode.value !== "many"; stale(); });
    point.addEventListener("change", stale);
    go.addEventListener("click", compute);
    ex.addEventListener("click", () => {
      if (mode.value === "many") area.value = EXAMPLES[design.value];
      else { const v = L.parseRows(EXAMPLES[design.value], design.value)[0].input; FIELDS[design.value].forEach(([k]) => { document.getElementById("lnm-" + k).value = String(v[k]); }); }
      clear("Example numbers loaded (invented). Press Compute lnM.");
    });
    fields();
  }
  const api = { result: null, copyText, fmt, pct, init };
  window.AlmLnMPanel = api;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
