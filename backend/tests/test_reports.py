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


def test_credit_unlimited_key_uses_topup(tmp_path, monkeypatch):
    import app.credit as cr
    from fastapi.testclient import TestClient
    from app.main import create_app

    async def fake(*a, **k):
        return {"limit_usd": 100000000.0, "used_usd": 0.7, "balance_usd": 99999999.3}
    monkeypatch.setattr(cr, "fetch_balance", fake)
    monkeypatch.setenv("CREDIT_TOPUP_USD", "14.7")
    s = Settings(storage_dir=str(tmp_path), database_url=f"sqlite:///{tmp_path}/c.db", api_token="t", stt_provider="mock", llm_provider="deepseek", deepseek_api_key="k")
    c = TestClient(create_app(s, llm=object(), stt_factory=lambda: None))
    w = c.get("/api/v1/credit?fresh=1", headers={"Authorization": "Bearer t"}).json()["wallet"]
    assert w["balance_usd"] == 14.0 and w["limit_usd"] == 14.7 and w["derived"] is True


def test_backup_rotation_and_restore(tmp_path):
    from app import system as sysm
    db = DB(f"sqlite:///{tmp_path}/b.db")
    _mk(db, "bk1", "14", 55)
    bd = tmp_path / "backups"; bd.mkdir()
    for i in range(4):
        sysm.run_backup(db.conn, bd, keep=3)
        import time as _t; _t.sleep(1.05)
    items = sysm.list_backups(bd)
    assert len(items) == 3 and items[0]["at"] >= items[-1]["at"]
    import sqlite3
    c = sqlite3.connect(bd / items[0]["name"]); assert c.execute("select count(*) from analyses").fetchone()[0] == 1; c.close()


def test_alert_logic_and_telegram():
    from app import system as sysm
    N = 1_800_000_000.0
    rt = {"alert": {"enabled": True, "token": "t", "chat_id": "1", "threshold": 1.0}}
    assert sysm.should_alert(rt, 0.5, False, N) is True
    rt["alert_state"]["last"] = N
    assert sysm.should_alert(rt, 0.5, False, N + 3600) is False       # تکرار نکند
    assert sysm.should_alert(rt, 0.5, False, N + 13 * 3600) is True
    assert sysm.should_alert(rt, 5.0, False, N + 20000) is False and rt["alert_state"]["last"] == 0  # بازیابی → ریست
    assert sysm.should_alert({"alert": {"enabled": False}}, 0.0, True, 5.0) is False
    ok, err = asyncio.run(sysm.send_telegram("t", "1", "x", transport=httpx.MockTransport(lambda r: httpx.Response(200, json={"ok": True}))))
    assert ok and not err
    ok, err = asyncio.run(sysm.send_telegram("t", "1", "x", transport=httpx.MockTransport(lambda r: httpx.Response(401, json={"ok": False, "description": "Unauthorized"}))))
    assert not ok and "Unauthorized" in err


def test_system_endpoints(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import create_app
    import app.credit as cr

    async def fake(base, key, **k):
        return {"limit_usd": 10.0, "used_usd": 1.0, "balance_usd": 9.0} if key.startswith("good") else None
    monkeypatch.setattr(cr, "fetch_balance", fake)
    s = Settings(storage_dir=str(tmp_path / "st"), database_url=f"sqlite:///{tmp_path}/s.db", api_token="t", stt_provider="mock", llm_provider="deepseek", deepseek_api_key="old-key-123456")
    c = TestClient(create_app(s, llm=object(), stt_factory=lambda: None)); h = {"Authorization": "Bearer t"}
    j = c.get("/api/v1/system", headers=h).json()
    assert j["backup"]["count"] == 0 and j["key"]["hint"] == "…3456"
    assert c.post("/api/v1/system/backup", headers=h).json()["backup"]["last"]["size"] > 0
    assert c.get("/api/v1/system", headers=h).json()["backup"]["count"] == 1
    assert c.post("/api/v1/system/alert", json={"enabled": True, "chat_id": "5"}, headers=h).status_code == 400
    r = c.post("/api/v1/system/alert", json={"enabled": True, "token": "SECRET:tok", "chat_id": "5", "threshold": 2}, headers=h).json()
    assert r["alert"]["enabled"] and r["alert"]["token_hint"] and "SECRET" not in str(r)
    assert c.post("/api/v1/system/key", json={"key": "bad-key-1234567"}, headers=h).status_code == 400
    assert s.deepseek_api_key == "old-key-123456"
    r = c.post("/api/v1/system/key", json={"key": "good-key-abcdefg"}, headers=h)
    assert r.status_code == 200 and s.deepseek_api_key == "good-key-abcdefg" and r.json()["key"]["hint"] == "…defg" and "good-key-abcdefg" not in r.text
    assert c.get("/api/v1/system").status_code in (401, 403)


def test_system_config_endpoint(tmp_path):
    import json as js
    from fastapi.testclient import TestClient
    from app.main import create_app
    sf = tmp_path / "sellers.json"; sf.write_text("{}", encoding="utf-8")
    s = Settings(storage_dir=str(tmp_path / "st"), database_url=f"sqlite:///{tmp_path}/c.db", api_token="t", stt_provider="mock", sellers_file=str(sf))
    c = TestClient(create_app(s, llm=object(), stt_factory=lambda: None)); h = {"Authorization": "Bearer t"}
    assert c.post("/api/v1/system/config", json={"daily_budget_usd": 0}, headers=h).status_code == 400
    assert c.post("/api/v1/system/config", json={"retention_audio_days": 999}, headers=h).status_code == 400
    aid = _mk(DB(s.database_url), "cfg1", "14", 50)
    r = c.post("/api/v1/system/config", json={"daily_budget_usd": 5, "retention_audio_days": 3, "llm_stream": True, "sellers": {"14": "خانم حیدریان", "x": "bad"}}, headers=h).json()
    assert r["config"]["daily_budget_usd"] == 5 and s.retention_audio_days == 3 and r["config"]["sellers"] == {"14": "خانم حیدریان"}
    assert js.loads(sf.read_text(encoding="utf-8"))["14"]["name"] == "خانم حیدریان"
    from app import system as sysm
    assert sysm.load_runtime(tmp_path / "st")["config"]["retention_audio_days"] == 3
    # بعد از «ریستارت» مقادیر از runtime.json برمی‌گردند
    s2 = Settings(storage_dir=str(tmp_path / "st"), database_url=f"sqlite:///{tmp_path}/c.db", api_token="t", stt_provider="mock", sellers_file=str(sf))
    create_app(s2, llm=object(), stt_factory=lambda: None); assert s2.daily_budget_usd == 5.0 and s2.retention_audio_days == 3
