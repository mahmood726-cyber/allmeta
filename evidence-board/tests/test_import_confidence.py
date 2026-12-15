"""JSON import must not silently change a note's confidence.

On main, any confidence that was not exactly "High", "Moderate" or "Low" became "Moderate" with no
message: a note saved as "low" (lower case) was imported as Moderate. Requirement: the known levels
match whatever the case; any other value keeps main's reading (Moderate) but is reported by a
warning that names the item.

The import normaliser (normalizeImportedEntries) runs in node, extracted from the page.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

INDEX = Path(__file__).resolve().parent.parent / "index.html"


def _normalize(entries):
    node = shutil.which("node")
    if not node:
        pytest.skip("node not on PATH")
    html = INDEX.read_text(encoding="utf-8")
    start, end = "// BEGIN import-normalize", "// END import-normalize"
    assert start in html and end in html, "import normaliser not found in the page"
    code = html[html.index(start):html.index(end)]
    js = code + "\nprocess.stdout.write(JSON.stringify(normalizeImportedEntries(" + json.dumps(entries) + ")));"
    r = subprocess.run([node, "-e", js], capture_output=True, text=True, encoding="utf-8", timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_known_levels_match_whatever_the_case():
    out = _normalize([
        {"id": "a", "title": "Trial A", "type": "Trial", "confidence": "low"},
        {"id": "b", "title": "Trial B", "type": "Trial", "confidence": "HIGH"},
        {"id": "c", "title": "Trial C", "type": "Trial", "confidence": " moderate "},
    ])
    assert [e["confidence"] for e in out["entries"]] == ["Low", "High", "Moderate"]
    assert out["warnings"] == []


def test_unrecognised_confidence_keeps_moderate_and_is_named():
    out = _normalize([
        {"id": "a", "title": "Trial A", "type": "Trial", "confidence": "High"},
        {"id": "b", "title": "Note B", "type": "Review", "confidence": "Very high"},
        {"id": "c", "title": "", "type": "Review"},
    ])
    assert [e["confidence"] for e in out["entries"]] == ["High", "Moderate", "Moderate"]
    assert len(out["warnings"]) == 2
    assert "Note B" in out["warnings"][0] and "Very high" in out["warnings"][0] and "item 2" in out["warnings"][0]
    assert "item 3" in out["warnings"][1] and "Moderate" in out["warnings"][1]


def test_other_fields_still_coerced_as_before():
    out = _normalize([{"title": 5, "type": "Blog", "confidence": "Low", "finding": "f", "extra": 1}])
    e = out["entries"][0]
    assert e["title"] == "" and e["type"] == "Internal Note" and e["finding"] == "f"
    assert "extra" not in e and isinstance(e["id"], str) and e["id"]
