from app.analysis.talkshare import compute_talk_share

CFG = {"disc": {"min_total_talk_seconds": 45, "min_confidence_for_verdict": 0.35, "types": {
    "D": {"name": "غالب", "target": 15, "range": [10, 20]}, "I": {"name": "اجتماعی", "target": 50, "range": [40, 60]}}}}


def res(t, c=0.8):
    return {"customer_status": {"disc": {"type": t, "confidence": c}}}


def m(s, c):
    return {"available": True, "seller_talk_seconds": s, "customer_talk_seconds": c}


def test_above_and_below():
    a = compute_talk_share(res("D"), m(60, 40), CFG)
    assert a["verdict"] == "above" and a["customer_pct"] == 40.0
    b = compute_talk_share(res("I"), m(90, 30), CFG)
    assert b["verdict"] == "below" and b["pos"] == 0.0 and not b["low_confidence"]
    assert a["pos"] == 1.0


def test_within_unknown_short():
    assert compute_talk_share(res("I"), m(50, 50), CFG)["verdict"] == "within"
    assert compute_talk_share(res(None), m(50, 50), CFG)["verdict"] == "unknown"
    lowc = compute_talk_share(res("I", 0.1), m(50, 50), CFG)
    assert lowc["disc_type"] == "I" and lowc["low_confidence"]  # نوع همچنان نمایش داده می‌شود، فقط تخمینی
    mm = compute_talk_share(res("D", 0.5), m(53, 47), CFG)  # ۴۷٪ برای D خیلی بالاست
    assert mm["mismatch"] and mm["low_confidence"] and mm["disc_type"] == "D" and mm["pos"] == 1.0
    assert compute_talk_share(res("I"), m(10, 10), CFG)["available"] is False
    assert compute_talk_share(res("I"), {"available": False}, CFG)["available"] is False


def test_adaptation_scoring_validates_items():
    from app.analysis.talkshare import derive_disc, score_adaptation
    cfg = {"disc": {"types": {"I": {"dos": ["انرژی", "تعریف به‌جا"], "donts": ["لحن خشک"], "flow": "x"}}}}
    d = derive_disc({"pace": 8, "priority": 8, "confidence": .8, "type": "I", "adaptation": {
        "dos": [{"item": "انرژی", "done": True, "evidence": "a"}, {"item": "ساختگی", "done": True}],
        "donts": [{"item": "لحن خشک", "violated": True, "evidence": "b"}]}})
    sc = score_adaptation(d, cfg)
    assert sc["total"] == 2 and sc["ok"] == 1  # مورد ساختگی حذف شد
    d2 = derive_disc({"pace": 8, "priority": 2, "confidence": .8, "type": "I", "adaptation": d["adaptation"]})
    assert score_adaptation(d2, cfg) is None  # تیپ مدل با تیپ نهایی نخواند ← بخش حذف


def test_customer_cues_on_sample():
    import json
    from pathlib import Path
    from app.analysis.metrics import compute_metrics
    from app.stt.base import Segment
    lex = json.loads((Path(__file__).resolve().parents[2] / "rubric/rubric.config.json").read_text(encoding="utf-8"))["lexicons"]
    segs = [Segment(0, 5, "سلام", "S1"), Segment(5, 20, "زنده باشید، ان‌شاءالله سلامت باشید، یادم نیست ۵ تا بود", "S2")]
    c = compute_metrics(segs, "S1", lex)["customer_cues"]
    assert c["pleasantry"] >= 3 and c["unsure"] >= 1 and c["digits"] == 1
