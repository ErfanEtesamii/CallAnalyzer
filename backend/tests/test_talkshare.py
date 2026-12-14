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
    assert b["verdict"] == "below" and b["ratio"] == 0.5


def test_within_unknown_short():
    assert compute_talk_share(res("I"), m(50, 50), CFG)["verdict"] == "within"
    assert compute_talk_share(res(None), m(50, 50), CFG)["verdict"] == "unknown"
    assert compute_talk_share(res("I", 0.1), m(50, 50), CFG)["verdict"] == "unknown"
    assert compute_talk_share(res("I"), m(10, 10), CFG)["available"] is False
    assert compute_talk_share(res("I"), {"available": False}, CFG)["available"] is False
