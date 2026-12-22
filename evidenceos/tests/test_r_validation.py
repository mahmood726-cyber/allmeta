"""EvidenceOS against R.

The page shows no effect estimate: its numbers are the surveillance counts in the report's summary block
and the verdict derived from them. tests/r-validation.R (base R, own JSON reader) recounts every one of
them from the trial and publication records of data/report.json, and from 80 synthetic registers
(dates as yyyy, yyyy-mm, yyyy-mm-dd, missing, unreadable or exactly on the anchor; every status; empty
registers). tests/r-validation.json is its output (R 4.5.1). Here the engine is run on the same records.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import pytest

APP_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP_DIR / "src"))
import evidenceos_engine as engine  # noqa: E402

FIXTURE = json.loads((APP_DIR / "tests" / "r-validation.json").read_text(encoding="utf-8"))
REPORT = json.loads((APP_DIR / "data" / "report.json").read_text(encoding="utf-8"))
COUNT_KEYS = [
    "core_trials", "randomized_trials", "completed_trials", "completed_with_results", "completed_without_results",
    "active_trials", "registry_references", "publication_candidates", "oa_publication_candidates",
    "new_trial_updates_since_anchor", "new_publications_since_anchor", "meta_ready", "verdict",
]


def test_fixture_shape():
    assert FIXTURE["r"].startswith("R version")
    assert len(FIXTURE["synthetic"]) == 80
    assert FIXTURE["terms"] == engine.TOPIC_CONFIG["included_condition_terms"]


def test_shipped_report_summary_equals_r_recount():
    ref = FIXTURE["report"]
    assert ref["trials"] == len(REPORT["trials"]) and ref["publications"] == len(REPORT["publications"])
    for key in COUNT_KEYS:
        assert REPORT["summary"][key] == ref["summary"][key], key
    # the engine, re-run on the shipped records, gives the same summary
    again = engine.summarize(REPORT["trials"], REPORT["publications"])
    for key in COUNT_KEYS:
        assert again[key] == ref["summary"][key], key
    assert ref["relevance_mismatches"] == 0
    assert ref["relevance_core_recount"] == REPORT["summary"]["core_trials"]


@pytest.mark.parametrize("case", FIXTURE["synthetic"], ids=lambda c: f"register-{c['id']}")
def test_synthetic_register_equals_r_recount(case, monkeypatch):
    monkeypatch.setitem(engine.TOPIC_CONFIG, "surveillance_anchor", case["anchor"])
    monkeypatch.setitem(engine.TOPIC_CONFIG, "minimum_meta_ready_trials", case["minimum_meta_ready_trials"])
    trials = []
    for t in case["trials"]:
        # the relevance flag comes from the engine's own rule on the condition list
        relevance = "core" if engine.is_relevant_condition(t["conditions"]) else "adjacent"
        assert relevance == t["relevance"], t["conditions"]
        trials.append({
            "relevance": relevance, "is_randomized": t["is_randomized"], "status": t["status"],
            "has_results": t["has_results"], "registry_references": [{}] * t["n_registry_references"],
            "last_update_posted": t["last_update_posted"],
        })
    got = engine.summarize(trials, case["publications"])
    for key in COUNT_KEYS:
        assert got[key] == case["summary"][key], f"{key}: engine {got[key]} vs R {case['summary'][key]}"


def test_page_shows_only_summary_counts():
    """Every number app.js puts on the page is a summary field or a list length (nothing else is computed)."""
    js = (APP_DIR / "app.js").read_text(encoding="utf-8")
    import re
    fields = set(re.findall(r"summary\.(\w+)", js))
    assert fields, "app.js reads the summary"
    assert fields <= set(REPORT["summary"].keys()), fields - set(REPORT["summary"].keys())
    assert not re.search(r"Math\.(sqrt|log|exp|pow)\(", js)
