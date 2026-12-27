"""The journal must name the effect measure the studies carry, never guess one.

With studies on the ma-studies bus and no pooled result on the ma-pooled bus (Extract "Send to MA",
MH/Peto "Send to bus", or after GRADE SoF consumed the pooled queue), the page called every such
synthesis "MD" on a linear scale. Three log-OR studies tagged measure "OR" were published as
"MD -0.40 (95% CI -0.99 to 0.19)" with a Table 1 of log values headed "MD". R (metafor, REML,
test="adhoc", i.e. Hartung-Knapp with the variance floor the page uses) gives OR 0.6684
(0.3705 to 1.2058) for these studies.

Rules tested: a measure tagged on every study (one measure) is used, and ratio measures are shown
back-transformed; with no tag and no pooled measure, the page keeps its reading but says the measure
is not stated instead of inventing "MD"/"RR"; studies tagged with different measures get a prominent
warning that names them.

The page script runs in node against a minimal DOM stub with the real bus helpers and ma-core.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

APP = Path(__file__).resolve().parent.parent
ROOT = APP.parent

HARNESS = r"""
const fs = require('fs'), vm = require('vm');
const [root, studiesJson, pooledJson] = process.argv.slice(1);
const els = {};
const el = id => els[id] || (els[id] = { id, hidden: true, textContent: '', innerHTML: '', addEventListener() {} });
const store = {};
const ctx = {
  console, Math, JSON, Number, String, Array, Object, isFinite, isNaN, parseFloat, Date,
  localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
  document: { readyState: 'complete', getElementById: el, addEventListener() {} },
  alert: m => { throw new Error('alert: ' + m); },
};
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['shared/ma-studies-v1.js', 'shared/ma-pooled-v1.js', 'shared/ma-core.js']) {
  vm.runInContext(fs.readFileSync(root + '/' + f, 'utf8'), ctx, { filename: f });
}
const studies = JSON.parse(studiesJson), pooled = JSON.parse(pooledJson);
ctx.MaStudies.write(studies);
if (pooled) ctx.MaPooled.add(pooled);
vm.runInContext(fs.readFileSync(root + '/synthesis-journal/synthesis-journal.js', 'utf8'), ctx, { filename: 'synthesis-journal.js' });
process.stdout.write(JSON.stringify({ article: el('article').innerHTML, banner: el('demoBanner').hidden ? '' : el('demoBanner').textContent }));
"""


def _render(studies, pooled=None):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not on PATH")
    r = subprocess.run([node, "-e", HARNESS, str(ROOT), json.dumps(studies), json.dumps(pooled)],
                       capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout)
    out["text"] = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", out["article"]))
    return out


def _or_studies(measure="OR"):
    import math
    rows = [("S1", 0.6, 0.2), ("S2", 0.8, 0.15), ("S3", 0.5, 0.3)]
    out = []
    for lab, orv, se in rows:
        s = {"label": lab, "est": math.log(orv), "se": se}
        if measure:
            s["measure"] = measure
        out.append(s)
    return out


def _keyfinding(text):
    m = re.search(r"Abstract.*?The pooled (.*?) across 3 studies was (\S+) \(95% CI (\S+) to (\S+)\)", text)
    assert m, text[:600]
    return m.group(1), m.group(2), m.group(3), m.group(4)


def test_or_tagged_studies_without_pooled_result_are_reported_as_or():
    out = _render(_or_studies("OR"))
    measure, est, lo, hi = _keyfinding(out["text"])
    assert measure == "OR"
    # R: metafor rma(REML, test="adhoc") -> OR 0.6684 (0.3705 to 1.2058)
    assert (est, lo, hi) == ("0.67", "0.37", "1.21")
    assert "Table 1. Included studies and their effect estimates (OR)" in out["text"]
    assert "MD" not in out["text"]


def test_untagged_studies_without_pooled_result_do_not_claim_md():
    out = _render(_or_studies(None))
    measure, est, _, _ = _keyfinding(out["text"])
    assert "MD" not in out["text"]
    assert "not stated" in measure
    assert est == "-0.40"  # main's reading kept (analysis scale), but not labelled as a mean difference
    assert "measure is not stated" in out["text"]


def test_ratio_pooled_without_measure_uses_the_studies_tag_not_rr():
    pooled = {"pointEstimate": 0.6684, "ciLo": 0.3705, "ciHi": 1.2058, "scale": "ratio", "k": 3}
    out = _render(_or_studies("OR"), pooled)
    measure, est, lo, hi = _keyfinding(out["text"])
    assert measure == "OR" and (est, lo, hi) == ("0.67", "0.37", "1.21")
    out2 = _render(_or_studies(None), pooled)
    measure2, _, _, _ = _keyfinding(out2["text"])
    assert "RR" not in out2["text"]
    assert "not stated" in measure2


def test_mixed_measures_are_warned_by_name():
    st = _or_studies("OR")
    st[2]["measure"] = "RR"
    out = _render(st)
    assert re.search(r"different effect measures \(OR, RR\)", out["text"]), out["text"][:800]


def test_linear_pooled_without_measure_over_ratio_studies_is_labelled_log():
    # A pooled result exported on the linear (log) scale with no measure (shared/grade-push.js
    # "linear (MD / SMD / log)" mode) over OR-tagged studies holds log ORs. It must not be called
    # an OR: -0.40 is log OR; OR = exp(-0.4029) = 0.6684 (0.3705 to 1.2058), metafor REML adhoc.
    pooled = {"pointEstimate": -0.402937510738, "ciLo": -0.993027771528, "ciHi": 0.1871527500531,
              "scale": "linear", "k": 3}
    out = _render(_or_studies("OR"), pooled)
    measure, est, lo, hi = _keyfinding(out["text"])
    assert measure == "log OR", measure
    assert (est, lo, hi) == ("-0.40", "-0.99", "0.19")
    assert "(OR)" not in out["text"]
    assert "log OR" in out["text"] and "log scale" in out["text"]


def test_mixed_measures_without_pooled_measure_do_not_say_no_measure():
    st = _or_studies("OR")
    st[2]["measure"] = "RR"
    out = _render(st)
    assert "no measure on the pooled result or the studies" not in out["text"]


def test_partly_tagged_studies_carry_a_note():
    # Two of three studies name OR and one names nothing: the page may read them as OR, but must say so.
    st = _or_studies("OR")
    del st[2]["measure"]
    out = _render(st)
    assert _keyfinding(out["text"])[0] == "OR"
    assert "1 of 3 studies name no effect measure" in out["text"]
    assert "name no effect measure" not in _render(_or_studies("OR"))["text"]


def _md_studies():
    return [{"label": f"S{i}", "est": -2 + 0.1 * i, "se": 0.1, "measure": "MD"} for i in range(3)]


@pytest.mark.parametrize("measure", [None, "OR"])
def test_ratio_pooled_result_over_mean_difference_studies_is_left_out(measure):
    # The pooled store still holds a ratio from another review. The page printed exp(-2) = 0.14 as each
    # study's MD, called the pooled value "MD 0.50" and tested it against 1.
    pooled = {"pointEstimate": 0.5, "ciLo": 0.4, "ciHi": 0.6, "scale": "ratio", "k": 3}
    if measure:
        pooled["measure"] = measure
    out = _render(_md_studies(), pooled)
    name, est, lo, hi = _keyfinding(out["text"])
    assert name == "MD" and est == "-1.90"
    assert float(lo) < -1.9 < float(hi) < 0
    assert "0.14" not in out["text"] and "(MD = 1)" not in out["text"]
    assert "(MD = 0)" in out["text"]
    assert "cannot come from these studies" in out["text"]


def test_mean_difference_pooled_result_over_ratio_studies_is_left_out():
    pooled = {"pointEstimate": -2.0, "ciLo": -2.5, "ciHi": -1.5, "scale": "linear", "measure": "MD", "k": 3}
    out = _render(_or_studies("OR"), pooled)
    assert _keyfinding(out["text"]) == ("OR", "0.67", "0.37", "1.21")
    assert "cannot come from these studies" in out["text"]


def test_matching_pooled_result_is_still_read_verbatim():
    pooled = {"pointEstimate": -1.8, "ciLo": -2.2, "ciHi": -1.4, "scale": "linear", "measure": "MD", "k": 3}
    out = _render(_md_studies(), pooled)
    assert _keyfinding(out["text"]) == ("MD", "-1.80", "-2.20", "-1.40")
    assert "cannot come from these studies" not in out["text"]


def test_mixed_measures_give_no_summary_and_no_conclusion():
    st = _or_studies("OR")
    st[2]["measure"] = "RR"
    out = _render(st)["text"]
    assert "different effect measures (OR, RR)" in out
    assert "The pooled" not in out and "Conclusions" not in out and "-0.99" not in out
    assert "No pooled result" in out
    assert "log OR -0.51" in out and "log RR -0.69" in out


def test_pooled_result_of_another_named_measure_is_left_out():
    pooled = {"pointEstimate": 1.5, "ciLo": 1.2, "ciHi": 1.9, "scale": "ratio", "measure": "RR", "k": 3}
    out = _render(_or_studies("OR"), pooled)
    assert _keyfinding(out["text"]) == ("OR", "0.67", "0.37", "1.21")
    assert "labelled RR" in out["text"] and "cannot come from these studies" in out["text"]


def test_ratio_measure_on_the_linear_scale_is_called_log():
    pooled = {"pointEstimate": -0.4, "ciLo": -0.99, "ciHi": 0.19, "scale": "linear", "measure": "OR", "k": 3}
    out = _render(_or_studies("OR"), pooled)
    assert _keyfinding(out["text"]) == ("log OR", "-0.40", "-0.99", "0.19")
    assert "read as log OR" in out["text"]


def test_mixed_measures_leave_out_a_saved_pooled_result_too():
    st = _or_studies("OR")
    st[2]["measure"] = "RR"
    for measure in ("OR", None):
        pooled = {"pointEstimate": 0.6, "ciLo": 0.4, "ciHi": 0.9, "scale": "ratio", "k": 3}
        if measure:
            pooled["measure"] = measure
        out = _render(st, pooled)["text"]
        assert "No pooled result" in out and "the saved pooled result is left out" in out
        assert "The pooled" not in out and "Conclusions" not in out
