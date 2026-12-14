"""FastAPI app. اجرا: uvicorn app.main:app"""
from __future__ import annotations

import asyncio
import json
import time
import mimetypes
import os
import uuid
from pathlib import Path

from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel

from app.credit import CREDIT
from app.analysis.analyzer import Analyzer, AnthropicLLM
from app.analysis.gemini import GeminiLLM
from app.analysis.rubric_loader import load_rubric
from app.audio.preprocess import is_riff_wave
from app.auth import RateLimiter, make_auth
from app.config import Settings
from app.db import DB
from app.ext_dist import BundleCache, make_zip
from app.jobs import Pipeline
from app.live import add_routes as add_live_routes
from app.stt.registry import build_provider
from app.util import hash_phone, hms_to_seconds, mask_phone, parse_filename

VERSION = "1.0.0"


class AlertIn(BaseModel):
    enabled: bool = False
    token: str | None = None
    chat_id: str = ""
    threshold: float = 1.0


class KeyIn(BaseModel):
    key: str


class ConfigIn(BaseModel):
    daily_budget_usd: float | None = None
    retention_audio_days: int | None = None
    llm_stream: bool | None = None
    sellers: dict[str, str] | None = None


class BatchIn(BaseModel):
    unique_ids: list[str]


class ReIn(BaseModel):
    seller_speaker: str | None = None
    force: bool = False


class OverrideIn(BaseModel):
    field: str
    new: float | str
    note: str = ""


class SegEditIn(BaseModel):
    index: int
    text: str | None = None
    speaker: str | None = None


def transcript_quality(tr: dict | None) -> dict:
    """سطح اعتماد متن از نشانه‌های ساده: نامفهوم‌ها، تعداد جمله‌ها، ناشناخته‌بودن گوینده‌ها. level: ok | warn | bad"""
    segs = [x for x in (tr or {}).get("segments", []) if x.get("speaker") not in ("music", "ivr")]
    if not segs:
        return {"level": "bad", "reasons": ["متنی ثبت نشده است."], "unclear": 0}
    unclear = sum(1 for x in segs if "نامفهوم" in (x.get("text") or ""))
    ratio = unclear / len(segs)
    speakers = {x.get("speaker") for x in segs if x.get("speaker")}
    reasons = []
    if ratio > 0.25: reasons.append("بخش بزرگی از متن نامفهوم است.")
    elif ratio > 0.1: reasons.append("چند بخش نامفهوم است.")
    if len(segs) < 4: reasons.append("تعداد جمله‌ها بسیار کم است.")
    if len(speakers) < 2: reasons.append("فقط یک گوینده تشخیص داده شده است.")
    level = "bad" if ratio > 0.25 or len(segs) < 4 else "warn" if reasons else "ok"
    return {"level": level, "reasons": reasons, "unclear": unclear, "engine": (tr or {}).get("provider")}


class NoteIn(BaseModel):
    text: str


class FeedbackIn(BaseModel):
    criterion_id: str
    agrees: bool
    manager_score: float | None = None
    reason: str = ""


def create_app(settings: Settings | None = None, llm=None, stt_factory=None) -> FastAPI:
    s = settings or Settings.from_env()
    db = DB(s.database_url)
    db.fail_interrupted()  # کارهای مانده از قبل از ری‌استارت
    rubric = load_rubric(s.rubric_dir)
    sellers = json.loads(Path(s.sellers_file).read_text(encoding="utf-8")) if Path(s.sellers_file).exists() else {}
    for ext, v in sellers.items():  # نام فروشنده‌ها همیشه از فایل جاری خوانده شود؛ ردیف‌های قدیمی هم هم‌نام شوند
        nm = v.get("name") if isinstance(v, dict) else v
        if nm:
            db.x("UPDATE analyses SET seller_name=? WHERE seller_ext=? AND (seller_name IS NULL OR seller_name<>?)", (nm, str(ext), nm))
    vocab = Path("domain_vocab.txt").read_text(encoding="utf-8").replace("\n", "، ") if Path("domain_vocab.txt").exists() else ""
    from app import system as sysm
    _rt0 = sysm.load_runtime(Path(s.storage_dir))
    _cf = _rt0.get("config") or {}
    if "daily_budget_usd" in _cf:
        s.daily_budget_usd = float(_cf["daily_budget_usd"])
    if "retention_audio_days" in _cf:
        s.retention_audio_days = int(_cf["retention_audio_days"])
    if "llm_stream" in _cf:
        os.environ["LLM_STREAM"] = "1" if _cf["llm_stream"] else "0"
    if _rt0.get("key") and s.llm_provider == "deepseek":
        s.deepseek_api_key = _rt0["key"]  # کلیدی که از پنل عوض شده بر .env مقدم است
    if llm is None:
        if s.llm_provider == "openrouter":  # مدل‌های :free هم هست؛ سقف رایگان: ۲۰ درخواست در دقیقه و ۵۰ در روز
            from app.analysis.openai_compat import OpenAICompatLLM
            llm = OpenAICompatLLM(s.openrouter_api_key, base_url="https://openrouter.ai/api/v1", key_name="OPENROUTER_API_KEY") if s.openrouter_api_key else None
        elif s.llm_provider == "deepseek":
            from app.analysis.openai_compat import OpenAICompatLLM
            llm = OpenAICompatLLM(s.deepseek_api_key, base_url=s.llm_base_url) if s.deepseek_api_key else None
        elif s.llm_provider == "gemini":
            llm = GeminiLLM(s.gemini_api_key, thinking_budget=s.gemini_thinking_budget) if s.gemini_api_key else None
        else:
            llm = AnthropicLLM(s.anthropic_api_key) if s.anthropic_api_key else None
    pipe = Pipeline(s, db, stt_factory or (lambda: build_provider(s, vocab_prompt=vocab)),
                    Analyzer(rubric, llm, s.analysis_model, s.redact_pii) if llm else None, sellers)  # type: ignore[arg-type]
    state = {"rubric": rubric}
    ext_cache = BundleCache(s.extension_dir)
    storage = Path(s.storage_dir); storage.mkdir(parents=True, exist_ok=True)

    app = FastAPI(title="Call Analyzer", version=VERSION)
    app.add_middleware(CORSMiddleware, allow_origins=s.allowed_origins, allow_methods=["GET", "POST", "DELETE"],
                       allow_headers=["Authorization", "Content-Type"])
    auth = make_auth([s.api_token], RateLimiter())

    @app.get("/health")
    def health():
        return {"ok": True, "llm": llm is not None, "llm_provider": s.llm_provider, "stt": s.stt_provider}

    def _ext_bundle():
        try:
            return ext_cache.get()
        except FileNotFoundError:
            raise HTTPException(404, "پوشه‌ی extension روی سرور پیدا نشد (EXTENSION_DIR).")

    @app.get("/api/v1/version")
    def version(_: str = Depends(auth)):
        try:
            ext_build = ext_cache.get().build
        except FileNotFoundError:
            ext_build = None
        return {"backend": VERSION, "rubric": state["rubric"].version, "model": s.analysis_model, "extension_build": ext_build}

    # --- توزیع اکستنشن (برای همگام‌سازی خودکار کامپیوترهای کاربران؛ بدون ری‌استارت سرور) ---
    @app.get("/api/v1/ext/manifest")
    def ext_manifest(_: str = Depends(auth)):
        return Response(json.dumps(_ext_bundle().index()), media_type="application/json", headers={"Cache-Control": "no-store"})

    @app.get("/api/v1/ext/file/{path:path}")
    def ext_file(path: str, _: str = Depends(auth)):
        data = _ext_bundle().files.get(path)
        if data is None:
            raise HTTPException(404, "فایل یافت نشد.")
        return Response(data, media_type=mimetypes.guess_type(path)[0] or "application/octet-stream",
                        headers={"Cache-Control": "no-store"})

    @app.get("/api/v1/ext/bundle.zip")
    def ext_zip(_: str = Depends(auth)):
        return Response(make_zip(_ext_bundle()), media_type="application/zip", headers={"Cache-Control": "no-store"})

    @app.post("/api/v1/analyses", status_code=202)
    async def create(bg: BackgroundTasks, file: UploadFile = File(...), unique_id: str = Form(...),
                     namefile: str = Form(""), call_date: str = Form(""), call_time: str = Form(""),
                     src: str = Form(""), dst: str = Form(""), panel_duration: str = Form("0"), talk_seconds: str = Form(""),
                     seller_ext: str = Form(""), direction: str = Form("out"), force: bool = Form(False),
                     user: str = Depends(auth)):
        if pipe.analyzer is None:
            raise HTTPException(503, "کلید مدل تحلیل روی سرور تنظیم نشده است (ANTHROPIC_API_KEY یا GEMINI_API_KEY).")
        ex = db.get_by_uid(unique_id)
        live = unique_id in pipe.inflight and not pipe.inflight[unique_id].done()
        # فقط کار تمام‌شده یا کاری که واقعاً در حال اجراست «موجود» حساب می‌شود؛ کار نیمه‌کاره‌ی بی‌پردازنده (مثلاً پس از ری‌استارت) دوباره اجرا می‌شود.
        if ex and not force and (ex["status"] == "done" or live):
            return {"id": ex["id"], "status": ex["status"], "existing": True}
        if live:
            return {"id": ex["id"] if ex else None, "status": "queued", "existing": True}
        dur = hms_to_seconds(panel_duration)
        talk = int(talk_seconds) if talk_seconds.strip().isdigit() else dur
        if talk and talk < s.min_call_seconds:
            raise HTTPException(422, f"مدت تماس کمتر از {s.min_call_seconds} ثانیه است.")
        parsed = parse_filename(namefile) if namefile else None
        ext = seller_ext or (parsed.extension if parsed else "")
        raw = storage / f"{uuid.uuid4().hex}.wav"
        size = 0
        with raw.open("wb") as out:
            while chunk := await file.read(1 << 20):
                size += len(chunk)
                if size > s.max_upload_mb << 20:
                    out.close(); raw.unlink(missing_ok=True)
                    raise HTTPException(413, "حجم فایل بیش از حد مجاز است.")
                out.write(chunk)
        if not is_riff_wave(raw.read_bytes()[:12]):
            raw.unlink(missing_ok=True)
            raise HTTPException(422, "فایل WAV معتبر نیست (شاید نشست پنل منقضی شده).")
        fields = dict(unique_id=unique_id, filename=namefile, call_datetime=(parsed.call_datetime.isoformat() if parsed else f"{call_date} {call_time}"),
                      src_masked=mask_phone(src), dst_masked=mask_phone(dst or (parsed.number if parsed else "")),
                      dst_hash=hash_phone(dst or (parsed.number if parsed else ""), s.api_token), seller_ext=ext,
                      seller_name=sellers.get(ext, {}).get("name") if isinstance(sellers.get(ext), dict) else sellers.get(ext),
                      direction=(parsed.direction if parsed else direction), panel_duration=dur, status="queued")
        if ex:
            db.update_analysis(ex["id"], **{k: v for k, v in fields.items() if k != "unique_id"})
            aid = ex["id"]
        else:
            aid = db.create_analysis(**fields)
        db.audit(user, "create", aid)
        pipe.inflight[unique_id] = asyncio.create_task(pipe.run(aid, str(raw)))
        return {"id": aid, "status": "queued"}

    def _owned(aid: int) -> dict:
        a = db.get(aid)
        if not a:
            raise HTTPException(404, "تحلیل یافت نشد.")
        return a

    @app.get("/api/v1/credit")
    async def credit(fresh: int = 0, _: str = Depends(auth)):
        """وضعیت اعتبار: مصرف تخمینی امروز/۳۰ روز، و اگر MONTHLY_CREDIT_USD تنظیم باشد باقی‌مانده‌ی تخمینی؛ همراه آخرین خطای سهمیه."""
        import time as _t
        day, month = db.spend_today(), db.q("SELECT COALESCE(SUM(cost_estimate),0) s FROM usage_log WHERE created_at>=?", (_t.time() - 30 * 86400,))[0]["s"]
        total = float(os.environ.get("CREDIT_TOPUP_USD") or 0) or None
        spent_since = db.q("SELECT COALESCE(SUM(cost_estimate),0) s FROM usage_log WHERE created_at>=?", (float(os.environ.get("CREDIT_TOPUP_TS") or 0),))[0]["s"] if total else None
        from app.credit import fetch_balance
        bal = await fetch_balance(s.llm_base_url, s.deepseek_api_key, ttl=0 if fresh else 15) if s.llm_provider == "deepseek" else None
        if bal is not None and bal["limit_usd"] >= 1e6 and total:
            # کلید بدون سقف: موجودی واقعی کیف پول از طریق کلید دیده نمی‌شود؛ از مبلغ شارژ (CREDIT_TOPUP_USD) منهای مصرف ثبت‌شده‌ی کلید حساب می‌کنیم
            bal = {"limit_usd": round(total, 6), "used_usd": bal["used_usd"], "balance_usd": round(total - bal["used_usd"], 6), "derived": True}
        st = CREDIT.state()
        if bal is not None:  # موجودی زنده معتبرتر از حدس است: زیر حداقل لازم برای یک تحلیل (~۰٫۰۱) یعنی مسدود
            st["blocked"] = bal["balance_usd"] < 0.01
            if not st["blocked"]:
                CREDIT.note_ok()  # شارژ شده؛ وضعیت «مسدود» قدیمی پاک شود
            st["remaining_usd"] = bal["balance_usd"]
        rc = db.q("SELECT cost_real FROM call_cost ORDER BY created_at DESC LIMIT 30")
        real = {"avg": round(sum(r["cost_real"] for r in rc) / len(rc), 5), "n": len(rc)} if rc else None
        return {"real_cost_per_call": real, "spent_today": round(day, 4), "spent_30d": round(month, 4), "daily_budget": s.daily_budget_usd,
                "estimated_remaining": round(total - spent_since, 4) if total else None, "wallet": bal, **st}

    # --- مدیریت سیستم: پشتیبان، هشدار تلگرام، کلید API ---
    bdir = sysm.backup_dir(storage)
    rt_lock = asyncio.Lock()

    def _sys_info():
        rt = sysm.load_runtime(storage); al = rt.get("alert") or {}; bl = sysm.list_backups(bdir)
        return {"version": VERSION, "backup": {"last": bl[0] if bl else None, "count": len(bl), "keep": sysm.KEEP_BACKUPS, "items": bl[:10], "auto": "روزانه"},
                "alert": {"enabled": bool(al.get("enabled")), "chat_id": al.get("chat_id") or "", "threshold": float(al.get("threshold") or 1.0), "token_hint": sysm.hint(al.get("token")), "last": (rt.get("alert_state") or {}).get("last") or None},
                "config": {"daily_budget_usd": s.daily_budget_usd, "retention_audio_days": s.retention_audio_days, "llm_stream": os.environ.get("LLM_STREAM", "0") == "1",
                           "sellers": {str(k): (v.get("name") if isinstance(v, dict) else v) for k, v in sellers.items()}},
                "key": {"hint": sysm.hint(s.deepseek_api_key), "from_panel": bool(rt.get("key")), "provider": s.llm_provider}}

    @app.get("/api/v1/system")
    def system_info(_: str = Depends(auth)):
        return _sys_info()

    @app.post("/api/v1/system/backup")
    def system_backup(user: str = Depends(auth)):
        db.audit(user, "backup", None)
        with db.lock:
            info = sysm.run_backup(db.conn, bdir)
        return {"ok": True, **_sys_info()}

    @app.post("/api/v1/system/alert")
    async def system_alert(b: AlertIn, user: str = Depends(auth)):
        async with rt_lock:
            rt = sysm.load_runtime(storage); old = rt.get("alert") or {}
            tok = (b.token or "").strip() or old.get("token") or ""
            if b.enabled and not (tok and b.chat_id.strip()):
                raise HTTPException(400, "برای فعال‌سازی هشدار، توکن ربات و شناسه‌ی چت را وارد کنید.")
            rt["alert"] = {"enabled": b.enabled, "token": tok, "chat_id": b.chat_id.strip(), "threshold": min(max(b.threshold, 0.1), 1000.0)}
            sysm.save_runtime(storage, rt)
        db.audit(user, "alert_config", None)
        return _sys_info()

    @app.post("/api/v1/system/alert/test")
    async def system_alert_test(_: str = Depends(auth)):
        al = sysm.load_runtime(storage).get("alert") or {}
        if not (al.get("token") and al.get("chat_id")):
            raise HTTPException(400, "ابتدا توکن ربات و شناسه‌ی چت را ذخیره کنید.")
        ok, err = await sysm.send_telegram(al["token"], al["chat_id"], "✅ پیام آزمایشی: هشدار اعتبار تحلیل تماس فعال است.")
        if not ok:
            raise HTTPException(502, "ارسال نشد: " + err)
        return {"ok": True}

    @app.post("/api/v1/system/key")
    async def system_key(b: KeyIn, user: str = Depends(auth)):
        key = b.key.strip()
        if s.llm_provider != "deepseek":
            raise HTTPException(400, "تعویض کلید از پنل فقط برای سرویس فعلی (API سازگار با OpenAI) پشتیبانی می‌شود.")
        if len(key) < 12 or " " in key:
            raise HTTPException(400, "قالب کلید درست نیست.")
        from app import credit as _cr
        _cr._cache.update(t=0, v=None)
        bal = await _cr.fetch_balance(s.llm_base_url, key, ttl=0)
        if bal is None:
            raise HTTPException(400, "کلید معتبر نیست یا سرویس در دسترس نیست؛ کلید قبلی دست‌نخورده ماند.")
        async with rt_lock:
            rt = sysm.load_runtime(storage); rt["key"] = key; sysm.save_runtime(storage, rt)
        s.deepseek_api_key = key
        if llm is not None and hasattr(llm, "api_key"):
            llm.api_key = key
        CREDIT.note_ok(); _cr._cache.update(t=0, v=None)
        db.audit(user, "api_key_changed", None)
        return {"ok": True, "wallet": bal, **_sys_info()}

    @app.post("/api/v1/system/config")
    async def system_config(b: ConfigIn, user: str = Depends(auth)):
        async with rt_lock:
            rt = sysm.load_runtime(storage); cf = rt.setdefault("config", {})
            if b.daily_budget_usd is not None:
                if not 0.1 <= b.daily_budget_usd <= 10000:
                    raise HTTPException(400, "سقف هزینه‌ی روزانه باید بین ۰٫۱ و ۱۰٬۰۰۰ دلار باشد.")
                s.daily_budget_usd = cf["daily_budget_usd"] = round(b.daily_budget_usd, 2)
            if b.retention_audio_days is not None:
                if not 0 <= b.retention_audio_days <= 365:
                    raise HTTPException(400, "مدت نگهداری فایل صوتی باید بین ۰ و ۳۶۵ روز باشد (۰ یعنی همان لحظه پاک شود).")
                s.retention_audio_days = cf["retention_audio_days"] = int(b.retention_audio_days)
            if b.llm_stream is not None:
                cf["llm_stream"] = bool(b.llm_stream); os.environ["LLM_STREAM"] = "1" if b.llm_stream else "0"
            if b.sellers is not None:
                clean = {str(k).strip(): str(v).strip()[:60] for k, v in b.sellers.items() if str(k).strip().isdigit() and str(v).strip()}
                Path(s.sellers_file).parent.mkdir(parents=True, exist_ok=True)
                Path(s.sellers_file).write_text(json.dumps({k: {"name": v} for k, v in clean.items()}, ensure_ascii=False, indent=2), encoding="utf-8")
                sellers.clear(); sellers.update({k: {"name": v} for k, v in clean.items()})
                for ext, nm in clean.items():
                    db.x("UPDATE analyses SET seller_name=? WHERE seller_ext=? AND (seller_name IS NULL OR seller_name<>?)", (nm, ext, nm))
            sysm.save_runtime(storage, rt)
        db.audit(user, "config_changed", None)
        return _sys_info()

    async def _backup_loop():
        await asyncio.sleep(60)
        while True:
            try:
                bl = sysm.list_backups(bdir)
                if not bl or time.time() - bl[0]["at"] > 23 * 3600:
                    with db.lock:
                        sysm.run_backup(db.conn, bdir)
            except Exception:  # noqa: BLE001
                pass
            await asyncio.sleep(3600)

    async def _alert_loop():
        from app import credit as _cr
        await asyncio.sleep(90)
        while True:
            try:
                rt = sysm.load_runtime(storage)
                if (rt.get("alert") or {}).get("enabled"):
                    bal = await _cr.fetch_balance(s.llm_base_url, s.deepseek_api_key, ttl=0) if s.llm_provider == "deepseek" else None
                    total = float(os.environ.get("CREDIT_TOPUP_USD") or 0) or None
                    b = bal["balance_usd"] if bal and not (bal["limit_usd"] >= 1e6 and total) else (round(total - bal["used_usd"], 6) if bal and total else None)
                    if b is not None and bal and bal["limit_usd"] >= 1e6 and not total:
                        b = None  # کلید بدون سقف: موجودی قابل‌اتکا نیست
                    blocked = CREDIT.blocked or (b is not None and b < 0.01)
                    if sysm.should_alert(rt, b, blocked, time.time()):
                        al = rt["alert"]; ok, _ = await sysm.send_telegram(al["token"], al["chat_id"], sysm.alert_text(b, blocked))
                        if ok:
                            rt["alert_state"]["last"] = time.time()
                    sysm.save_runtime(storage, rt) if rt.get("alert_state") is not None else None
            except Exception:  # noqa: BLE001
                pass
            await asyncio.sleep(300)

    @app.on_event("startup")
    async def _start_bg():
        asyncio.create_task(_backup_loop()); asyncio.create_task(_alert_loop())

    @app.get("/api/v1/followups")
    def followups_(days: int = 30, done: int = 0, _: str = Depends(auth)):
        from app.reports import followups
        return followups(db, min(max(days, 1), 180), bool(done))

    @app.post("/api/v1/followups/{aid}/{kind}/done")
    def followup_done(aid: int, kind: str, user: str = Depends(auth)):
        _owned(aid); db.audit(user, "followup_done", aid)
        db.x("INSERT OR REPLACE INTO followup_state(analysis_id,kind,done_at) VALUES(?,?,strftime('%s','now'))", (aid, kind[:20]))
        return {"ok": True}

    @app.delete("/api/v1/followups/{aid}/{kind}/done")
    def followup_undo(aid: int, kind: str, _: str = Depends(auth)):
        _owned(aid); db.x("DELETE FROM followup_state WHERE analysis_id=? AND kind=?", (aid, kind[:20]))
        return {"ok": True}

    @app.get("/api/v1/report/weekly")
    def weekly_(days: int = 7, _: str = Depends(auth)):
        from app.reports import weekly
        return weekly(db, min(max(days, 1), 90))

    @app.get("/api/v1/report/weekly.docx")
    def weekly_docx(days: int = 7, _: str = Depends(auth)):
        from app.reports import build_docx, weekly
        data = build_docx(weekly(db, min(max(days, 1), 90)))
        return Response(data, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        headers={"Content-Disposition": 'attachment; filename="weekly-report.docx"'})

    @app.get("/api/v1/analyses/by-unique-id/{uid}")
    def by_uid(uid: str, _: str = Depends(auth)):
        a = db.get_by_uid(uid)
        if not a:
            raise HTTPException(404, "یافت نشد.")
        return a


    @app.post("/api/v1/analyses/batch-status")
    def batch(b: BatchIn, _: str = Depends(auth)):
        return db.batch_status(b.unique_ids[:500])

    @app.get("/api/v1/analyses")
    def list_(seller_ext: str | None = None, date_from: str | None = None, date_to: str | None = None,
              min_score: float | None = None, max_score: float | None = None, stage: str | None = None,
              status: str | None = None, search: str | None = None, tag: str | None = None,
              sort: str = "created_at", desc: bool = True, limit: int = 50, offset: int = 0, _: str = Depends(auth)):
        return db.list(seller_ext=seller_ext, date_from=date_from, date_to=date_to, min_score=min_score,
                       max_score=max_score, stage=stage, status=status, search=search, tag=tag, sort=sort,
                       desc=desc, limit=min(limit, 200), offset=offset)

    @app.get("/api/v1/analyses/{aid}")
    def get(aid: int, user: str = Depends(auth)):
        a = _owned(aid); db.audit(user, "view", aid)
        a["transcript"] = db.get_transcript(aid)
        a["has_audio"] = bool(a.get("audio_path")) and Path(a["audio_path"]).exists()
        a["quality"] = transcript_quality(a["transcript"])
        a["cost_usd"] = round(sum(r["cost_estimate"] or 0 for r in db.q("SELECT cost_estimate FROM usage_log WHERE analysis_id=?", (aid,))), 4)
        return a

    @app.post("/api/v1/analyses/{aid}/segments")
    def edit_segment(aid: int, b: SegEditIn, user: str = Depends(auth)):
        """اصلاح دستی یک جمله‌ی ترنسکریپت (متن و/یا گوینده). تحلیل بعد از اصلاح با «تحلیل مجدد» به‌روز می‌شود."""
        a = _owned(aid); tr = db.get_transcript(aid)
        if not tr or not (0 <= b.index < len(tr["segments"])):
            raise HTTPException(404, "این جمله پیدا نشد.")
        sg = tr["segments"][b.index]
        if b.text is not None:
            t = b.text.strip()
            if not t or len(t) > 2000:
                raise HTTPException(422, "متن نامعتبر است.")
            sg.setdefault("raw_text", sg.get("text"))
            sg["text"] = t
        if b.speaker is not None:
            if b.speaker not in {"seller", "customer"} and not any(b.speaker == x.get("speaker") for x in tr["segments"]):
                raise HTTPException(422, "گوینده نامعتبر است.")
            sg["speaker"] = b.speaker
        sg["confidence"] = 1.0  # ویرایش دستی = قطعی
        db.save_transcript(aid, tr["provider"], tr["segments"], tr.get("quality") or {})
        db.audit(user, "edit_segment", aid)
        return {"ok": True, "segment": sg}

    @app.get("/api/v1/analyses/{aid}/events")
    async def events(aid: int, _: str = Depends(auth)):
        _owned(aid)

        async def gen():
            last = None
            for _i in range(600):
                st = db.get(aid)["status"]
                if st != last:
                    yield f"data: {json.dumps({'status': st})}\n\n"; last = st
                if st in {"done", "failed"}:
                    return
                await asyncio.sleep(1)
        return StreamingResponse(gen(), media_type="text/event-stream")


    @app.post("/api/v1/analyses/{aid}/reanalyze", status_code=202)
    async def reanalyze(aid: int, b: ReIn | None = None, user: str = Depends(auth)):
        _owned(aid); db.audit(user, "reanalyze", aid)
        pipe.set_status(aid, "analyzing", error_code=None, error_message=None)  # همین‌جا، تا پنل بلافاصله «در حال تحلیل» ببیند نه نتیجه‌ی قدیمی
        asyncio.create_task(pipe.reanalyze(aid, b.seller_speaker if b else None, bool(b and b.force)))
        return {"id": aid, "status": "analyzing"}

    @app.post("/api/v1/analyses/{aid}/reprocess", status_code=202)
    async def reprocess(aid: int, user: str = Depends(auth)):
        """از صدای نگه‌داشته‌شده روی سرور، کل پایپ‌لاین (رونویسی، نقش‌ها، تحلیل) را دوباره اجرا می‌کند."""
        a = _owned(aid)
        p = a.get("audio_path")
        if not p or not Path(p).exists():
            raise HTTPException(409, "صدای اصلی این تماس روی سرور نگه داشته نشده است؛ آن را از پنل دوباره تحلیل کنید.")
        if a["status"] in {"queued", "preprocessing", "transcribing", "analyzing"}:
            return {"id": aid, "status": a["status"], "existing": True}
        db.audit(user, "reprocess", aid)
        pipe.set_status(aid, "queued", error_code=None, error_message=None)
        pipe.inflight[a["unique_id"]] = asyncio.create_task(pipe.run(aid, p))
        return {"id": aid, "status": "queued"}


    @app.post("/api/v1/analyses/{aid}/override")
    def override(aid: int, b: OverrideIn, user: str = Depends(auth)):
        a = _owned(aid)
        old = (a["result"] or {}).get("overall", {}).get(b.field) if a["result"] else None
        db.x("INSERT INTO overrides(analysis_id,user,field,old,new,note,created_at) VALUES(?,?,?,?,?,?,strftime('%s','now'))",
             (aid, user, b.field, str(old), str(b.new), b.note))
        db.audit(user, "override", aid)
        return {"ok": True}


    @app.post("/api/v1/analyses/{aid}/notes")
    def note(aid: int, b: NoteIn, user: str = Depends(auth)):
        _owned(aid)
        db.x("INSERT INTO notes(analysis_id,user,text,created_at) VALUES(?,?,?,strftime('%s','now'))", (aid, user, b.text))
        return {"ok": True}


    @app.post("/api/v1/analyses/{aid}/feedback")
    def feedback(aid: int, b: FeedbackIn, _: str = Depends(auth)):
        a = _owned(aid)
        ms = next((c["score"] for c in (a["result"] or {}).get("criteria", []) if c["id"] == b.criterion_id), None)
        db.x("INSERT INTO feedback(analysis_id,criterion_id,agrees,manager_score,reason,model_score,created_at) VALUES(?,?,?,?,?,?,strftime('%s','now'))",
             (aid, b.criterion_id, int(b.agrees), b.manager_score, b.reason, ms))
        return {"ok": True}

    @app.delete("/api/v1/analyses/{aid}")
    def delete(aid: int, user: str = Depends(auth)):
        _owned(aid)
        p = db.delete(aid); db.audit(user, "delete", aid)
        if p:
            Path(p).unlink(missing_ok=True)
        return {"ok": True}

    @app.get("/api/v1/analyses/{aid}/audio")
    def audio(aid: int, _: str = Depends(auth)):
        a = _owned(aid)
        if not a.get("audio_path") or not Path(a["audio_path"]).exists():
            raise HTTPException(404, "فایل صوتی نگهداری نشده است.")
        return FileResponse(a["audio_path"], media_type="audio/wav")

    @app.get("/api/v1/sellers/stats")
    def sellers_stats(_: str = Depends(auth)):
        return db.seller_stats()

    @app.get("/api/v1/sellers/{ext}/stats")
    def seller_stats(ext: str, _: str = Depends(auth)):
        return db.seller_stats(ext)

    @app.get("/api/v1/rubric")
    def rubric_get(_: str = Depends(auth)):
        r = state["rubric"]
        return {"version": r.version, "criteria": r.criteria, "scoring": r.schema["scoring"], "markdown": r.rubric_md}

    @app.post("/api/v1/rubric/reload")
    def rubric_reload(user: str = Depends(auth)):
        r = load_rubric(s.rubric_dir)
        state["rubric"] = r
        if pipe.analyzer:
            pipe.analyzer = Analyzer(r, pipe.analyzer.llm, s.analysis_model, s.redact_pii)
        db.audit(user, "rubric_reload", None)
        return {"version": r.version}

    add_live_routes(app, pipe, auth, _owned)  # چت زنده (رونویسی تدریجی)
    return app


def _lazy_app():
    return create_app()


app = create_app()