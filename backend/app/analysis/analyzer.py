"""موتور تحلیل: Claude با tool use + اعتبارسنجی + امتیازدهی در کد."""
from __future__ import annotations

import copy
import dataclasses
import hashlib
import json
import logging
from dataclasses import dataclass
from typing import Any, Protocol

from pydantic import ValidationError

from app.analysis import prompts
from app.analysis.errors import LLMError
from app.analysis.metrics import compute_metrics, format_transcript
from app.analysis.talkshare import compute_talk_share, derive_disc, score_adaptation
from app.analysis.redact import redact
from app.analysis.rubric_loader import Rubric
from app.analysis.schema import SCHEMA_VERSION, addon_tool_schema, build_result_model, tool_schema
from app.analysis.scoring import compute_overall, percentile_rank  # noqa: F401
from app.analysis.verify import drop_unverified_compliance, verify_evidence
from app.stt.base import Transcript
from app.stt.nonspeech import SPECIAL

log = logging.getLogger(__name__)


class LLMClient(Protocol):
    async def call_tool(self, *, system: list[dict], user: str, tool: dict, model: str,
                        temperature: float) -> tuple[dict, dict]:
        """(ورودی ابزار، usage)"""


class AnthropicLLM:
    def __init__(self, api_key: str):
        if not api_key:
            raise RuntimeError("ANTHROPIC_API_KEY تنظیم نشده است")
        import anthropic  # type: ignore
        self.client = anthropic.AsyncAnthropic(api_key=api_key)

    async def call_tool(self, *, system, user, tool, model, temperature):
        r = await self.client.messages.create(
            model=model, max_tokens=8000, temperature=temperature, system=system,
            tools=[tool], tool_choice={"type": "tool", "name": tool["name"]},
            messages=[{"role": "user", "content": user}])
        block = next((b for b in r.content if getattr(b, "type", "") == "tool_use"), None)
        if block is None:
            raise ValueError("پاسخ مدل شامل ابزار نبود")
        u = r.usage
        usage = {"tokens_in": u.input_tokens, "tokens_out": u.output_tokens,
                 "cache_read": getattr(u, "cache_read_input_tokens", 0) or 0,
                 "cache_write": getattr(u, "cache_creation_input_tokens", 0) or 0}
        return dict(block.input), usage


@dataclass
class AnalysisOutput:
    result: dict
    usage: dict
    prompt_version: str


# کلیدهایی که null در آن‌ها معنا دارد؛ بقیه‌ی nullها حذف می‌شوند تا مقدار پیش‌فرض بگیرند
_NULL_OK = {"call_type", "reason", "score", "customer_status", "verified"}


def _drop_nulls(o: Any) -> Any:
    if isinstance(o, dict):
        return {k: _drop_nulls(v) for k, v in o.items() if v is not None or k in _NULL_OK}
    if isinstance(o, list):
        return [_drop_nulls(v) for v in o if v is not None]
    return o


def _clamp(v: Any, lo: float, hi: float) -> Any:
    try:
        return min(hi, max(lo, float(v)))
    except (TypeError, ValueError):
        return None


def sanitize_output(raw: Any, rubric: Rubric) -> dict:
    """خطاهای رایج قالبی مدل‌ها (null، enum ناشناخته، عدد خارج از بازه، شواهد به‌شکل رشته) را پیش از اعتبارسنجی اصلاح می‌کند."""
    if not isinstance(raw, dict):
        return raw
    r = _drop_nulls(raw)
    for k in ("participants", "sales_process", "overall", "lead_info", "seller_performance", "next_best_action", "coaching"):
        if k in r and not isinstance(r[k], dict):
            r.pop(k)
    cv = r.get("call_validity")
    if not isinstance(cv, dict):
        cv = r["call_validity"] = {"is_analyzable": False, "reason": "خروجی مدل وضعیت تماس را مشخص نکرد."}
    if not isinstance(cv.get("is_analyzable"), bool):
        cv["is_analyzable"] = str(cv.get("is_analyzable", "")).strip().lower() in {"true", "1", "yes"}
    if cv.get("call_type") is not None and cv["call_type"] not in rubric.ids("call_type_ids"):
        cv["call_type"] = "other" if cv["is_analyzable"] else None
    if "role_assignment_confidence" in cv:
        cv["role_assignment_confidence"] = _clamp(cv["role_assignment_confidence"], 0, 1)
        if cv["role_assignment_confidence"] is None:
            cv.pop("role_assignment_confidence")
    for k in ("conversation_type", "transcript_quality", "reason"):
        if k in cv and cv[k] is not None and not isinstance(cv[k], str):
            cv[k] = str(cv[k])
    cs = r.get("customer_status")
    if cs is not None:
        if not isinstance(cs, dict):
            r["customer_status"] = None
        else:
            if cs.get("stage") not in rubric.ids("customer_stage_ids"):
                if cv["is_analyzable"]:
                    r["customer_status"] = None
                else:
                    cs["stage"] = "no_conversation"
            if r["customer_status"] is not None and "interest_level" in cs:
                cs["interest_level"] = _clamp(cs["interest_level"], 0, 10) or 0
            for k in ("buying_signals", "objections"):
                if r["customer_status"] is not None and k in cs:
                    cs[k] = [x if isinstance(x, dict) else {"text": str(x)} for x in cs[k]] if isinstance(cs[k], list) else []
    if "overall" in r and "confidence" in r["overall"]:
        r["overall"]["confidence"] = _clamp(r["overall"]["confidence"], 0, 1) or 0.5
    ids, seen, crit = {c["id"] for c in rubric.criteria}, set(), []
    for c in r.get("criteria") or []:
        if not isinstance(c, dict) or c.get("id") not in ids or c["id"] in seen:
            continue  # معیار ناشناخته/تکراری کل تحلیل را باطل نمی‌کند
        seen.add(c["id"])
        if c.get("score") is not None:
            c["score"] = _clamp(c["score"], 0, 10)
        if "confidence" in c:
            c["confidence"] = _clamp(c["confidence"], 0, 1) or 0.5
        if "applicable" in c and not isinstance(c["applicable"], bool):
            c["applicable"] = str(c["applicable"]).strip().lower() in {"true", "1", "yes"}
        ev = c.get("evidence")
        if ev is not None:
            ev = ev if isinstance(ev, list) else [ev]
            c["evidence"] = [e if isinstance(e, dict) else {"quote": str(e)} for e in ev]
            for e in c["evidence"]:
                for k in ("timestamp", "speaker", "quote"):
                    if k in e and not isinstance(e[k], str):
                        e[k] = str(e[k])
        for k in ("name", "reasoning", "improvement", "better_phrase_example"):
            if k in c and not isinstance(c[k], str):
                c[k] = str(c[k])
        crit.append(c)
    r["criteria"] = crit
    if "warnings" in r:
        r["warnings"] = [str(w) for w in r["warnings"]] if isinstance(r["warnings"], list) else [str(r["warnings"])]
    if "summary" in r and not isinstance(r["summary"], str):
        r["summary"] = str(r["summary"])
    return r


def _field_list(e: ValidationError) -> str:
    return "، ".join(sorted({".".join(str(x) for x in d["loc"][:2]) for d in e.errors()}))[:200]


def resolve_roles(result: dict) -> tuple[str | None, str | None]:
    p = result.get("participants") or {}
    return p.get("seller_speaker"), p.get("customer_speaker")


def _h(*parts: Any) -> str:
    return hashlib.sha256("\x1f".join(p if isinstance(p, str) else json.dumps(p, ensure_ascii=False, sort_keys=True) for p in parts).encode()).hexdigest()[:20]


LEGACY_CORE_SAME = {"1.1.0", "1.2.0"}  # نسخه‌های پرامپتی که هسته‌ی تحلیلشان با نسخه‌ی فعلی یکی است (فقط افزونه عوض شده)


class Analyzer:
    def __init__(self, rubric: Rubric, llm: LLMClient, model: str, redact_pii: bool = True):
        self.rubric, self.llm, self.model, self.redact_pii = rubric, llm, model, redact_pii
        self.Result = build_result_model(rubric)
        self.tool = tool_schema(rubric)
        self.system = prompts.build_system_blocks(rubric)
        self.last_usage: dict = {}
        self.addon_tool = addon_tool_schema()
        self.addon_system = prompts.build_addon_system(rubric)

    # --- اثر انگشت ورودی‌ها: اگر عوض نشده باشند توکنی مصرف نمی‌شود ---
    def core_fingerprint(self, text: str, seller: str | None, meta: dict, hint: str | None) -> str:
        r = self.rubric
        cfg = {k: v for k, v in r.config.items() if k not in {"disc", "lexicons"}}
        lex = {k: v for k, v in (r.config.get("lexicons") or {}).items() if k not in {"negative_lexicon", "customer_cues"}}
        return _h(prompts._BASE, r.rubric_md, r.business_md, r.training_md, r.schema, cfg, lex, self.model,
                  text, seller or "", meta.get("seller_name") or "", meta.get("direction") or "", hint or "")

    def addon_fingerprint(self, text: str, seller: str | None) -> str:
        return _h(prompts.addon_text(self.rubric), self.model, text, seller or "")

    @staticmethod
    def customer_name(result: dict) -> str | None:
        nm = ((result.get("lead_info") or {}).get("contact_name") or (result.get("customer_status") or {}).get("customer_name") or "")
        nm = str(nm).strip()
        return nm if nm and nm.lower() not in {"unknown", "null", "none", "نامشخص"} else None

    def _recompute_code(self, result: dict, metrics: dict) -> dict:
        """بخش‌های محاسبه‌شده در کد (بدون LLM): تیپ DISC از محورها، سهم صحبت، متریک‌ها."""
        cs = result.get("customer_status")
        if isinstance(cs, dict) and isinstance(cs.get("disc"), dict):
            cs["disc"] = derive_disc(cs["disc"])
            cs["disc"]["adaptation_scored"] = score_adaptation(cs["disc"], self.rubric.config)
        result["computed_metrics"] = metrics or {}
        result["talk_share"] = compute_talk_share(result, metrics, self.rubric.config)
        return result

    async def _addon_call(self, text: str, meta: dict, metrics: dict, usage: dict) -> dict:
        hint = {"customer_cues": (metrics or {}).get("customer_cues"),
                "customer_talk_share_pct_for_talk_coaching_only": (compute_talk_share({}, metrics, self.rubric.config) or {}).get("customer_pct")}
        user = "\n".join(["<customer_cues note=\"شمارش نشانه‌های گفتار مشتری؛ راهنما، نه حکم. سهم صحبت را برای تعیین تیپ به‌کار نبر\">", json.dumps(hint, ensure_ascii=False), "</customer_cues>",
                          "<transcript>", text.replace("</transcript>", ""), "</transcript>",
                          "افزونه را فقط با ابزار submit_addon ارسال کن."])
        raw, u = await self.llm.call_tool(system=self.addon_system, user=user, tool=self.addon_tool,
                                          model=self.model, temperature=0.1)
        for k in usage:
            usage[k] += u.get(k, 0)
        if not isinstance(raw, dict) or not isinstance(raw.get("disc"), dict):
            raise LLMError("llm_bad_output", "خروجی افزونه معتبر نبود.")
        tech = raw.get("techniques_used")
        tech = [str(x).strip() for x in tech if str(x).strip()][:10] if isinstance(tech, list) else []
        nm = str(raw.get("customer_name") or "").strip()
        return {"disc": raw["disc"], "techniques_used": tech, "customer_name": nm or None}

    async def analyze(self, transcript: Transcript, meta: dict, *, seller_speaker: str | None = None,
                      call_type_hint: str | None = None, prev: dict | None = None, prev_prompt_version: str | None = None,
                      force: bool = False) -> AnalysisOutput:
        lex = self.rubric.config.get("lexicons", {})
        segs = transcript.segments
        if not transcript.diarized:  # برچسب‌های حدسی گمراه‌کننده‌اند؛ مدل نقش‌ها را خودش از محتوا تشخیص می‌دهد
            segs = [dataclasses.replace(s, speaker=s.speaker if s.speaker in SPECIAL else None) for s in segs]
            seller_speaker = None
        metrics = compute_metrics(segs, seller_speaker, lex)
        text = format_transcript(segs)
        plain_for_verify = text
        if self.redact_pii:
            text = redact(text)
        user = prompts.build_user_message(text, meta, metrics, call_type_hint, transcript.diarized)
        usage_total = {"tokens_in": 0, "tokens_out": 0, "cache_read": 0, "cache_write": 0}
        fp_core = self.core_fingerprint(plain_for_verify, seller_speaker, meta, call_type_hint)
        fp_addon = self.addon_fingerprint(plain_for_verify, seller_speaker)
        reuse = self._try_reuse(prev, prev_prompt_version, fp_core, fp_addon, force)
        if reuse is not None:
            mode, base = reuse
            self.last_usage = usage_total
            result = copy.deepcopy(base)
            if mode == "addon":
                try:
                    add = await self._addon_call(plain_for_verify if not self.redact_pii else text, meta, metrics, usage_total)
                    result.setdefault("customer_status", {}).update({"disc": add["disc"]})
                    result.setdefault("seller_performance", {})["techniques_used"] = add["techniques_used"]
                    if add.get("customer_name"):
                        result["customer_status"]["customer_name"] = add["customer_name"]
                except Exception as e:  # noqa: BLE001  خرابی افزونه نباید نتیجه‌ی سالم قبلی را خراب کند
                    log.warning("addon update failed, falling back to full analysis: %s", e)
                    result = None
            if result is not None:
                if seller_speaker and self.customer_name(result):  # نام مشتری از نتیجه‌ی قبلی/افزونه برای شمارش
                    metrics = compute_metrics(segs, seller_speaker, lex, self.customer_name(result))
                self._recompute_code(result, metrics)
                result["fingerprints"] = {"core": fp_core, "addon": fp_addon}
                result["analysis_mode"] = mode
                return AnalysisOutput(result, usage_total, prompts.PROMPT_VERSION)
        raw: dict = {}
        err: str | None = None
        bad_fields = ""
        model_obj = None
        self.last_usage = usage_total  # حتی در صورت شکست، هزینه‌ی مصرف‌شده ثبت می‌شود
        for attempt in range(2):  # یک بار retry با پیام خطا
            msg = user if err is None else f"{user}\n\n<validation_error>خروجی قبلی نامعتبر بود: {err}\nاصلاح کن.</validation_error>"
            raw, usage = await self.llm.call_tool(system=self.system, user=msg, tool=self.tool,
                                                  model=self.model, temperature=0.1)
            for k in usage_total:
                usage_total[k] += usage.get(k, 0)
            try:
                model_obj = self.Result.model_validate(sanitize_output(raw, self.rubric))
                break
            except ValidationError as e:
                err, bad_fields = str(e)[:600], _field_list(e)
                log.warning("schema validation failed (attempt %d): %s", attempt + 1, bad_fields)
        if model_obj is None:
            raise LLMError("llm_bad_output", f"خروجی مدل زبانی با قالب تحلیل جور نبود (فیلدها: {bad_fields}).")
        result = model_obj.model_dump(mode="json")
        try:  # شمارش نام مشتری نیاز به نام استخراج‌شده توسط مدل دارد
            if seller_speaker and self.customer_name(result):
                metrics = compute_metrics(segs, seller_speaker, lex, self.customer_name(result))
        except Exception:  # noqa: BLE001
            log.exception("name metric failed")
        final = self.finalize(result, plain_for_verify, metrics)
        final["fingerprints"], final["analysis_mode"] = {"core": fp_core, "addon": fp_addon}, "full"
        return AnalysisOutput(final, usage_total, prompts.PROMPT_VERSION)

    @staticmethod
    def _try_reuse(prev, prev_pv, fp_core, fp_addon, force):
        """('cached'|'addon', نتیجه‌ی قبلی) یا None برای تحلیل کامل. هر شکی ← تحلیل کامل (ایمن)."""
        if force or not isinstance(prev, dict) or not (prev.get("call_validity") or {}).get("is_analyzable"):
            return None
        if not prev.get("criteria") or (prev.get("overall") or {}).get("score") is None:
            return None
        fps = prev.get("fingerprints") or {}
        core_same = fps.get("core") == fp_core if fps else (prev_pv in LEGACY_CORE_SAME)
        if not core_same:
            return None
        if fps.get("addon") == fp_addon:
            return "cached", prev
        return "addon", prev

    def finalize(self, result: dict, transcript_text: str, metrics: dict | None = None) -> dict:
        r = self.rubric
        result["schema_version"], result["rubric_version"] = SCHEMA_VERSION, r.version
        result["computed_metrics"] = metrics or {}
        cv = result["call_validity"]
        if not cv["is_analyzable"]:
            result["overall"] = {**result.get("overall", {}), "score": None, "grade": None,
                                 "rank_label": "قابل‌تحلیل نیست", "penalties_applied": []}
            return result
        verify_evidence(result, transcript_text)
        drop_unverified_compliance(result)
        # criteria: نام فارسی را از روبریک پر کن
        names = {c["id"]: c["name"] for c in r.criteria}
        for c in result["criteria"]:
            c["name"] = c.get("name") or names.get(c["id"], c["id"])
            c["max_score"] = 10
            if c["applicable"] and c["score"] is None:
                c["applicable"] = False
        flags = (result.get("seller_performance") or {}).get("compliance_flags") or []
        s = compute_overall(result["criteria"], r.weights, r.applies_to, cv.get("call_type"), flags, r.config)
        conf = float(result.get("overall", {}).get("confidence", 0.5))
        result["overall"].update({"score": s.score, "raw_score": s.raw_score, "grade": s.grade,
                                  "rank_label": s.rank_label,
                                  "penalties_applied": s.penalties_applied, "reliable": s.reliable,
                                  "applicable_weight": s.applicable_weight, "confidence": conf})
        cs = result.get("customer_status")
        if isinstance(cs, dict) and isinstance(cs.get("disc"), dict):
            cs["disc"] = derive_disc(cs["disc"])
            cs["disc"]["adaptation_scored"] = score_adaptation(cs["disc"], r.config)
        result["talk_share"] = compute_talk_share(result, metrics, r.config)
        warns = result.setdefault("warnings", [])
        if not s.reliable:
            warns.append("امتیاز کل کم‌اعتبار است (وزن معیارهای قابل‌اعمال کم است).")
        th = r.config["scoring"]["role_confidence_threshold"]
        if cv.get("role_assignment_confidence", 1) < th:
            warns.append("تفکیک گوینده‌ها نامطمئن است؛ معیارهای وابسته به نقش را با احتیاط تفسیر کنید.")
            for c in result["criteria"]:
                if c["id"] in {"active_listening", "questioning_technique", "rapport_trust"}:
                    c["confidence"] = min(c["confidence"], 0.4)
        return result
