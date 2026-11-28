"""Legacy-view input defects confirmed by the cross-family check (agy) and by execution (lane p14parapp1).
(1) a data row with a missing value before the first parsed study was dropped without a warning;
(3) one missing year silently switched the cumulative order to input order. Neither fix changes a number."""
import json
import re
import shutil
import subprocess
from pathlib import Path

HTML = (Path(__file__).resolve().parents[1] / "index.html").read_text(encoding="utf-8")


def run(fn_names, calls):
    src = ""
    for name in fn_names:
        m = re.search(r"    function " + name + r"\([^)]*\) \{[\s\S]*?\n    \}\r?\n", HTML)
        assert m, name
        src += m.group(0)
    js = ("const vm=require('vm');const c=vm.createContext({});vm.runInContext(" + json.dumps(src) +
          "+';this.f={" + ",".join(fn_names) + "}',c);const out=" + calls + ";process.stdout.write(JSON.stringify(out));")
    p = subprocess.run([shutil.which("node"), "-e", js], capture_output=True, text=True, timeout=60)
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)


def test_missing_value_on_the_first_data_row_is_named():
    out = run(["parseStudies"], "[c.f.parseStudies('A, 0.1,\nB, 0.3, 0.1\nC, 0.2, 0.1'),"
              "c.f.parseStudies('A, , 0.2\nB, 0.3, 0.1\nC, 0.2, 0.1'),"
              "c.f.parseStudies('label, est, se\nA, 0.1, 0.2\nB, 0.3, 0.1')]")
    assert out[0]["warnings"] == ["Line 1: non-numeric est or SE"]
    assert out[1]["warnings"] == ["Line 1: non-numeric est or SE"]
    assert out[2]["warnings"] == [] and len(out[2]["studies"]) == 2   # a header row is still skipped silently


def test_partly_missing_years_say_the_order_is_input_order():
    out = run(["cumulativeOrderNote"], "[c.f.cumulativeOrderNote([{year:2001},{year:null},{year:1999}]),"
              "c.f.cumulativeOrderNote([{year:2001},{year:1999}]), c.f.cumulativeOrderNote([{year:null},{year:null}])]")
    assert out[0] == "1 of 3 rows have no year, so the cumulative order is the input order."
    assert out[1] is None and out[2] is None
