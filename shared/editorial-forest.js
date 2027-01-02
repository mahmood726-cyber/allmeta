/* shared/editorial-forest.js — makes the forest plot on "Analyse my data" an annotated, explorable figure.
 * It only adds to what the page already drew (#forest-figure, made by AlmPlanFigures.forest): a title and a one-line
 * guide, hover / tap / keyboard highlighting of one study, and a note under the chart that says, in words, what the
 * highlighted row is (its effect, interval and share of the weight) or what the pooled diamond means. No number is
 * computed here: effect and interval come from the chart's own row titles, the weight from the table on the page. */
(function () {
  "use strict";
  var RATIO = /ratio|odds|hazard|rate/i, DIFF = /difference|mean|smd|hedges|cohen|correlation/i;
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }

  function enhance(fig) {
    if (!fig || fig.getAttribute("data-ed") === "1") return;
    var svg = fig.querySelector("svg"); if (!svg) return;
    fig.setAttribute("data-ed", "1");
    var panel = fig.closest(".panel") || fig.parentNode, big = panel.querySelector(".big"), bigText = big ? big.textContent : "";
    var weights = {}, tab = panel.querySelector("table");
    if (tab) Array.prototype.forEach.call(tab.querySelectorAll("tbody tr"), function (tr) { var td = tr.children; if (td.length >= 4) weights[td[0].textContent.trim()] = parseFloat(td[3].textContent); });
    var rows = Array.prototype.filter.call(svg.querySelectorAll("g"), function (g) { return g.querySelector(":scope > title"); });
    if (!rows.length) return;
    var wrap = el("figure", "ed-figure"); wrap.style.margin = "1rem 0 1.2rem";
    wrap.appendChild(el("h3", "ed-figure-title", "How the studies add up"));
    wrap.appendChild(el("p", "ed-figure-sub", "Each square is one study and each line its 95% interval. Larger squares carry more weight. The diamond is the pooled result. Hover over a row, or tap it, for a closer look."));
    fig.parentNode.insertBefore(wrap, fig); wrap.appendChild(fig);
    var note = el("div", "ed-note"); note.setAttribute("role", "status"); note.setAttribute("aria-live", "polite");
    var idle = function () { note.textContent = ""; note.appendChild(el("b", null, "Reading the chart")); note.appendChild(el("span", "ed-hint", "Nothing selected. Point at a study to see its numbers and how much it counts.")); };
    idle(); wrap.appendChild(note);

    // Save the chart: the colours are resolved to plain values so the file looks the same outside the page.
    function plainSvg() {
      var cs = getComputedStyle(svg), clone = svg.cloneNode(true), vb = svg.viewBox.baseVal;
      var all = [clone].concat(Array.prototype.slice.call(clone.querySelectorAll("*")));
      all.forEach(function (n) { ["fill", "stroke", "style"].forEach(function (a) { var v = n.getAttribute(a); if (v && v.indexOf("var(") >= 0) n.setAttribute(a, v.replace(/var\((--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, function (m, name, fb) { return cs.getPropertyValue(name).trim() || (fb || "").trim() || "#000"; })); }); });
      Array.prototype.forEach.call(clone.querySelectorAll("title"), function (t) { t.parentNode.removeChild(t); });
      clone.removeAttribute("style"); clone.setAttribute("width", vb.width * 2); clone.setAttribute("height", vb.height * 2);
      clone.setAttribute("font-family", "Helvetica, Arial, sans-serif");
      var bg = document.createElementNS("http://www.w3.org/2000/svg", "rect"); bg.setAttribute("width", "100%"); bg.setAttribute("height", "100%"); bg.setAttribute("fill", "#fff"); clone.insertBefore(bg, clone.firstChild);
      clone.querySelectorAll("text").forEach(function (t) { if (!t.getAttribute("fill")) t.setAttribute("fill", "#121212"); });
      return { xml: new XMLSerializer().serializeToString(clone), w: vb.width * 2, h: vb.height * 2 };
    }
    function save(blob, name) { var u = URL.createObjectURL(blob), a = el("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1500); }
    var bar = el("div", "row"); bar.style.margin = ".5rem 0 0";
    var bs = el("button", null, "Save chart as SVG"), bp = el("button", null, "Save chart as PNG"); bs.type = bp.type = "button";
    bs.addEventListener("click", function () { save(new Blob([plainSvg().xml], { type: "image/svg+xml" }), "forest-plot.svg"); });
    bp.addEventListener("click", function () {
      var o = plainSvg(), img = new Image(), u = URL.createObjectURL(new Blob([o.xml], { type: "image/svg+xml" }));
      img.onload = function () { var c = el("canvas"); c.width = o.w; c.height = o.h; c.getContext("2d").drawImage(img, 0, 0); URL.revokeObjectURL(u); c.toBlob(function (b) { if (b) save(b, "forest-plot.png"); }); };
      img.src = u;
    });
    bar.appendChild(bs); bar.appendChild(bp); wrap.appendChild(bar);
    var pinned = null;
    function describe(g) {
      var t = g.querySelector(":scope > title").textContent, i = t.indexOf(": "), name = i < 0 ? t : t.slice(0, i), ci = i < 0 ? "" : t.slice(i + 2), pool = /^pooled/i.test(name);
      note.textContent = ""; note.appendChild(el("b", null, pool ? "The pooled result" : "One study"));
      if (pool) {
        var nul = RATIO.test(bigText) ? 1 : DIFF.test(bigText) ? 0 : null, m = ci.match(/(-?[\d.]+)\s*(?:\(|\[)?\s*(?:95% )?(?:CI )?(-?[\d.]+)\s*(?:to|,|–|-)\s*(-?[\d.]+)/), s = name + ": " + ci + ". ";
        if (m && nul !== null) { var lo = parseFloat(m[2]), hi = parseFloat(m[3]); s += lo > nul || hi < nul ? "The interval does not include " + nul + " (no effect), so on average the studies are not compatible with no difference. " : "The interval includes " + nul + " (no effect), so on average the studies do not rule out no difference. "; }
        s += "It is an average across studies that differ from one another; the prediction interval, where shown, is the range to expect in a new setting.";
        note.appendChild(document.createTextNode(s));
      } else {
        var w = weights[name.trim()], s2 = name + ": " + ci + ".";
        note.appendChild(document.createTextNode(s2 + (isFinite(w) ? " This study carries " + w.toFixed(1) + "% of the weight in the pooled result." : "")));
        if (isFinite(w)) { var bar = el("span", "ed-bar"), f = el("i"); f.style.width = Math.min(100, w * 2.5) + "%"; bar.appendChild(f); bar.setAttribute("aria-hidden", "true"); note.appendChild(bar); }
      }
    }
    function show(g) { wrap.classList.add("ed-active"); rows.forEach(function (r) { r.classList.toggle("ed-on", r === g); }); describe(g); }
    function clear() { if (pinned) { show(pinned); return; } wrap.classList.remove("ed-active"); rows.forEach(function (r) { r.classList.remove("ed-on"); }); idle(); }
    rows.forEach(function (g) {
      g.classList.add("ed-row"); g.setAttribute("tabindex", "0"); g.setAttribute("role", "button");
      g.addEventListener("mouseenter", function () { show(g); }); g.addEventListener("mouseleave", clear);
      g.addEventListener("focus", function () { show(g); }); g.addEventListener("blur", clear);
      g.addEventListener("click", function () { pinned = pinned === g ? null : g; if (pinned) show(g); else clear(); });
      g.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pinned = pinned === g ? null : g; if (pinned) show(g); else clear(); } });
    });
  }
  function scan() { enhance(document.getElementById("forest-figure")); }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState !== "loading") scan(); else document.addEventListener("DOMContentLoaded", scan);
})();
