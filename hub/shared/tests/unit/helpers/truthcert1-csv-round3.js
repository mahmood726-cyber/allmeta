// The CSV importer of Truthcert1 (a3538696, Truthcert1/app.min.js) at round 3 (review of #906/#926), kept as a control: its schema depended on the cells, so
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
function pairwiseCsvRows(text) {
  text = text.replace(/^\uFEFF/, "");
  const first = text.split(/\r?\n/).find(l => l.trim()) || "",
    sep = first.includes("\t") ? "\t" : first.includes(",") ? "," : ";",
    table = [];
  let row = [], cell = "", quoted = !1;
  const endCell = () => { row.push(cell.trim()), cell = "" },
    endRow = () => { endCell(), row.some(x => x) && table.push(row), row = [] };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) '"' !== ch ? cell += ch : '"' === text[i + 1] ? (cell += ch, i++) : quoted = !1;
    else if ('"' === ch) quoted = !0;
    else if (ch === sep) endCell();
    else if ("\n" === ch) endRow();
    else "\r" !== ch && (cell += ch)
  }
  endRow();
  if (!table.length) return null;
  const keys = table[0].map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")),
    need = { binary: ["events_t", "n_t", "events_c", "n_c"], continuous: ["mean_t", "sd_t", "n_t", "mean_c", "sd_c", "n_c"], hr: ["hr", "ci_lower", "ci_upper"], generic: ["yi", "vi"], proportion: ["events", "n"] };
  let type = Object.keys(need).find(k => need[k].every(c => keys.includes(c))), byOrder = !1, sum = {};
  const at = {};
  let nameAt = keys.findIndex(k => /^(study|name|author)/.test(k));
  if (type && "binary" !== type) {
    keys.forEach((k, i) => { k in at || (at[k] = i) });
    // the study: a column named study, name or author, else trial, else column 0 when it is not a data column
    nameAt < 0 && (nameAt = keys.indexOf("trial")), nameAt < 0 && !need[type].includes(keys[0]) && (nameAt = 0)
  } else {
    // a 2x2 file is read as the importer always read it: each column found by its name (pairwiseCsvColumns), a field
    // without one read by its place (study, events T, N T, events C, N C) with a note, the study from column 0
    const c = pairwiseCsvColumns(table[0], table.slice(1));
    sum = { n_t: c[2] < 0 && c[1] >= 0 && c[5] >= 0 ? c[5] : -1, n_c: c[4] < 0 && c[3] >= 0 && c[6] >= 0 ? c[6] : -1 };
    [1, 2, 3, 4].forEach(k => { c[k] < 0 && !(2 === k && sum.n_t >= 0) && !(4 === k && sum.n_c >= 0) && (c[k] = k, byOrder = !0) });
    if (byOrder && table[0].length < 5) return null;
    type = "binary", need.binary.forEach((k, i) => { at[k] = c[i + 1] }), keys.includes("subgroup") && (at.subgroup = keys.indexOf("subgroup")), nameAt = c[0] >= 0 ? c[0] : 0
  }
  const cols = [...need[type], "n_events"], num = v => v && isFinite(Number(v)) ? Number(v) : "",
    // a 2x2 count that is not a whole number (a range such as 0.2-0.9, text, 12.5) is never read as a count: the row is
    // left out and named (review of #906/#926, round 3)
    counts = "binary" === type ? [at.events_t, at.n_t, at.events_c, at.n_c, sum.n_t, sum.n_c].filter(k => k >= 0) : [],
    skipped = [], data = table.slice(1).filter(r => counts.every(k => pairwiseCsvCount(r[k])) || void skipped.push(nameAt >= 0 && r[nameAt] || "row " + (table.indexOf(r) + 1)));
  return { type, byOrder, skipped, rows: data.map(r => {
    const o = { name: nameAt >= 0 ? r[nameAt] || "" : "", subgroup: r[at.subgroup] || "" };
    // a cell that is blank or not a number stays blank, so the row is reported as left out
    cols.forEach(k => { o[k] = num(r[at[k]]) });
    // a total that is not given: events + non-events (metafor's ai + bi, ci + di)
    [["n_t", "events_t"], ["n_c", "events_c"]].forEach(([k, e]) => { sum[k] >= 0 && (o[k] = "" === o[e] || "" === num(r[sum[k]]) ? "" : o[e] + num(r[sum[k]])) });
    return o
  }) }
}
