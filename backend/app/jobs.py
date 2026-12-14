"""پایپ‌لاین پردازش: queued → preprocessing → transcribing → analyzing → done|failed."""
from __future__ import annotations

import asyncio
import logging
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from app.analysis.analyzer import Analyzer
from app.analysis.errors import LLMError
from app.analysis.scoring import percentile_rank
from app.audio import preprocess as pp
from app.config import Settings
from app.db import DB
from app.live import CUSTOMER, SELLER, DiarizedRefiner, LiveStore, SpeakerLabeler, assign_roles, label_model
from app.stt.base import ProviderUnavailable, Segment, Transcript
from app.stt.nonspeech import SPECIAL, assess_conversation
from app.util import normalize_fa_text

log = logging.getLogger(__name__)

STAGE_TIMEOUT = {"preprocessing": 180, "transcribing": 1200, "analyzing": 900}


from app.credit import CREDIT  # noqa: E402
from app.progress import progress_cb  # noqa: E402


class PipelineError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code, self.message = code, message


# هزینه‌ی تقریبی (دلار)؛ قابل‌ویرایش
COST = {"stt_per_min": 0.006, "llm_in_per_m": 3.0, "llm_out_per_m": 15.0}


def estimate_llm_cost(tin: int, tout: int, provider: str = "anthropic") -> float:
    """قیمت دلاری هر میلیون توکن از LLM_PRICE_IN/LLM_PRICE_OUT؛ پیش‌فرض: Anthropic، DeepSeek Flash (برای deepseek/گپ‌جی‌پی‌تی)، بقیه رایگان."""
    dflt = {"anthropic": (COST["llm_in_per_m"], COST["llm_out_per_m"]), "deepseek": (0.15, 0.60)}.get(provider, (0.0, 0.0))
    try:
        pin = float(os.environ.get("LLM_PRICE_IN") or dflt[0])
        pout = float(os.environ.get("LLM_PRICE_OUT") or dflt[1])
    except ValueError:
        pin, pout = dflt
    return tin / 1e6 * pin + tout / 1e6 * pout


def guess_roles(segments: list[Segment]) -> str | None:
    """گوینده‌ی اول را فروشنده فرض می‌کنیم (تماس خروجی)؛ نهایی‌سازی با Claude/اصلاح دستی."""
    if any(s.speaker == SELLER for s in segments):  # برچسب‌های چت زنده
        return SELLER
    for s in segments:
        if s.speaker and s.speaker not in SPECIAL:
            return s.speaker
    return None


@dataclass
class Pipeline:
    settings: Settings
    db: DB
    stt_factory: Callable[[], object]
    analyzer: Analyzer
    sellers: dict = field(default_factory=dict)
    events: dict[int, list[Callable[[str], None]]] = field(default_factory=dict)
    inflight: dict[str, asyncio.Task] = field(default_factory=dict)
    progress: dict[int, float] = field(default_factory=dict)
    runs_started: int = 0
    active_runs: int = 0
    live: LiveStore = field(init=False)

    def __post_init__(self) -> None:
        self.live = LiveStore(self.db)

    def emit(self, aid: int, status: str) -> None:
        for cb in self.events.get(aid, []):
            cb(status)

    def set_status(self, aid: int, status: str, **kw) -> None:
        self.db.update_analysis(aid, status=status, **kw)
        self.emit(aid, status)

    async def _credit_preflight(self) -> None:
        """اگر قبلاً خطای اعتبار دیده‌ایم، با یک درخواست یک‌توکنی بررسی می‌کنیم شارژ شده یا نه؛ قبل از رونویسی (که خرج دارد)."""
        if not CREDIT.blocked:
            return
        llm = getattr(self.analyzer, "llm", None) if self.analyzer else None
        post = getattr(llm, "_post", None)
        if post is not None:
            try:
                await post({"model": self.analyzer.model, "max_tokens": 1, "temperature": 0, "messages": [{"role": "user", "content": "hi"}]})
            except Exception:  # noqa: BLE001
                pass
        if CREDIT.blocked:
            raise PipelineError("credit_low", "اعتبار سرویس API تمام شده است؛ حساب را شارژ کنید و سپس «تحلیل مجدد» را بزنید.")

    async def _wallet(self) -> float | None:
        if self.settings.llm_provider != "deepseek":
            return None
        from app.credit import fetch_balance
        v = await fetch_balance(self.settings.llm_base_url, self.settings.deepseek_api_key, ttl=0)
        return v["balance_usd"] if v else None

    async def run(self, aid: int, raw_path: str) -> None:
        """اجرای کامل + اندازه‌گیری هزینه‌ی واقعی: افت موجودی بین شروع و پایان، فقط اگر در این فاصله کار دیگری نبوده باشد."""
        self.runs_started += 1
        mark = self.runs_started
        solo = self.active_runs == 0
        self.active_runs += 1
        before = await self._wallet() if solo else None
        try:
            await self._run_inner(aid, raw_path)
        finally:
            self.active_runs -= 1
            self.progress.pop(aid, None)
            try:
                if solo and before is not None and self.runs_started == mark and self.active_runs == 0 and self.db.get(aid)["status"] == "done":
                    after = await self._wallet()
                    if after is not None and 0 < before - after < 0.5:
                        self.db.x("INSERT OR REPLACE INTO call_cost(analysis_id,cost_real,created_at) VALUES(?,?,strftime('%s','now'))", (aid, round(before - after, 6)))
            except Exception:  # noqa: BLE001
                log.warning("real-cost measurement failed", exc_info=True)

    async def _run_inner(self, aid: int, raw_path: str) -> None:
        try:
            if self.db.spend_today() >= self.settings.daily_budget_usd:
                raise PipelineError("budget_exceeded", "سقف بودجه‌ی روزانه پر شده است")
            await self._credit_preflight()
            a = self.db.get(aid)
            self.set_status(aid, "preprocessing", error_code=None, error_message=None)  # خطای اجرای قبلی پاک شود
            proc = str(Path(raw_path).with_suffix(".proc.wav"))
            await asyncio.wait_for(asyncio.to_thread(pp.preprocess, raw_path, proc), STAGE_TIMEOUT["preprocessing"])
            info = await asyncio.to_thread(pp.analyze_wav, proc)
            self.db.update_analysis(aid, real_duration=info.duration)
            if info.speech_ratio < self.settings.min_speech_ratio or info.duration < 3:
                self.db.save_transcript(aid, "none", [], {"speech_ratio": info.speech_ratio})
                self._close_no_conversation(aid, "نسبت گفتار بسیار کم است (احتمالاً بوق/سکوت/پیغام‌گیر).")
                return
            self.set_status(aid, "transcribing")
            tr = await asyncio.wait_for(self._transcribe_live(aid, proc), STAGE_TIMEOUT["transcribing"])
            for s in tr.segments:
                s.text = normalize_fa_text(s.text)
            tr.segments = [s for s in tr.segments if s.text]
            gate = assess_conversation(tr.segments, info.duration) if os.environ.get("IVR_GATE", "1") != "0" else None
            if gate and not gate["has_conversation"]:  # تلفن گویا/موسیقی: برچسب درست در چت و بدون ارسال به مدل زبانی
                for s, k in zip(tr.segments, gate["kinds"]):
                    if k in SPECIAL:
                        s.speaker = k
            self.db.save_transcript(aid, tr.provider, tr.to_json(), {"speech_ratio": info.speech_ratio, "rms": info.rms,
                                                                     **({"gate": {k: v for k, v in gate.items() if k != "kinds"}} if gate else {})})
            su = (tr.raw or {}).get("usage") if isinstance(tr.raw, dict) else None
            if su and (su.get("in") or su.get("out")):  # توکن‌های واقعی پاسخ مدل صوتی؛ فقط قیمت هر میلیون توکن تخمینی/قابل‌تنظیم است
                scost = su["in"] / 1e6 * float(os.environ.get("STT_PRICE_IN") or 0.30) + su["out"] / 1e6 * float(os.environ.get("STT_PRICE_OUT") or 2.50)
                self.db.log_usage(aid, "stt", tr.provider, su["in"], su["out"], secs=info.duration, cost=scost)
            else:
                self.db.log_usage(aid, "stt", tr.provider, secs=info.duration, cost=0.0 if self.settings.stt_provider == "groq" else info.duration / 3600 * 0.10 if self.settings.stt_provider == "grok" else info.duration / 60 * float(os.environ.get("STT_PRICE_PER_MIN", COST["stt_per_min"])))
            if gate and not gate["has_conversation"]:
                log.info("analysis %s skipped by IVR gate: words=%s ivr_ratio=%s", aid, gate["human_words"], gate["ivr_ratio"])
                self._close_no_conversation(aid, gate["reason"])
                return
            text = " ".join(s.text for s in tr.segments)
            if pp.looks_like_voicemail(info.duration, len({s.speaker for s in tr.segments if s.speaker and s.speaker not in SPECIAL}), text):
                self._close_no_conversation(aid, "پیغام‌گیر/صندوق صوتی تشخیص داده شد.")
                return
            await self.analyze_transcript(aid, tr)
        except PipelineError as e:
            self.set_status(aid, "failed", error_code=e.code, error_message=e.message)
        except asyncio.TimeoutError:
            self.set_status(aid, "failed", error_code="timeout", error_message="پردازش بیش از حد طول کشید؛ دوباره تلاش کنید.")
        except pp.AudioError as e:
            self.set_status(aid, "failed", error_code=e.code, error_message=e.message)
        except LLMError as e:
            self.set_status(aid, "failed", error_code=e.code, error_message=e.message)
        except ProviderUnavailable as e:
            self.set_status(aid, "failed", error_code="stt_unavailable", error_message=str(e))
        except Exception as e:  # noqa: BLE001
            log.exception("pipeline failed for analysis %s", aid)  # بدون محتوای مکالمه
            self.set_status(aid, "failed", error_code="internal",
                            error_message=f"خطای داخلی در پردازش ({type(e).__name__})؛ جزئیات در لاگ سرور.")
        finally:
            self._cleanup_audio(aid, raw_path)

    async def _transcribe_live(self, aid: int, proc: str) -> Transcript:
        """رونویسی با انتشار تدریجی حباب‌های چت (کارشناس/مشتری). خطای برچسب‌زنی هرگز کار را نمی‌شکند."""
        self.live.reset(aid)
        stt = self.stt_factory()
        llm = getattr(self.analyzer, "llm", None) if self.analyzer else None
        if os.environ.get("LIVE_LLM", "1") == "0":  # صرفه‌جویی در سهمیه: در حین رونویسی از مدل زبانی استفاده نشود (نقش‌ها heuristic)
            llm = None
        if getattr(stt, "raw_diarization", False) or (llm is not None and os.environ.get("REFINE_TRANSCRIPT", "1") != "0"):  # ویرایش املا + نقش
            vf = Path("domain_vocab.txt")
            labeler = DiarizedRefiner(llm, label_model(self.settings), vocab=vf.read_text(encoding="utf-8").replace("\n", "، ")[:600] if vf.exists() else "")
        else:
            labeler = SpeakerLabeler(llm, label_model(self.settings))

        async def on_segments(part: list[Segment]) -> None:
            for s in part:
                s.text = normalize_fa_text(s.text)
            part[:] = [s for s in part if s.text]
            if part:
                await labeler.label(part)
                self.live.append(aid, part)

        if getattr(stt, "supports_live", False):
            tr = await stt.transcribe(proc, language="fa", on_segments=on_segments)
            tr.diarized = labeler.llm_batches > 0 or getattr(stt, "labels_speakers", False)
            if not tr.diarized and getattr(labeler, "llm", None) is None and await self._apply_global_roles(aid, tr):
                # حباب‌های زنده با نقش heuristic منتشر شده بودند؛ حالا با نقش و متن اصلاح‌شده جایگزین می‌شوند
                self.live.reset(aid)
                self.live.append(aid, tr.segments)
            return tr
        tr = await stt.transcribe(proc, language="fa")
        for s in tr.segments:
            s.text = normalize_fa_text(s.text)
        tr.segments = [s for s in tr.segments if s.text]
        if tr.diarized and any(s.speaker for s in tr.segments):  # ارائه‌دهنده خودش گوینده را تشخیص داده
            first = next(s.speaker for s in tr.segments if s.speaker)
            for s in tr.segments:
                s.speaker = SELLER if s.speaker == first else CUSTOMER
            self.live.append(aid, tr.segments)
        else:
            # STT بدون تفکیک گوینده: نقش‌ها را یک‌بار از روی کل گفتگو تعیین می‌کنیم (دقیق‌تر از حدس دسته‌ای/نفر-اول=کارشناس)
            if not await self._apply_global_roles(aid, tr):
                labeler = SpeakerLabeler(None, label_model(self.settings)) if labeler is None else labeler
                for i in range(0, len(tr.segments), 12):
                    await labeler.label(tr.segments[i:i + 12])
                tr.diarized = labeler.llm_batches > 0
            self.live.append(aid, tr.segments)
        return tr

    async def _apply_global_roles(self, aid: int, tr: Transcript) -> bool:
        """نقش‌ها + ویرایش املایی با دیدن کل تماس (دسته‌ای و موازی). True اگر اعمال شد؛ تلفن گویا/خطا → False و فراخوان heuristic می‌گیرد."""
        gl = getattr(self.analyzer, "llm", None) if self.analyzer else None
        if gl is None or not tr.segments or os.environ.get("GLOBAL_ROLES", "1") == "0":
            return False
        if os.environ.get("IVR_GATE", "1") != "0" and not assess_conversation(tr.segments)["has_conversation"]:
            return False  # تلفن گویا/موسیقی: هیچ توکنی برای نقش‌دهی هم خرج نمی‌شود
        labels = None
        try:
            direction = (self.db.get(aid) or {}).get("direction") or "out"
            vf = Path("domain_vocab.txt")
            vocab = vf.read_text(encoding="utf-8").replace("\n", "، ")[:600] if vf.exists() else ""
            labels = await assign_roles(gl, label_model(self.settings), tr.segments, direction, vocab=vocab,
                                        refine=os.environ.get("REFINE_TRANSCRIPT", "1") != "0")
        except Exception as e:  # noqa: BLE001 — خطا نباید پایپ‌لاین را بشکند
            log.warning("global role assignment failed (%s); using heuristic", type(e).__name__)
        if not labels:
            log.warning("analysis %s: role assignment gave no valid result; using heuristic roles", aid)
            return False
        for s, (lb, tx) in zip(tr.segments, labels, strict=True):
            s.speaker = lb
            if tx != s.text:  # ویرایش املایی؛ متن اصلی STT برای بازبینی می‌ماند
                s.raw_text, s.text = s.text, tx
        tr.diarized = True
        log.info("analysis %s: roles assigned for %d segments", aid, len(tr.segments))
        return True

    def _close_no_conversation(self, aid: int, reason: str) -> None:
        res = {"schema_version": "1.0", "rubric_version": self.analyzer.rubric.version,
               "call_validity": {"is_analyzable": False, "reason": reason, "conversation_type": "no_conversation"},
               "overall": {"score": None, "grade": None, "rank_label": "قابل‌تحلیل نیست"},
               "customer_status": {"stage": "no_conversation", "interest_level": 0}, "warnings": [reason]}
        self.db.save_result(aid, res, "none", None)
        self.set_status(aid, "done")

    async def analyze_transcript(self, aid: int, tr: Transcript, seller_speaker: str | None = None,
                                 reuse_prev: bool = False, force: bool = False) -> None:
        a = self.db.get(aid)
        self.set_status(aid, "analyzing", error_code=None, error_message=None)
        seller = seller_speaker or guess_roles(tr.segments)
        meta = {"call_datetime": a["call_datetime"], "duration_seconds": a["real_duration"], "direction": a["direction"],
                "seller_name": a["seller_name"]}
        prev = a.get("result") if reuse_prev else None
        prev_pv = (self.db.q("SELECT prompt_version FROM results WHERE analysis_id=?", (aid,)) or [{}])[0].get("prompt_version") if prev else None
        self.analyzer.last_usage = {}
        exp = float(os.environ.get("LLM_EXPECTED_CHARS") or 7000)
        progress_cb.set(lambda n, _a=aid, _e=exp: self.progress.__setitem__(_a, min(0.97, n / _e)))
        try:
            out = await asyncio.wait_for(self.analyzer.analyze(tr, meta, seller_speaker=seller, prev=prev, prev_prompt_version=prev_pv, force=force), STAGE_TIMEOUT["analyzing"])
        except BaseException:
            u = getattr(self.analyzer, "last_usage", None) or {}
            if u.get("tokens_in") or u.get("tokens_out"):  # توکن‌های مصرف‌شده‌ی تحلیل ناموفق هم در بودجه حساب شوند
                self.db.log_usage(aid, "analysis", self.analyzer.model, u["tokens_in"], u["tokens_out"],
                                  cost=estimate_llm_cost(u["tokens_in"], u["tokens_out"], self.settings.llm_provider))
            raise
        sps = {x.speaker for x in tr.segments if x.speaker and x.speaker not in SPECIAL}
        if tr.diarized and seller in sps:  # فقط برچسب‌های مطمئن (STT/مدل) تحمیل می‌شود؛ حدس heuristic نباید نتیجه‌ی مدل را عوض کند
            p = out.result.setdefault("participants", {})
            p["seller_speaker"], p["customer_speaker"] = seller, next((x for x in sorted(sps) if x != seller), None)
        u = out.usage
        self.db.log_usage(aid, "analysis", self.analyzer.model, u["tokens_in"], u["tokens_out"],
                          cost=estimate_llm_cost(u["tokens_in"], u["tokens_out"], self.settings.llm_provider))
        score = out.result["overall"].get("score")
        pct = percentile_rank(score, self.db.scores_population(a["seller_ext"]) + [score]) if score is not None else None
        self.db.save_result(aid, out.result, out.prompt_version, pct)
        self.db.update_analysis(aid, rubric_version=self.analyzer.rubric.version, model=self.analyzer.model)
        self.set_status(aid, "done", error_code=None, error_message=None)

    async def reanalyze(self, aid: int, seller_speaker: str | None = None, force: bool = False) -> None:
        t = self.db.get_transcript(aid)
        if not t:
            raise PipelineError("no_transcript", "ترنسکریپت موجود نیست؛ تحلیل از ابتدا لازم است.")
        try:
            await self.analyze_transcript(aid, Transcript.from_json(t["segments"], t["provider"]), seller_speaker,
                                          reuse_prev=True, force=force)
        except LLMError as e:
            self.set_status(aid, "failed", error_code=e.code, error_message=e.message)
        except Exception:  # noqa: BLE001
            log.exception("reanalyze failed %s", aid)
            self.set_status(aid, "failed", error_code="internal", error_message="تحلیل مجدد ناموفق بود.")

    def _cleanup_audio(self, aid: int, raw_path: str) -> None:
        keep = self.settings.retention_audio_days > 0
        for p in (raw_path, str(Path(raw_path).with_suffix(".proc.wav"))):
            if keep and p == raw_path:
                self.db.update_analysis(aid, audio_path=p)
                continue
            try:
                os.remove(p)
            except FileNotFoundError:
                pass
