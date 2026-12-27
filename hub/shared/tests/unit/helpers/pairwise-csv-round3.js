// The CSV importer of Pairwise AI (81000ab2, Pairwiseai/app.js) at round 3 (review of #906/#926), kept as a control: its schema depended on the cells, so
// one malformed row changed how the others were read. It must fail the row-independence property. Do not edit.
function pairwiseCsvColumns(header, rows) {
  const low = header.map(h => String(h).trim().toLowerCase().replace(/"/g, "")),
    tok = low.map(h => h.replace(/[^a-z0-9]+/g, "_").replace(/^(events?|n|total)(t|c|1|2)i?$/, "$1_$2").split("_").filter(x => x)),
    has = (w, re) => w.some(x => re.test(x)),
    T = /^(t|tx|trt|treat.*|exp|experimental|int|interv.*|active|1)$/,
    C = /^(c|ctl|ctrl|control.*|comp.*|plac.*|2)$/,
    E = /^(events?|deaths?|cases?)$/,
    N = /^(n|totals?|size|sample|patients|participants)$/,
    // a column holds counts when each of its cells is a whole number or blank; a range such as 0.2-0.9, or text, is not
    count = j => (rows || []).every(r => pairwiseCsvCount(r[j])),
    // metafor's cells only when ai, bi, ci and di are all there, all hold counts, and the file gives no totals;
    // otherwise bi is the control events, as the importer always read it
    cells = ["ai", "bi", "ci", "di"].every(x => low.includes(x) && count(low.indexOf(x))) &&
      !["n1", "n2", "n1i", "n2i", "n_t", "n_c"].some(x => low.includes(x)),
    // the names the importer always read come first, then metafor's other names and names such as "Control N"
    old = { et: ["events_t", "ai"], nt: ["n_t", "n1"], ec: cells ? ["events_c"] : ["events_c", "bi"], nc: ["n_c", "n2"] },
    // ci is the control events in metafor's cells, and in metafor's ai, n1i, ci, n2i (no bi) when it holds counts
    named = { et: [], nt: ["n1i"], ec: cells || !low.includes("bi") && count(low.indexOf("ci")) ? ["ci"] : [], nc: ["n2i"] },
    arm = (f, ev, a, b) => {
      const i = low.findIndex(h => old[f].includes(h));
      return i >= 0 ? i : low.findIndex((h, i) => named[f].includes(h) || (ev ? has(tok[i], E) && !has(tok[i], /^(non|no|without)$/) : has(tok[i], N) && !has(tok[i], E)) && has(tok[i], a) && !has(tok[i], b))
    },
    label = low.findIndex(h => /study|name|author/.test(h));
  return [label >= 0 ? label : low.findIndex(h => /^trial$/.test(h)), arm("et", !0, T, C), arm("nt", !1, T, C), arm("ec", !0, C, T), arm("nc", !1, C, T), cells ? low.indexOf("bi") : -1, cells ? low.indexOf("di") : -1]
}
function pairwiseCsvCount(v) {
  return /^(\d+(\.0*)?)?$/.test(String(null == v ? "" : v).trim().replace(/"/g, ""))
}
function pairwiseCsvImport(text) {
  const lines = text.split("\n").filter(e => e.trim());
  if (lines.length < 2) return null;
  const sep = text.includes("\t") ? "\t" : ",",
    table = lines.slice(1).map(e => e.split(sep).map(e => e.trim().replace(/"/g, ""))).filter(t => t.length >= 5),
    [r, o, l, d, c, b, di] = pairwiseCsvColumns(lines[0].split(sep), table),
    sumT = l < 0 && o >= 0 && b >= 0, sumC = c < 0 && d >= 0 && di >= 0,
    used = [o >= 0 ? o : 1, d >= 0 ? d : 3].concat(sumT ? [b] : [l >= 0 ? l : 2], sumC ? [di] : [c >= 0 ? c : 4]),
    rows = [], skipped = [];
  table.forEach(t => {
    if (!used.every(k => pairwiseCsvCount(t[k]))) return void skipped.push(r >= 0 ? t[r] : t[0]);
    const int = k => parseInt(t[k]) || 0,
      n = int(o >= 0 ? o : 1), a = sumT ? n + int(b) : int(l >= 0 ? l : 2),
      s = int(d >= 0 ? d : 3), i = sumC ? s + int(di) : int(c >= 0 ? c : 4);
    (a > 0 || i > 0) && rows.push({ name: r >= 0 ? t[r] : t[0], events_t: n, n_t: a, events_c: s, n_c: i })
  });
  const byPlace = o < 0 || l < 0 && !sumT || d < 0 || c < 0 && !sumC;
  return {
    rows, byPlace, skipped,
    note: (byPlace ? ". Some columns were not recognised by name and were read by their place (study, events T, N T, events C, N C): check the table" : "") +
      (skipped.length ? `. Left out ${skipped.length} row(s) with a count that is not a whole number: ${skipped.join(", ")}` : "") + (byPlace || skipped.length ? "." : "")
  }
}
