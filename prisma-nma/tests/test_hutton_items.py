"""The checklist must carry the published PRISMA-NMA items (Hutton et al., Ann Intern Med 2015;162:777-84).

The published checklist (prisma-statement.org, "PRISMA NMA checklist") has 32 items: the 27 PRISMA 2009
items, numbered 1-27, plus five NMA items S1-S5. The page used to number 34 items 1-29 + S1-S5, adding
two "inline" items 18/19 and inventing S2 (transitivity) and S5 (CINeMA). So every item from 18 on, and
S2-S5, carried a different number from the one an author must cite in a journal's checklist.

Saved answers from the old layout are moved to the right item, never dropped; an answer whose old item
has no published counterpart is appended to the nearest published item with a visible label.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

INDEX = Path(__file__).parent.parent / "index.html"

# (number, section) in the published order, transcribed from the PRISMA-NMA checklist PDF.
HUTTON = [
    ("1", "Title"), ("2", "Abstract"), ("3", "Introduction"), ("4", "Introduction"),
    ("5", "Methods"), ("6", "Methods"), ("7", "Methods"), ("8", "Methods"), ("9", "Methods"),
    ("10", "Methods"), ("11", "Methods"), ("S1", "Methods"), ("12", "Methods"), ("13", "Methods"),
    ("14", "Methods"), ("S2", "Methods"), ("15", "Methods"), ("16", "Methods"),
    ("17", "Results"), ("S3", "Results"), ("S4", "Results"), ("18", "Results"), ("19", "Results"),
    ("20", "Results"), ("21", "Results"), ("S5", "Results"), ("22", "Results"), ("23", "Results"),
    ("24", "Discussion"), ("25", "Discussion"), ("26", "Discussion"), ("27", "Funding"),
]
TITLES = {
    "S1": "Geometry of the network", "S2": "Assessment of inconsistency",
    "S3": "Presentation of network structure", "S4": "Summary of network geometry",
    "S5": "Exploration for inconsistency", "18": "Study characteristics",
    "21": "Synthesis of results", "23": "Results of additional analyses", "27": "Funding",
}


def _script():
    html = INDEX.read_text(encoding="utf-8")
    return html[html.index("const ITEMS = ["):html.index("const STORAGE_KEY")]


def _page_items():
    out, section = [], None
    for m in re.finditer(r'section:\s*"([^"]+)"|num:\s*"([^"]+)",\s*title:\s*"([^"]+)"', _script()):
        if m.group(1):
            section = m.group(1)
        else:
            out.append((m.group(2), section, m.group(3)))
    return out


def test_items_are_the_published_32_in_published_order():
    got = [(n, s) for n, s, _ in _page_items()]
    assert got == HUTTON


def test_nma_item_titles_match_the_published_topics():
    titles = {n: t for n, _, t in _page_items()}
    for num, want in TITLES.items():
        assert titles[num].lower().startswith(want.lower()), (num, titles[num], want)


def test_header_states_32_items():
    html = INDEX.read_text(encoding="utf-8")
    assert "29 base items" not in html
    assert "32 items" in html


def _migrate(old):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not on PATH")
    html = INDEX.read_text(encoding="utf-8")
    code = html[html.index("// BEGIN migrate-v1"):html.index("// END migrate-v1")]
    js = code + "\nprocess.stdout.write(JSON.stringify(migrateV1(" + json.dumps(old) + ")));"
    r = subprocess.run([node, "-e", js], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_old_layout_answers_move_to_the_published_numbers():
    old = {"1": "t", "17": "flow", "S3": "node-splitting", "18": "network plot", "19": "geometry",
           "20": "chars", "23": "league table", "S4": "SIDE p=0.3", "29": "funded by X"}
    res = _migrate(old)
    assert res["saved"] == {"1": "t", "17": "flow", "S2": "node-splitting", "S3": "network plot",
                            "S4": "geometry", "18": "chars", "21": "league table", "S5": "SIDE p=0.3",
                            "27": "funded by X"}
    assert res["moved"] == 7


def test_old_items_without_a_published_counterpart_are_kept_labelled_and_reported():
    res = _migrate({"S2": "transitivity checked on age", "S5": "CINeMA: moderate", "27": "limits",
                    "26": "main findings"})
    assert res["saved"]["25"].startswith("limits")
    assert "transitivity checked on age" in res["saved"]["25"]
    assert "former item S2" in res["saved"]["25"]
    assert res["saved"]["24"].startswith("main findings")
    assert "CINeMA: moderate" in res["saved"]["24"]
    assert "former item S5" in res["saved"]["24"]
    assert sorted(res["merged"]) == ["S2", "S5"]
