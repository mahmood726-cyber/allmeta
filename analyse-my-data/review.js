/* The "your review" part of Analyse my data: keeps each outcome in this browser (shared/review-path.js), lists the outcomes,
 * points to the separate pages with the data in them, and writes the package of data, figures, words and R code. */
(function () {
  "use strict";
  var R = window.AlmReview, K = window.AlmPlanPackage, $ = function (id) { return document.getElementById(id); };
  var current = null, isExample = false, open = null; // current: id of the outcome in the box, null while it is new; open: page.js's way to show an outcome
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function btn(text, fn, id) { var b = el("button", null, text); b.type = "button"; if (id) b.id = id; b.addEventListener("click", fn); return b; }
  function panel(title) { var p = el("div", "panel"); p.appendChild(el("h2", null, title)); return p; }

  function list() {
    var host = $("review"), all = R.list().filter(function (o) { return o.id !== R.EXAMPLE; }); host.textContent = ""; host.hidden = !all.length; if (!all.length) return;
    var p = panel("Your review"), ul = el("ul"); p.appendChild(ul);
    all.forEach(function (o) {
      var li = el("li"), t = el("span", null, o.name); if (o.id === current) li.setAttribute("aria-current", "true"); li.appendChild(t); t.appendChild(el("span", "hint", " " + (o.countText || o.k + (o.k === 1 ? " study" : " studies"))));
      if (o.id !== current) { var b = btn("Open", function () { if (!b.dataset.sure && window.AlmPlanUI && window.AlmPlanUI.unrun && window.AlmPlanUI.unrun()) { b.dataset.sure = "1"; b.textContent = "Discard the plan changes you have not run, and open?"; b.setAttribute("aria-label", "Discard the plan changes you have not run, and open " + o.name); return; } open(R.get(o.id)); }); b.setAttribute("aria-label", "Open " + o.name); li.appendChild(b); }
      var x = btn("Remove", function () { if (x.dataset.sure) { R.remove(o.id); if (current === o.id) current = null; list(); $("data").focus(); return; } x.dataset.sure = "1"; x.textContent = "Remove for good?"; }); x.setAttribute("aria-label", "Remove " + o.name); x.addEventListener("blur", function () { delete x.dataset.sure; x.textContent = "Remove"; x.setAttribute("aria-label", "Remove " + o.name); });
      x.addEventListener("click", function () { if (x.dataset.sure) x.setAttribute("aria-label", "Remove " + o.name + " for good?"); });
      li.appendChild(x); ul.appendChild(li);
    });
    p.appendChild(btn("Add another outcome", function () { fresh(false); $("clear").click(); $("data").focus(); }, "outcome-new")); host.appendChild(p);
  }
  // The box now holds other data: a pasted table, a file, an example or nothing. The saved outcome stays as it is.
  function fresh(example) { current = null; isExample = !!example; $("outcome-name").value = ""; list(); }

  // c: { text, table, det, fx, design, and plan with out, or result: { est, lo, hi } }. Keeps the outcome and returns it.
  function keep(c) {
    var name = $("outcome-name").value.trim(), o;
    if (isExample) current = R.EXAMPLE; else if (!current || current === R.EXAMPLE) current = R.newId();
    name = isExample ? name || "Example data" : R.freeName(name, current);
    if (!isExample) $("outcome-name").value = name;
    o = R.outcome({ id: current, name: name, text: c.text, table: c.table, det: c.det, fx: c.fx, design: c.design, plan: c.plan, out: c.out, model: c.model });
    var was = R.get(current); if (!c.plan && was && was.text === c.text) o.plan = was.plan; // the standard analysis does not undo a plan made earlier
    if (c.result && ["binary", "continuous", "effect-se", "effect-ci"].indexOf(c.det.type) >= 0) o.result = { est: c.result.est, lo: c.result.lo, hi: c.result.hi, say: "" };
    var ok = R.save(o); list(); return ok ? o : null;
  }

  function next(o) {
    var p = panel("Go further on a separate page"); p.id = "next";
    if (!o) { p.appendChild(el("div", "msg warn", "This browser did not let the page keep your data, so the separate pages cannot open with them. Private browsing or full storage can cause this.")); return p; }
    p.appendChild(el("p", null, "Each page opens in a new tab with your data already in it."));
    var g = R.pagesFor(o);
    g.groups.forEach(function (x) {
      p.appendChild(el("h3", null, x.title)); var ul = el("ul"); x.links.forEach(function (l) { var li = el("li"), a = el("a", null, l.label); a.href = l.href; a.target = "_blank"; a.rel = "noopener"; li.appendChild(a); li.appendChild(document.createTextNode(". " + l.why)); ul.appendChild(li); }); p.appendChild(ul);
    });
    if (!g.groups.length) p.appendChild(el("p", "hint", "No separate page can take this kind of data yet."));
    if (g.held.length) p.appendChild(el("p", "hint", "Not listed: " + g.held.join(", ") + ". They need about 10 studies to say anything useful; you have " + (o.countText || o.k) + "."));
    return p;
  }

  function pack(o, text, get) {
    var p = panel("Take it all with you"), st = el("p", "hint"), b = btn("Download everything (.zip)", function () {
      b.disabled = true; st.textContent = "Drawing the figures...";
      var c = get(); c.name = (o && o.name) || "Meta-analysis"; c.text = text; c.build = window.AlmBuildInfo || null;
      K.zip(c).then(function (z) {
        var u = URL.createObjectURL(new Blob([z], { type: "application/zip" })), a = el("a"); a.href = u; a.download = (c.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "meta-analysis") + ".zip"; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 1500);
        st.textContent = c.rcheck ? "Downloaded, with the check in R." : "Downloaded. Run the check in R first if you want its result in the file.";
      }).catch(function (e) { st.textContent = "The file could not be made: " + e.message; }).then(function () { b.disabled = false; });
    }, "package-dl");
    b.className = "primary"; st.id = "package-status"; st.setAttribute("role", "status"); p.id = "package";
    p.appendChild(el("p", null, "One file with your data, the plan, every figure, the methods and results in words, and the R script.")); p.appendChild(b); p.appendChild(st); return p;
  }

  $("data").addEventListener("paste", function () { var t = $("data"); if (t.selectionStart === 0 && t.selectionEnd === t.value.length) fresh(false); });
  $("outcome-name").addEventListener("change", function () { var o = current && R.get(current); if (!o || isExample) return; o.name = $("outcome-name").value = R.freeName($("outcome-name").value, current); R.save(o); list(); });
  window.AlmReviewUI = {
    fresh: fresh, keep: keep, next: next, pack: pack,
    current: function () { return current && R.get(current); },
    start: function (show) { open = function (o) { if (!o) { list(); return; } current = o.id; isExample = o.id === R.EXAMPLE; $("outcome-name").value = isExample ? "" : o.name; list(); show(o); }; list(); var id = new URLSearchParams(location.search).get("review"); if (id && R.get(id)) open(R.get(id)); }
  };
})();
