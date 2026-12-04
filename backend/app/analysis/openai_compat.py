"""مدل تحلیل با هر API سازگار با OpenAI (پیش‌فرض DeepSeek). خروجی JSON (response_format=json_object) و schema ابزار به‌صورت متن در پیام،
مثل GeminiLLM؛ Analyzer در صورت نامعتبر بودن خروجی یک بار دوباره می‌پرسد."""
from __future__ import annotations

import asyncio
import json
import logging
import re
import os
import time

import httpx

from app.analysis.errors import LLMError
from app.analysis.gemini import _extract_json

log = logging.getLogger(__name__)
_RETRY = {429, 500, 502, 503, 504}


from app.credit import CREDIT  # noqa: E402
from app.progress import progress_cb  # noqa: E402


class OpenAICompatLLM:
    def __init__(self, api_key: str, *, base_url: str = "https://api.deepseek.com", key_name: str = "DEEPSEEK_API_KEY",
                 max_tokens: int | None = None, transport: httpx.AsyncBaseTransport | None = None, max_retries: int = 6,
                 sleep=asyncio.sleep, timeout: float | None = None):
        if not api_key:
            raise RuntimeError(f"{key_name} تنظیم نشده است")
        self.api_key, self.base_url, self.transport, self.key_name = api_key, base_url.rstrip("/"), transport, key_name
        self.json_mode = os.environ.get("LLM_JSON_MODE", "1") != "0"
        self.max_tokens = max_tokens or int(os.environ.get("LLM_MAX_TOKENS", "8192"))
        self.max_retries, self._sleep = max_retries, sleep
        self.timeout = timeout or float(os.environ.get("LLM_TIMEOUT", "300"))
        # پارامترهای اضافه‌ی مخصوص سرویس‌دهنده، مثلاً خاموش‌کردن استدلال:
        # LLM_EXTRA_BODY={"chat_template_kwargs":{"thinking":false}}
        raw_extra = os.environ.get("LLM_EXTRA_BODY", "").strip()
        try:
            self.extra_body = json.loads(raw_extra) if raw_extra else {}
            if not isinstance(self.extra_body, dict):
                raise ValueError
        except ValueError:
            log.error("LLM_EXTRA_BODY is not a JSON object; ignored")
            self.extra_body = {}

    async def _post_stream(self, body: dict, cb) -> dict:
        """همان درخواست با stream: پاسخ تکه‌تکه می‌رسد و cb(تعداد نویسه) صدا زده می‌شود؛ خروجی هم‌شکل پاسخ غیر stream است. هر مشکلی → استثنا (فراخوان به _post برمی‌گردد)."""
        body2 = {**body, "stream": True, "stream_options": {"include_usage": True}}
        parts: list[str] = []; usage: dict = {}; finish = None; n = 0
        async with httpx.AsyncClient(timeout=httpx.Timeout(self.timeout, connect=min(20.0, self.timeout)), transport=self.transport) as c:
            async with c.stream("POST", f"{self.base_url}/chat/completions", json=body2, headers={"Authorization": f"Bearer {self.api_key}"}) as r:
                if r.status_code != 200:
                    raise RuntimeError(f"stream http {r.status_code}")
                async for line in r.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    d = line[5:].strip()
                    if d == "[DONE]":
                        break
                    j = json.loads(d)
                    if j.get("usage"):
                        usage = j["usage"]
                    ch = (j.get("choices") or [{}])[0]
                    t = (ch.get("delta") or {}).get("content") or ""
                    if t:
                        parts.append(t); n += len(t); cb(n)
                    finish = ch.get("finish_reason") or finish
        if not parts:
            raise RuntimeError("empty stream")
        CREDIT.note_ok()
        return {"choices": [{"message": {"content": "".join(parts)}, "finish_reason": finish or "stop"}], "usage": usage}

    async def _post(self, body: dict) -> dict:
        async with httpx.AsyncClient(timeout=httpx.Timeout(self.timeout, connect=min(20.0, self.timeout)), transport=self.transport) as c:  # اتصال گیرکرده نباید ۵ دقیقه صبر کند
            for i in range(self.max_retries + 1):
                t0 = time.monotonic()
                try:
                    r = await c.post(f"{self.base_url}/chat/completions", json=body, headers={"Authorization": f"Bearer {self.api_key}"})
                except httpx.ConnectTimeout:
                    log.warning("llm %s: connect timeout (attempt %d)", body["model"], i + 1)
                    if i < min(self.max_retries, 2):
                        await self._sleep(3)
                        continue
                    raise LLMError("llm_network", f"اتصال به {self.base_url} برقرار نشد (connect timeout)؛ مسیر شبکه‌ی سرور تا سرویس‌دهنده را بررسی کنید.")
                except httpx.TimeoutException:
                    log.warning("llm %s: timeout after %.0fs (attempt %d)", body["model"], time.monotonic() - t0, i + 1)
                    raise LLMError("llm_timeout", f"مدل زبانی در {int(self.timeout)} ثانیه پاسخ نداد؛ LLM_TIMEOUT را بیشتر کنید "
                                                  "یا استدلال مدل را خاموش کنید (LLM_EXTRA_BODY).")
                except httpx.HTTPError as e:  # DNS/اتصال/TLS
                    log.warning("llm %s: network error %s (attempt %d)", body["model"], type(e).__name__, i + 1)
                    if i < min(self.max_retries, 2):
                        await self._sleep(5 * 2 ** i)
                        continue
                    raise LLMError("llm_network", f"اتصال سرور به مدل زبانی برقرار نشد ({type(e).__name__})؛ "
                                                  f"دسترسی سرور به {self.base_url} را بررسی کنید.")
                log.warning("llm %s: http %s in %.1fs (attempt %d)", body["model"], r.status_code, time.monotonic() - t0, i + 1)
                if r.status_code == 200:
                    CREDIT.note_ok()
                    return r.json()
                if r.status_code in _RETRY and i < self.max_retries:
                    wait = min(60, 5 * 2 ** i)
                    try:
                        wait = max(wait, min(90, float(r.headers.get("retry-after", 0))))
                    except ValueError:
                        pass
                    await self._sleep(wait)
                    continue
                if r.status_code == 400 and "response_format" in body and any(k in r.text.lower() for k in ("response_format", "json_object", "json mode", "structured")):
                    body.pop("response_format")  # این مدل حالت JSON ندارد؛ فقط با دستور داخل پرامپت ادامه می‌دهیم
                    self.json_mode = False
                    log.warning("llm %s: no json mode, retrying without response_format", body["model"])
                    continue
                if r.status_code == 429 and "per-day" in r.text.lower():
                    raise LLMError("llm_rate_limit", "سقف روزانه‌ی درخواست‌های رایگان تمام شده است؛ فردا دوباره تلاش کنید یا اعتبار بخرید.")
                if r.status_code == 401:
                    raise LLMError("llm_auth", f"کلید مدل زبانی نامعتبر است ({self.key_name}).")
                CREDIT.note_error(r.status_code, r.text)
                if r.status_code == 402:
                    raise LLMError("llm_balance", "اعتبار حساب مدل زبانی تمام شده است.")
                if r.status_code == 404 or (r.status_code == 400 and "model" in r.text.lower() and "exist" in r.text.lower()):
                    raise LLMError("llm_model", f"مدل «{body['model']}» پیدا نشد؛ ANALYSIS_MODEL را بررسی کنید.")
                why = ""
                try:
                    why = str((r.json().get("error") or {}).get("message", ""))[:300]
                except ValueError:
                    pass
                snippet = why or re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", r.text))[:200].strip()
                log.error("llm http %s: %s", r.status_code, snippet)
                hint = ""
                if r.status_code == 403:
                    hint = " (دسترسی رد شد؛ معمولاً محدودیت منطقه/آی‌پی سرور، یا فعال‌نبودن پلن/کلید در پنل سرویس‌دهنده)"
                show = r.status_code in (400, 403, 429) and snippet
                raise LLMError("llm_http", f"خطای مدل زبانی ({r.status_code}){hint}" + (f": {snippet}" if show else "."))
        raise LLMError("llm_http", "خطای مدل زبانی.")

    async def call_tool(self, *, system, user, tool, model, temperature):
        schema = json.dumps(tool["input_schema"], ensure_ascii=False)
        sys_text = "\n\n".join(b["text"] for b in system)
        prompt = (f"{user}\n\nخروجی را مستقیماً فقط به‌صورت «یک شیء JSON» برگردان که دقیقاً مطابق JSON Schema زیر باشد "
                  f"(همان آرگومان‌های {tool['name']}؛ بدون هیچ متن، توضیح یا کد-بلاک اضافه). فقط JSON.\n<json_schema>\n{schema}\n</json_schema>")
        body = {"model": model, "temperature": temperature, "max_tokens": self.max_tokens,
                "messages": [{"role": "system", "content": sys_text}, {"role": "user", "content": prompt}]}
        if self.json_mode:
            body["response_format"] = {"type": "json_object"}
        body.update(self.extra_body)
        tin = tout = 0
        for attempt in range(2):
            cb = progress_cb.get()
            j = None
            if cb is not None and os.environ.get("LLM_STREAM", "0") == "1":
                try:
                    j = await self._post_stream(body, cb)
                except Exception as e:  # noqa: BLE001  — stream پشتیبانی نشد/قطع شد: مسیر معمولی
                    log.warning("llm stream failed (%s); falling back to normal request", type(e).__name__)
            if j is None:
                j = await self._post(body)
            u = j.get("usage") or {}
            tin += u.get("prompt_tokens", 0)
            tout += u.get("completion_tokens", 0)
            ch = (j.get("choices") or [{}])[0]
            msg = ch.get("message") or {}
            text = msg.get("content") or ""
            if not text.strip() and "{" in str(msg.get("reasoning_content") or msg.get("reasoning") or ""):
                text = str(msg.get("reasoning_content") or msg.get("reasoning"))  # بعضی مدل‌های استدلالی JSON را فقط در reasoning می‌گذارند
            if ch.get("finish_reason") == "length":  # دوباره پرسیدن همان خروجی بلند را باز هم می‌بُرد و فقط وقت می‌سوزاند
                log.warning("llm output hit max_tokens (%d); not retrying", self.max_tokens)
                raise LLMError("llm_bad_output", "خروجی مدل به سقف طول رسید؛ LLM_MAX_TOKENS را بیشتر کنید یا مدل سریع‌تری انتخاب کنید.")
            try:
                return _extract_json(text), {"tokens_in": tin, "tokens_out": tout, "cache_read": 0, "cache_write": 0}
            except ValueError:
                log.warning("llm returned bad/truncated json (attempt %d, finish=%s)", attempt + 1, ch.get("finish_reason"))
        raise LLMError("llm_bad_output", "خروجی مدل زبانی JSON معتبر یا کامل نبود؛ دوباره تلاش کنید.")
