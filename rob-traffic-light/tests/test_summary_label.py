"""The summary bar is a plain count of studies per rating (each rated study counts once,
no study weights). It must not be labelled 'weighted' -- robvis's weighted bar uses
study weights, which this page does not take as input."""
from pathlib import Path

HTML = (Path(__file__).resolve().parents[1] / "index.html").read_text(encoding="utf-8")


def test_summary_is_not_called_weighted():
    assert "WEIGHTED SUMMARY" not in HTML
    assert "weighted summary" not in HTML.lower()


def test_summary_label_says_what_is_counted():
    assert "SUMMARY (% OF RATED STUDIES)" in HTML
