import json
from pathlib import Path

from app.analysis.metrics import compute_metrics, name_tokens
from app.stt.base import Segment

LEX = json.loads((Path(__file__).resolve().parents[2] / "rubric/rubric.config.json").read_text(encoding="utf-8"))["lexicons"]


def segs(*t):
    return [Segment(i * 5, i * 5 + 4, x, "S1" if i % 2 == 0 else "S2") for i, x in enumerate(t)]


def test_negative_lexicon_by_handout_categories():
    m = compute_metrics(segs("نه آقای استادی، فکر میکنم شاید ممکنه بشه؛ نمی‌دونم", "ok", "عرض کردم خدمتتون، در واقع دوست ندارید یا نه؟"), "S1", LEX, "آقای استادی")
    got = {(e["category"], e["word"]) for e in m["negative_words_found"]}
    assert ("negative_answer", "نه") in got and ("hedging", "شاید") in got and ("hedging", "فکر می‌کنم") in got
    assert ("banned", "عرض کردم") in got and ("filler", "در واقع") in got and ("invite_no", "یا نه") in got
    assert ("hedging", "نمی‌دونم") in got and sum(e["count"] for e in m["negative_words_found"] if e["category"] == "hedging" and e["word"].replace("\u200c", "") == "نمیدونم") == 1  # نیم‌فاصله/بدون نیم‌فاصله یکی است
    assert m["negative_word_count"] == sum(e["count"] for e in m["negative_words_found"])


def test_name_tokens_strip_titles_and_count():
    assert name_tokens("آقای استادی") == ["استادی"]
    m = compute_metrics(segs("سلام آقای استادی", "x", "بله استادی عزیز، آقای استادی"), "S1", LEX, "آقای استادی")
    assert m["name_usage_count"] == 3 and len(m["name_usage_times"]) == 2
    assert compute_metrics(segs("سلام", "x"), "S1", LEX)["name_usage_count"] is None
