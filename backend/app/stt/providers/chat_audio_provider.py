"""Persian call transcription with an audio-capable chat model behind an OpenAI-compatible API (e.g. gemini on gapgpt).

Same behavior as GeminiSTT (chunks + previous-turn context, speaker roles from the audio, Whisper fallback per chunk),
only the transport differs: POST {base_url}/chat/completions with an `input_audio` part."""
from __future__ import annotations

import asyncio
import base64
import logging
import os
import time

import httpx

from app.analysis.errors import LLMError
from app.analysis.gemini import _extract_json
from app.credit import CREDIT
from app.stt.base import ProviderUnavailable, Segment, Transcript
from app.stt.providers.gemini_provider import SYSTEM, _ctx, _dur, turns_to_segments
from app.stt.providers.openai_provider import OnSegments, _compress, _split_wav

log = logging.getLogger(__name__)


class ChatAudioSTT:
    supports_live = True
    labels_speakers = True

    def __init__(self, api_key: str, base_url: str, model: str = "gemini-3.8-flash", vocab: str = "", *, fallback=None,
                 transport: httpx.AsyncBaseTransport | None = None, chunk_seconds: int = 45, compress_bitrate: str = "32k",
                 attempt_timeout: float = 240):
        if not api_key:
            raise ProviderUnavailable("کلید گپ‌جی‌پی‌تی (DEEPSEEK_API_KEY) تنظیم نشده است")
        self.api_key, self.base, self.model, self.vocab = api_key, base_url.rstrip("/"), model, vocab
        self.fallback, self.transport, self.chunk_seconds = fallback, transport, chunk_seconds
        self.compress_bitrate, self.attempt_timeout = compress_bitrate, attempt_timeout
        self.name = "chat-audio"
        self.tok_in = self.tok_out = 0

    def _body(self, audio: bytes, fmt: str, tail: list[Segment]) -> dict:
        text = f"<context>\n{_ctx(tail)}\n</context>\n"
        if self.vocab:
            text += f"<vocabulary>{self.vocab}</vocabulary>\n"
        text += "این تکه‌ی صوتی ادامه‌ی همان تماس است؛ رونویسی کن. فقط JSON برگردان."
        return {"model": self.model, "temperature": 0,
                "messages": [{"role": "system", "content": SYSTEM},
                             {"role": "user", "content": [{"type": "text", "text": text},
                                                           {"type": "input_audio", "input_audio": {"data": base64.b64encode(audio).decode(), "format": fmt}}]}]}

    async def _ask(self, path: str, fmt: str, tail: list[Segment]) -> list[dict]:
        with open(path, "rb") as f:
            body = self._body(f.read(), fmt, tail)
        for attempt in range(2):  # یک بار دوباره اگر JSON خراب بود
            async with httpx.AsyncClient(transport=self.transport, timeout=httpx.Timeout(self.attempt_timeout, connect=20)) as c:
                r = await asyncio.wait_for(c.post(self.base + "/chat/completions", json=body,
                                                  headers={"Authorization": "Bearer " + self.api_key}), self.attempt_timeout + 5)
            if r.status_code >= 400:
                CREDIT.note_error(r.status_code, r.text)
                raise LLMError("llm_http", f"HTTP {r.status_code} از مدل رونویسی")
            j = r.json()
            text = ((j.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
            usage = j.get("usage") or {}
            CREDIT.note_ok()
            self.tok_in += usage.get("prompt_tokens") or 0
            self.tok_out += usage.get("completion_tokens") or 0
            log.info("stt chat-audio usage in=%s out=%s", usage.get("prompt_tokens"), usage.get("completion_tokens"))
            try:
                turns = _extract_json(text).get("turns", [])
                if isinstance(turns, list):
                    return turns
            except ValueError:
                log.warning("chat-audio stt: non-json (attempt %d)", attempt + 1)
        raise LLMError("llm_bad_output", "خروجی مدل رونویسی معتبر نبود.")

    async def transcribe(self, wav_path: str, *, language: str = "fa", on_segments: OnSegments | None = None) -> Transcript:
        segs: list[Segment] = []
        self.tok_in = self.tok_out = 0
        for offset, chunk_path, is_tmp in _split_wav(wav_path, self.chunk_seconds):
            small = await asyncio.to_thread(_compress, chunk_path, self.compress_bitrate) if self.compress_bitrate else None
            send, fmt = (small, "mp3") if small else (chunk_path, "wav")
            t0 = time.monotonic()
            try:
                length = _dur(chunk_path)
                try:
                    part = turns_to_segments(await self._ask(send, fmt, segs[-6:]), offset, length)
                    if not part:
                        log.warning("chat-audio stt: chunk@%.0fs returned no turns", offset)
                except (LLMError, asyncio.TimeoutError, httpx.HTTPError) as e:
                    if self.fallback is None:
                        raise ProviderUnavailable("رونویسی با مدل صوتی انجام نشد؛ کمی بعد دوباره تلاش کنید.") from e
                    log.warning("chat-audio stt failed at %.0fs (%s); using fallback", offset, type(e).__name__)
                    fb = await self.fallback.transcribe(chunk_path, language=language)
                    part = [Segment(s.start + offset, s.end + offset, s.text, s.speaker) for s in fb.segments]
            finally:
                log.warning("stt chat-audio: chunk@%.0fs in %.1fs", offset, time.monotonic() - t0)
                if small:
                    os.unlink(small)
                if is_tmp:
                    os.unlink(chunk_path)
            segs.extend(part)
            if part and on_segments:
                await on_segments(part)
        return Transcript(segs, language, self.name, raw={"usage": {"in": self.tok_in, "out": self.tok_out}})
