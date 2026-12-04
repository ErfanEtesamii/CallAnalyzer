import asyncio
import io
import time

import httpx

from app.config import Settings
from app.db import DB
from app.reports import build_docx, flat, followups, weekly


def _mk(db, uid, ext, score, *, fu="فردا ساعت ۱۶", objs=None, weak=2):
    aid = db.create_analysis(unique_id=uid, filename="x", call_datetime="2026-12-01 10:00:00", seller_ext=ext, seller_name=f"کارشناس {ext}", dst_masked="0912***1", status="done")
    res = {"overall": {"score": score, "grade": "C"}, "customer_status": {"stage": "warm_followup", "objections": objs or []},
           "next_best_action": {"recommendation": "ارسال کاتالوگ", "suggested_followup": fu},
           "criteria": [{"id": "a", "name": "کشف نیاز", "applicable": True, "score": 4 if weak else 9}, {"id": "b", "name": "کلوزینگ", "applicable": True, "score": 8}],
           "coaching": {"top_3_improvements": [{"criterion": "a", "action": "سؤال بیشتر بپرسید"}, "نکته‌ی ساده"]}}
    db.save_result(aid, res, "p", None)
    return aid


def test_flat_handles_objects_and_strings():
    assert flat("سلام") == "سلام"
    assert "سؤال" in flat({"criterion": "x", "action": "سؤال", "score": 3}) and "3" not in flat({"action": "سؤال", "score": 3})


def test_followups_and_done_state(tmp_path):
    db = DB(f"sqlite:///{tmp_path}/r.db")
    a = _mk(db, "u1", "14", 50, objs=[{"type": "price", "quote": "گرونه", "handled": False, "timestamp": "00:30"}, {"type": "x", "quote": "ok", "handled": True}])
    r = followups(db)
    assert len(r["followups"]) == 1 and r["followups"][0]["when"] == "فردا ساعت ۱۶"
    assert [o["kind"] for o in r["objections"]] == ["obj0"]
    db.x("INSERT INTO followup_state(analysis_id,kind,done_at) VALUES(?,?,?)", (a, "followup", time.time()))
    assert followups(db)["followups"] == [] and len(followups(db)["objections"]) == 1


def test_weekly_and_docx_font(tmp_path):
    db = DB(f"sqlite:///{tmp_path}/w.db")
    for i, sc in enumerate([40, 60, 80]):
        _mk(db, f"u{i}", "14", sc)
    _mk(db, "z", "18", 90, weak=0)
    rep = weekly(db, 7)
    s14 = next(s for s in rep["sellers"] if s["ext"] == "14")
    assert rep["calls"] == 4 and s14["calls"] == 3 and s14["avg"] == 60.0
    assert s14["weakest"][0][0] == "کشف نیاز" and s14["repeated_weak"][0] == ("کشف نیاز", 3)
    assert s14["coaching"][0]["t"] == "کشف نیاز" and "needs_discovery" not in s14["coaching"][0]["d"]
    data = build_docx(rep)
    import docx
    d = docx.Document(io.BytesIO(data))
    fonts = {r.font.name for p in d.paragraphs for r in p.runs} | {r._r.rPr.rFonts.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}cs") for p in d.paragraphs for r in p.runs if r._r.rPr is not None and r._r.rPr.rFonts is not None}
    assert "B Nazanin" in fonts and "Calibri" not in fonts


def test_stream_progress_and_fallback():
    from app.analysis.openai_compat import OpenAICompatLLM
    import json as js
    chunks = [{"choices": [{"delta": {"content": "{\"a\":"}}]}, {"choices": [{"delta": {"content": "1}"}, "finish_reason": "stop"}]}, {"usage": {"prompt_tokens": 5, "completion_tokens": 3}, "choices": []}]
    sse = "".join(f"data: {js.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
    llm = OpenAICompatLLM("k", base_url="https://x/v1", transport=httpx.MockTransport(lambda r: httpx.Response(200, text=sse)))
    seen = []
    out = asyncio.run(llm._post_stream({"model": "m"}, seen.append))
    assert out["choices"][0]["message"]["content"] == '{"a":1}' and seen == [5, 7] and out["usage"]["completion_tokens"] == 3
    bad = OpenAICompatLLM("k", base_url="https://x/v1", transport=httpx.MockTransport(lambda r: httpx.Response(500, text="no")))
    try:
        asyncio.run(bad._post_stream({"model": "m"}, seen.append))
        assert False
    except RuntimeError:
        pass


def test_report_endpoints(tmp_path):
    from fastapi.testclient import TestClient

    from app.main import create_app
    s = Settings(storage_dir=str(tmp_path), database_url=f"sqlite:///{tmp_path}/e.db", api_token="t", stt_provider="mock")
    c = TestClient(create_app(s, llm=object(), stt_factory=lambda: None)); h = {"Authorization": "Bearer t"}
    from app.db import DB
    aid = _mk(DB(s.database_url), "e1", "14", 55)
    assert c.get("/api/v1/followups", headers=h).json()["followups"][0]["id"] == aid
    assert c.post(f"/api/v1/followups/{aid}/followup/done", headers=h).status_code == 200
    assert c.get("/api/v1/followups", headers=h).json()["followups"] == []
    assert c.delete(f"/api/v1/followups/{aid}/followup/done", headers=h).status_code == 200
    r = c.get("/api/v1/report/weekly.docx", headers=h)
    assert r.status_code == 200 and r.content[:2] == b"PK"
    assert c.get("/api/v1/report/weekly", headers=h).json()["calls"] == 1
    assert "real_cost_per_call" in c.get("/api/v1/credit", headers=h).json()
