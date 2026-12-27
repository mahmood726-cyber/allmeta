"""Hand-off guard: "Load from shared bus" replaces the data, so the example's auto-measure and title must not survive.

The page starts on a built-in example whose measure is "OR" (an auto-measure that typing/pasting clears via the
input listener). onBusLoad assigned the textarea .value directly, which fires no input event: a generic effect/SE or
SMD set loaded from analyse-my-data kept measure = OR and the title "Example meta-analysis (logOR)", and "-> GRADE"
then exponentiated the pooled value and sent it as an OR (paper: "pooled OR 0.77" for a linear -0.26).
"""
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = (ROOT / "forest-plot" / "index.html").read_text(encoding="utf-8")


def _body():
    m = re.search(r"function onBusLoad\(\) \{(.*?)\n    \}\n", SRC, re.S)
    assert m, "onBusLoad not found"
    return m.group(1)


def _load(rows):
    """Run the page's own onBusLoad (with the real MaStudies reader) on `rows`, starting from the example."""
    consts = "\n".join(re.findall(r"^    const (?:EXAMPLE_TITLE|RATIO_MEASURES|KNOWN_MEASURES) = .*$", SRC, re.M))
    auto = re.search(r"function setAutoMeasure\(m\) \{.*?\n    \}\n", SRC, re.S).group(0)
    js = """
const store = {};
globalThis.window = globalThis;
globalThis.localStorage = { getItem: k => k in store ? store[k] : null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
const els = { "f-data": { value: "example" }, "f-measure": { value: "OR" }, "f-title": { value: "Example meta-analysis (logOR)" } };
globalThis.document = { getElementById: id => els[id] || null, addEventListener() {}, querySelectorAll: () => [], readyState: "complete" };
let rendered = 0; const toasts = [];
const Toast = { show: m => toasts.push(m) }, render = () => { rendered++; };
(0, eval)(require("fs").readFileSync(%s, "utf8"));
MaStudies.write(%s);
let _measureFor = "example", _heroTitle = null;
%s
%s
function onBusLoad() {%s
}
onBusLoad();
console.log(JSON.stringify({ measure: els["f-measure"].value, title: els["f-title"].value, data: els["f-data"].value, rendered, toasts }));
""" % (json.dumps(str(ROOT / "shared" / "ma-studies-v1.js")), json.dumps(rows), consts, auto, _body())
    r = subprocess.run(["node", "-e", js], capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    out = json.loads(r.stdout.strip().splitlines()[-1])
    assert out["rendered"] == 1 and out["data"].startswith("A, "), out
    return out


def _row(label, measure=None):
    return {"label": label, "est": -0.2, "se": 0.1, **({"measure": measure} if measure else {})}


def test_bus_load_clears_the_examples_auto_measure():
    for rows in ([_row("A"), _row("B")], [_row("A", "HR"), _row("B")], [_row("A", "HR"), _row("B", "SMD")]):
        out = _load(rows)
        assert out["measure"] == "", out
        assert out["title"] == "Studies from the shared bus", out
    assert any("different measures" in t for t in out["toasts"]), out


def test_bus_load_adopts_a_uniform_named_measure():
    assert _load([_row("A", "HR"), _row("B", "HR")])["measure"] == "HR"
    assert _load([_row("A", "SMD"), _row("B", "SMD")])["measure"] == "SMD"


def test_bus_load_drops_the_example_title():
    assert "EXAMPLE_TITLE" in _body()
