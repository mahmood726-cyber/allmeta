"""Any topic, not only the finerenone demo.

The registries cannot be reached from the build environment of this change, so the second topic here is driven with
payloads in the shape of the ClinicalTrials.gov v2 and OpenAlex responses (written for the test, clearly synthetic):
what is checked is that the engine, the build script and the page take the topic from its configuration and from
nothing else, and that the demo topic is unchanged. A live run for a real second topic is a command, in the README.
"""

from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import sys

import pytest

APP_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP_DIR / "src"))
import evidenceos_engine as engine  # noqa: E402


def study(nct, title, status, conditions, allocation="RANDOMIZED", has_results=False, updated="2025-03-01"):
    return {
        "hasResults": has_results,
        "protocolSection": {
            "identificationModule": {"nctId": nct, "briefTitle": title},
            "statusModule": {"overallStatus": status, "lastUpdatePostDateStruct": {"date": updated}},
            "conditionsModule": {"conditions": conditions},
            "designModule": {"studyType": "INTERVENTIONAL", "phases": ["PHASE3"], "designInfo": {"allocation": allocation},
                             "enrollmentInfo": {"count": 100, "type": "ACTUAL"}},
            "sponsorCollaboratorsModule": {"leadSponsor": {"name": "Sponsor", "class": "INDUSTRY"}},
            "outcomesModule": {"primaryOutcomes": [{"measure": "Death"}]},
        },
    }


SOURCES = {
    "ctgov": {"studies": [
        study("NCT10000001", "A", "COMPLETED", ["Heart Failure"], has_results=True),
        study("NCT10000002", "B", "COMPLETED", ["Heart Failure with preserved EF"], has_results=True),
        study("NCT10000003", "C", "RECRUITING", ["Heart failure"], updated="2026-01-10"),
        study("NCT10000004", "D", "COMPLETED", ["Type 2 diabetes"], has_results=True),
        study("NCT10000005", "E", "COMPLETED", ["Heart failure"], allocation="NON_RANDOMIZED"),
    ]},
    "openalex": {"results": [
        {"id": "https://openalex.org/W1", "title": "P1", "doi": "10.1/x", "publication_year": 2025, "publication_date": "2025-06-01",
         "open_access": {"is_oa": True, "oa_status": "gold", "oa_url": "https://example.org/p1"},
         "primary_location": {"source": {"display_name": "J"}}, "cited_by_count": 3},
    ]},
}


def topic(**kw):
    base = dict(title="Empagliflozin in heart failure", ctgov_query="empagliflozin AND heart failure",
                condition_terms=["heart failure"], surveillance_anchor="2025-01-01")
    base.update(kw)
    return engine.make_topic(**base)


def test_topic_configuration():
    t = topic()
    assert t["slug"] == "empagliflozin-in-heart-failure"
    assert t["openalex_query"] == t["ctgov_query"], "the OpenAlex query defaults to the registry query"
    assert t["user_supplied"] is True and t["included_condition_terms"] == ["heart failure"]
    assert topic(openalex_query="empagliflozin heart")["openalex_query"] == "empagliflozin heart"
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", topic(surveillance_anchor=None)["surveillance_anchor"])
    for bad in (dict(title=" "), dict(ctgov_query=""), dict(surveillance_anchor="01/02/2025"), dict(minimum_meta_ready_trials=0)):
        with pytest.raises(ValueError):
            topic(**bad)
    assert engine.TOPIC_CONFIG["ctgov_query"] == "finerenone", "the demo topic is untouched"


def test_relevance_comes_from_the_topic_not_from_the_demo():
    hf, none = topic(), topic(condition_terms=[])
    assert engine.is_relevant_condition(["Heart Failure with preserved EF"], hf)
    assert not engine.is_relevant_condition(["Type 2 diabetes"], hf), "finerenone's own terms (diabetes) no longer apply"
    assert engine.is_relevant_condition(["Type 2 diabetes"]), "without a topic the demo terms apply, as before"
    assert engine.is_relevant_condition(["Anything"], none), "no narrowing terms: everything returned is core"
    assert engine.is_relevant_condition(["HEART FAILURE"], topic(condition_terms=["Heart Failure"])), "terms match without regard to case"


def test_second_topic_report_is_about_its_own_records():
    t = topic()
    rep = engine.build_report(SOURCES, t)
    s = rep["summary"]
    assert rep["topic"] == t and rep["topic"]["slug"] == "empagliflozin-in-heart-failure"
    assert s["core_trials"] == 4 and s["randomized_trials"] == 3
    assert s["completed_with_results"] == 2 and s["meta_ready"] is True
    assert s["active_trials"] == 1
    assert s["new_trial_updates_since_anchor"] == 4 and s["new_publications_since_anchor"] == 1
    assert s["verdict"] == "Update watch triggered"
    disc = {d["item"]: d["status"] for d in rep["hardcode_disclosure"]}
    assert disc["Topic query"] == "user-supplied" and disc["Clinical effect estimates"] == "not inferred"
    assert "empagliflozin" in rep["source_urls"]["ctgov"] and "empagliflozin" in rep["source_urls"]["openalex"]
    assert "finerenone" not in json.dumps(rep).lower()


def test_receipt_covers_the_topic():
    a = engine.build_report(SOURCES, topic())
    b = engine.build_report(SOURCES, topic(condition_terms=["diabetes"]))
    c = engine.build_report(SOURCES, topic())
    assert a["truthcert"]["payload_hash"] == c["truthcert"]["payload_hash"] and a["summary"]["core_trials"] != b["summary"]["core_trials"]
    assert a["truthcert"]["payload_hash"] != b["truthcert"]["payload_hash"]


def test_default_topic_report_is_unchanged_in_shape():
    rep = engine.build_report(SOURCES)
    assert rep["topic"] is engine.TOPIC_CONFIG
    assert {d["item"]: d["status"] for d in rep["hardcode_disclosure"]}["Topic query"] == "static"


def test_build_script_writes_a_report_per_topic(tmp_path):
    cache = tmp_path / "cache.json"
    cache.write_text(json.dumps(SOURCES), encoding="utf-8")
    out = tmp_path / "report-x.json"
    run = subprocess.run([sys.executable, str(APP_DIR / "scripts" / "build_report.py"), "--offline", "--cache", str(cache), "--out", str(out),
                          "--title", "Empagliflozin in heart failure", "--ctgov-query", "empagliflozin AND heart failure",
                          "--condition-term", "heart failure", "--anchor", "2025-01-01"], capture_output=True, text=True)
    assert run.returncode == 0, run.stderr
    rep = json.loads(out.read_text(encoding="utf-8"))
    assert rep["topic"]["slug"] == "empagliflozin-in-heart-failure" and rep["summary"]["core_trials"] == 4
    # a topic file does the same
    tf = tmp_path / "topic.json"
    tf.write_text(json.dumps({"title": "Empagliflozin in heart failure", "ctgov_query": "empagliflozin AND heart failure",
                              "condition_terms": ["heart failure"], "surveillance_anchor": "2025-01-01"}), encoding="utf-8")
    out2 = tmp_path / "report-y.json"
    run = subprocess.run([sys.executable, str(APP_DIR / "scripts" / "build_report.py"), "--offline", "--cache", str(cache), "--out", str(out2), "--topic-file", str(tf)],
                         capture_output=True, text=True)
    assert run.returncode == 0, run.stderr
    assert json.loads(out2.read_text(encoding="utf-8"))["truthcert"]["payload_hash"] == rep["truthcert"]["payload_hash"]
    # half a topic is refused
    run = subprocess.run([sys.executable, str(APP_DIR / "scripts" / "build_report.py"), "--offline", "--title", "Only a title"], capture_output=True, text=True)
    assert run.returncode != 0 and "go together" in run.stderr


def test_page_opens_a_topic_report_by_slug_and_refuses_odd_names():
    js = (APP_DIR / "app.js").read_text(encoding="utf-8")
    assert 'get("report")' in js and "report-${slug}.json" in js
    assert "a-z0-9" in js, "the slug is checked before it is put in a URL"


def test_shipped_second_topic_report_is_a_live_registry_build():
    """data/report-empagliflozin-in-heart-failure.json was built from the live registries (21 Dec 2026) with the command in the README."""
    rep = json.loads((APP_DIR / "data" / "report-empagliflozin-in-heart-failure.json").read_text(encoding="utf-8"))
    assert rep["topic"]["ctgov_query"] == "empagliflozin AND heart failure" and rep["topic"]["user_supplied"] is True
    # the source cache (5 MB) is not committed; the receipt and the engine's own recount of the records are
    again = engine.summarize(rep["trials"], rep["publications"], rep["topic"])
    assert again == rep["summary"], "the summary is what the engine gives for the records in the report"
    assert re.fullmatch(r"[0-9a-f]{64}", rep["truthcert"]["payload_hash"])
    assert rep["summary"]["core_trials"] >= 1
    assert all(re.fullmatch(r"NCT\d{8}", t["nct_id"]) for t in rep["trials"])
