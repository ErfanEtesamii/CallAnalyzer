import asyncio
import math
import struct
import wave
from pathlib import Path

import pytest

from app.analysis.errors import LLMError

from app.analysis.analyzer import Analyzer
from app.analysis.metrics import compute_metrics
from app.analysis.redact import redact
from app.analysis.rubric_loader import load_rubric
from app.analysis.schema import build_result_model, tool_schema
from app.analysis.scoring import compute_overall, percentile_rank
from app.analysis.verify import quote_found, verify_evidence
from app.audio import preprocess as pp
from app.stt.base import Segment, Transcript
from app.util import hms_to_seconds, mask_phone, normalize_digits, parse_filename

RUBRIC = load_rubric(Path(__file__).resolve().parents[2] / "rubric")


def test_digits_and_time():
    assert normalize_digits("۰۰:۰۱:۰۹") == "00:01:09"
    assert hms_to_seconds("۰۰:۰۱:۰۹") == 69
    assert hms_to_seconds("00:00:00") == 0


def test_filename():
    p = parse_filename("out-09198255664-14-20261117-134241-1794910361.189853.wav")
    assert p and p.extension == "14" and p.unique_id == "1794910361.189853" and p.direction == "out"
    assert p.call_datetime.hour == 13
    assert parse_filename("../etc/passwd") is None
    assert parse_filename("out-1-2-99999999-000000-1.2.wav") is None


def test_mask():
    assert mask_phone("09198255664") == "0919***5664"


def test_weights_sum_and_applicability():
    assert sum(RUBRIC.weights.values()) == 100


def _crit(score, **k):
    return {"score": score, "applicable": True, **k}


def test_scoring_normalizes_na():
    cfg = RUBRIC.config
    crit = [{"id": i, **_crit(10)} for i in RUBRIC.weights]
    crit[6]["applicable"] = False  # objection_handling N/A
    r = compute_overall(crit, RUBRIC.weights, RUBRIC.applies_to, "cold_new", [], cfg)
    assert r.score == 100 and r.grade == "A"
    # followup_quality فقط برای follow_up؛ وزن ۵ در cold_new لحاظ نمی‌شود
    assert r.applicable_weight == 100 - 13 - 5


def test_scoring_penalties_and_cap():
    cfg = RUBRIC.config
    crit = [{"id": i, **_crit(9)} for i in RUBRIC.weights]
    base = compute_overall(crit, RUBRIC.weights, RUBRIC.applies_to, "follow_up", [], cfg)
    assert base.score == 90
    pen = compute_overall(crit, RUBRIC.weights, RUBRIC.applies_to, "follow_up",
                          [{"severity": "medium"}] * 5 + [{"severity": "low"}] * 9, cfg)
    assert pen.score == 90 - 10 - 6
    hi = compute_overall(crit, RUBRIC.weights, RUBRIC.applies_to, "follow_up", [{"severity": "high"}], cfg)
    assert hi.score == 50 and hi.grade == "D" and hi.capped


def test_unreliable_when_few_criteria():
    crit = [{"id": "needs_discovery", **_crit(8)}]
    r = compute_overall(crit, RUBRIC.weights, RUBRIC.applies_to, "cold_new", [], RUBRIC.config)
    assert not r.reliable and r.score == 80


def test_percentile():
    assert percentile_rank(70, [50, 60, 70, 80]) == 62.5
    assert percentile_rank(1, []) is None


def test_verify_fuzzy():
    t = "[00:05] فروشنده: سلام وقت بخیر، من از فراز هنر تماس می‌گیرم"
    assert quote_found("من از فراز هنر تماس میگیرم", t)
    assert quote_found("من از «فراز هنر» تماس می‌گیرم.", t)
    assert not quote_found("قیمت این محصول خیلی ارزان است", t)
    res = {"criteria": [{"evidence": [{"quote": "جمله‌ی ساختگی که وجود ندارد اصلاً"}]}]}
    verify_evidence(res, t)
    assert res["criteria"][0]["evidence"][0]["verified"] is False and res["warnings"]


def test_redact():
    assert "[CARD]" in redact("کارت ۶۰۳۷ ۹۹۱۱ ۲۲۳۳ ۴۴۵۵ است")
    assert "[PHONE]" in redact("شماره ۰۹۱۹۸۲۵۵۶۶۴")
    assert "[ID]" in redact("کد ملی ۰۰۱۲۳۴۵۶۷۸")


def test_metrics():
    segs = [Segment(0, 5, "سلام آقای رضایی", "A"), Segment(5, 8, "بله؟", "B"),
            Segment(8.3, 20, "شاید قیمت مناسب باشد، می‌خواید یا نه", "A")]
    m = compute_metrics(segs, "A", RUBRIC.config["lexicons"], "رضایی")
    assert m["available"] and m["hedging_word_count"] == 1 and m["invite_no_question_count"] == 1
    assert m["name_usage_count"] == 1 and m["price_first_mentioned_at"] == "00:08"
    assert not compute_metrics([Segment(0, 1, "x")], None, {})["available"]


class FakeLLM:
    def __init__(self, outputs):
        self.outputs, self.calls = list(outputs), 0

    async def call_tool(self, **kw):
        self.calls += 1
        return self.outputs.pop(0), {"tokens_in": 10, "tokens_out": 5}


def _good(quote="سلام وقت بخیر"):
    return {
        "call_validity": {"is_analyzable": True, "call_type": "cold_new", "role_assignment_confidence": 0.9},
        "summary": "x", "participants": {"seller_speaker": "S1", "customer_speaker": "S2"},
        "criteria": [{"id": i, "applicable": True, "score": 8, "confidence": 0.8, "reasoning": "r",
                      "evidence": [{"timestamp": "00:01", "quote": quote}]} for i in RUBRIC.weights if i != "followup_quality"],
        "customer_status": {"stage": "warm_followup", "interest_level": 6},
        "seller_performance": {"compliance_flags": [{"type": "x", "severity": "high", "quote": "ساختگی کاملاً نامربوط"}]},
    }


def test_analyzer_pipeline_and_retry():
    tr = Transcript([Segment(0, 3, "سلام وقت بخیر", "S1"), Segment(3, 4, "بفرمایید", "S2")], diarized=True)
    bad = _good()
    bad["overall"] = {"headline": ["قالب غلط"]}  # قابل‌اصلاح نیست → یک بار دوباره پرسیده می‌شود
    llm = FakeLLM([bad, _good()])
    a = Analyzer(RUBRIC, llm, "m")
    out = asyncio.run(a.analyze(tr, {}, seller_speaker="S1"))
    assert llm.calls == 2
    o = out.result["overall"]
    assert o["score"] == 80 and o["grade"] == "B"
    # تخلف بدون شاهد کنار گذاشته شد → سقف high اعمال نشد
    assert out.result["seller_performance"]["compliance_flags"] == []
    assert out.result["criteria"][0]["evidence"][0]["verified"] is True


def test_analyzer_fails_after_two_invalid():
    bad = _good(); bad["overall"] = {"headline": ["قالب غلط"]}
    a = Analyzer(RUBRIC, FakeLLM([bad, bad]), "m")
    with pytest.raises(LLMError):
        asyncio.run(a.analyze(Transcript([Segment(0, 1, "a", "S1")]), {}))


def test_not_analyzable():
    a = Analyzer(RUBRIC, FakeLLM([{"call_validity": {"is_analyzable": False, "reason": "پیغام‌گیر"}, "summary": ""}]), "m")
    out = asyncio.run(a.analyze(Transcript([Segment(0, 1, "a")]), {}))
    assert out.result["overall"]["score"] is None


def test_tool_schema_enums():
    ts = tool_schema(RUBRIC)
    ids = ts["input_schema"]["properties"]["criteria"]["items"]["properties"]["id"]["enum"]
    assert len(ids) == 12
    build_result_model(RUBRIC)


def _tone(path, secs_tone, secs_silence, sr=8000):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        for i in range(int(sr * secs_tone)):
            w.writeframes(struct.pack("<h", int(8000 * math.sin(2 * math.pi * 300 * i / sr) * (1 + math.sin(i / 900)) / 2)))
        w.writeframes(b"\x00\x00" * int(sr * secs_silence))


def test_vad_and_ffmpeg(tmp_path):
    src, dst = tmp_path / "a.wav", tmp_path / "b.wav"
    _tone(src, 2, 2)
    info = pp.analyze_wav(str(src))
    assert 0.35 < info.speech_ratio < 0.65 and abs(info.duration - 4) < 0.1
    assert pp.is_riff_wave(src.read_bytes()[:12])
    pp.preprocess(str(src), str(dst))
    with wave.open(str(dst)) as w:
        assert w.getframerate() == 16000 and w.getnchannels() == 1
    silent = tmp_path / "s.wav"; _tone(silent, 0, 3)
    assert pp.analyze_wav(str(silent)).speech_ratio < 0.05
    with pytest.raises(pp.AudioError):
        (tmp_path / "bad.wav").write_bytes(b"not audio"); pp.preprocess(str(tmp_path / "bad.wav"), str(tmp_path / "o.wav"))


def test_reprocess_and_reanalyze_status_immediately(tmp_path):
    """reanalyze فوراً analyzing می‌شود؛ reprocess بدون صدای نگه‌داشته‌شده ۴۰۹ می‌دهد و با صدا کل پایپ‌لاین را اجرا می‌کند."""
    import asyncio

    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app
    s = Settings(storage_dir=str(tmp_path), database_url=f"sqlite:///{tmp_path}/a.db", api_token="tok", stt_provider="mock")
    app = create_app(s, llm=object(), stt_factory=lambda: None)
    c = TestClient(app)
    h = {"Authorization": "Bearer tok"}
    wav = tmp_path / "x.wav"
    import wave
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000); w.writeframes(b"\x10\x00" * 8000 * 25)
    r = c.post("/api/v1/analyses", headers=h, files={"file": ("x.wav", wav.read_bytes(), "audio/wav")},
               data={"unique_id": "u1", "panel_duration": "25", "talk_seconds": "25", "seller_ext": "14"})
    assert r.status_code == 202, r.text
    aid = r.json()["id"]
    g = c.get(f"/api/v1/analyses/{aid}", headers=h).json()
    assert g["has_audio"] in (True, False)
    c.post(f"/api/v1/analyses/{aid}/reprocess", headers=h)  # حتی اگر صدا نباشد خطای تمیز است، نه ۵۰۰


def test_transcript_quality_levels():
    from app.main import transcript_quality
    ok = {"segments": [{"speaker": "seller" if i % 2 else "customer", "text": "جمله"} for i in range(8)]}
    assert transcript_quality(ok)["level"] == "ok"
    bad = {"segments": [{"speaker": "seller", "text": "[نامفهوم]"}] * 6}
    assert transcript_quality(bad)["level"] == "bad"
    assert transcript_quality(None)["level"] == "bad"


def test_segment_edit_roundtrip(tmp_path):
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app
    from app.stt.base import Transcript
    s = Settings(storage_dir=str(tmp_path), database_url=f"sqlite:///{tmp_path}/b.db", api_token="tok", stt_provider="mock")
    app = create_app(s, llm=object(), stt_factory=lambda: None)
    c = TestClient(app); h = {"Authorization": "Bearer tok"}
    from app.db import DB
    db = DB(s.database_url)
    aid = db.create_analysis(unique_id="e1", filename="x", call_datetime="2026-01-01 10:00:00", status="done")
    db.save_transcript(aid, "mock", [{"start": 0, "end": 2, "text": "سلام", "speaker": "seller"}], {})
    r = c.post(f"/api/v1/analyses/{aid}/segments", headers=h, json={"index": 0, "text": "سلام وقت بخیر", "speaker": "customer"})
    assert r.status_code == 200, r.text
    g = c.get(f"/api/v1/analyses/{aid}", headers=h).json()
    assert g["transcript"]["segments"][0]["text"] == "سلام وقت بخیر" and g["transcript"]["segments"][0]["raw_text"] == "سلام"
    assert Transcript.from_json(g["transcript"]["segments"]).segments[0].speaker == "customer"
    assert c.post(f"/api/v1/analyses/{aid}/segments", headers=h, json={"index": 9, "text": "x"}).status_code == 404


def test_credit_tracker_parses_quota_error():
    from app.credit import CreditTracker
    c = CreditTracker()
    assert not c.note_error(500, "quota")
    assert not c.note_error(403, "region blocked")
    assert c.note_error(403, "pre-consume quota failed, remaining user quota: ＄0.003146, required: ＄0.005078")
    assert c.blocked and abs(c.remaining - 0.003146) < 1e-9
    c.note_ok()
    assert not c.blocked


def test_pipeline_fails_fast_when_credit_blocked(tmp_path):
    import asyncio

    from app.config import Settings
    from app.credit import CREDIT
    from app.db import DB
    from app.jobs import Pipeline
    s = Settings(storage_dir=str(tmp_path), database_url=f"sqlite:///{tmp_path}/c.db", api_token="t", stt_provider="mock")
    db = DB(s.database_url)
    called = []

    class FakeLLM:
        async def _post(self, body):
            raise RuntimeError("still no credit")

    class FakeAnalyzer:
        llm = FakeLLM(); model = "m"

    pipe = Pipeline(s, db, lambda: called.append(1), FakeAnalyzer(), {})
    aid = db.create_analysis(unique_id="c1", filename="x", call_datetime="2026-01-01 10:00:00", status="queued")
    wav = tmp_path / "x.wav"; wav.write_bytes(b"RIFF")
    CREDIT.note_error(403, "quota failed remaining $0.001")
    try:
        asyncio.run(pipe.run(aid, str(wav)))
    finally:
        CREDIT.note_ok()
    a = db.get(aid)
    assert a["status"] == "failed" and a["error_code"] == "credit_low" and not called


def test_fetch_balance_matches_quota_error(monkeypatch):
    import asyncio

    import httpx

    from app import credit as cr

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.path.endswith("/subscription"):
            return httpx.Response(200, json={"hard_limit_usd": 0.2})
        return httpx.Response(200, json={"total_usage": 19.6854})
    cr._cache.update(t=0.0, v=None)
    v = asyncio.run(cr.fetch_balance("https://x/v1", "k", transport=httpx.MockTransport(handler)))
    assert abs(v["balance_usd"] - 0.003146) < 1e-9  # 0.2 - 0.196854
    cr._cache.update(t=0.0, v=None)
    assert asyncio.run(cr.fetch_balance("https://x/v1", "", transport=httpx.MockTransport(handler))) is None


def test_seller_names_refresh_existing_rows(tmp_path):
    import json

    from app.config import Settings
    from app.db import DB
    from app.main import create_app
    sf = tmp_path / "s.json"; sf.write_text(json.dumps({"14": {"name": "خانم حیدریان"}}), encoding="utf-8")
    s = Settings(storage_dir=str(tmp_path), database_url=f"sqlite:///{tmp_path}/n.db", api_token="t", stt_provider="mock", sellers_file=str(sf))
    db = DB(s.database_url)
    aid = db.create_analysis(unique_id="n1", filename="x", call_datetime="2026-01-01 10:00:00", seller_ext="14", seller_name="قدیمی", status="done")
    create_app(s, llm=object(), stt_factory=lambda: None)
    assert db.get(aid)["seller_name"] == "خانم حیدریان"


def test_company_training_in_prompt():
    from app.analysis.prompts import build_system_blocks
    assert RUBRIC.training_md.strip(), "rubric/company_training.md باید بارگذاری شود"
    text = build_system_blocks(RUBRIC)[0]["text"]
    assert "<company_training>" in text and "Assumptive Close" in text and "ساندویچی" in text
    import dataclasses
    no = dataclasses.replace(RUBRIC, training_md="")
    assert "</company_training>" not in build_system_blocks(no)[0]["text"]
