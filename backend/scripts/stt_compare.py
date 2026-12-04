"""Compare STT engines (incl. audio-capable chat models on gapgpt: CMP_AUDIO_MODELS=gemini-3.8-flash,gpt-6-luna) on the SAME call and judge each transcript with the LLM.
Run (inside backend, with the service python):
    python scripts/stt_compare.py <file.wav|analysis_id> [engine ...]
Engines: groq groq-turbo gapgpt gemini grok  (default: all that have a key)
Needs the original audio: set RETENTION_AUDIO_DAYS=3 in .env so new calls keep their audio.
Output: C:\\CallAnalyzer\\stt_compare.md (UTF-8). Cost: a few cents."""
from __future__ import annotations

import asyncio
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.analysis.openai_compat import OpenAICompatLLM  # noqa: E402
from app.audio.preprocess import preprocess  # noqa: E402
from app.config import Settings  # noqa: E402
from app.db import DB  # noqa: E402
from app.stt.providers.openai_provider import OpenAISTT  # noqa: E402
from app.stt.registry import build_provider  # noqa: E402

JUDGE = ("تو داور کیفیت رونوشت تماس تلفنی فارسی هستی. رونوشت را بخوان و فقط JSON بده: "
         '{"score": عدد ۰ تا ۱۰ برای خوانایی و معناداری کلی, "garbled": تعداد قطعه‌هایی که کلمات بی‌معنی یا ساختگی دارند, '
         '"misspelled": تعداد تقریبی کلمات غلط‌املایی, "note": یک جمله درباره‌ی بدترین مشکل}')


class ChatAudioSTT:
    """Transcribe via an OpenAI-compatible CHAT endpoint that accepts audio (input_audio), e.g. gemini models on gapgpt."""
    def __init__(self, key: str, base_url: str, model: str, vocab: str):
        self.key, self.base, self.model, self.vocab, self.name = key, base_url.rstrip("/"), model, vocab, "chat-audio:" + model

    async def transcribe(self, wav_path: str, *, language: str = "fa"):
        import base64
        import re

        import httpx
        from app.stt.base import Segment, Transcript
        b64 = base64.b64encode(Path(wav_path).read_bytes()).decode()
        prompt = ("این یک تماس تلفنی فارسی بین «کارشناس فروش فراز هنر» (تولیدکننده‌ی صنایع دستی و هدایای سازمانی) و یک مشتری است. "
                  "عیناً و کامل رونویسی کن؛ هیچ چیز اضافه یا حذف نکن و املای درست فارسی بنویس. هر نوبت صحبت را در یک خط بنویس با قالب: "
                  "[ثانیه] seller: متن  یا  [ثانیه] customer: متن. در تماس خروجی معمولاً اولین کسی که جواب می‌دهد مشتری است. "
                  "قسمت نامفهوم را [نامفهوم] بنویس و حدس نزن. واژگان: " + self.vocab)
        body = {"model": self.model, "temperature": 0, "messages": [{"role": "user", "content": [
            {"type": "text", "text": prompt}, {"type": "input_audio", "input_audio": {"data": b64, "format": "wav"}}]}]}
        async with httpx.AsyncClient(timeout=httpx.Timeout(600, connect=20)) as c:
            r = await c.post(self.base + "/chat/completions", json=body, headers={"Authorization": "Bearer " + self.key})
        r.raise_for_status()
        txt = r.json()["choices"][0]["message"]["content"] or ""
        segs = []
        for ln in txt.splitlines():
            m = re.match(r"\s*\[?(\d+(?::\d+)?)[^\]\d]*\]?\s*(seller|customer)\s*[:：]\s*(.+)", ln.strip(), flags=re.I)
            if m:
                t = m.group(1)
                sec = float(t.split(":")[0]) * 60 + float(t.split(":")[1]) if ":" in t else float(t)
                segs.append(Segment(sec, sec + 1, m.group(3).strip(), speaker=m.group(2).lower()))
        if not segs:
            segs = [Segment(0.0, 1.0, txt.strip())]
        return Transcript(segs, provider=self.name, diarized=any(x.speaker for x in segs))


def engines(s: Settings, vocab: str, want: list[str]):
    out = {}
    if s.groq_api_key:
        gb = "https://api.groq.com/openai/v1"
        out["groq"] = lambda: OpenAISTT(s.groq_api_key, model="whisper-large-v3", prompt=vocab, base_url=gb, name="groq",
                                        key_name="GROQ_API_KEY", max_prompt_chars=600)
        out["groq-turbo"] = lambda: OpenAISTT(s.groq_api_key, model="whisper-large-v3-turbo", prompt=vocab, base_url=gb,
                                              name="groq", key_name="GROQ_API_KEY", max_prompt_chars=600)
        out["groq-noprompt"] = lambda: OpenAISTT(s.groq_api_key, model="whisper-large-v3", prompt="", base_url=gb,
                                                 name="groq", key_name="GROQ_API_KEY")
    if s.deepseek_api_key and "gapgpt" in (s.llm_base_url or ""):
        out["gapgpt"] = lambda: OpenAISTT(s.deepseek_api_key, model=os.environ.get("CMP_GAPGPT_STT", "whisper-1"), prompt=vocab[:600],
                                          base_url=s.llm_base_url, name="gapgpt", key_name="DEEPSEEK_API_KEY")
    if s.deepseek_api_key and "gapgpt" in (s.llm_base_url or ""):
        for m in os.environ.get("CMP_AUDIO_MODELS", "gemini-3.8-flash,gpt-6-luna").split(","):
            m = m.strip()
            if m:
                out["audio:" + m] = (lambda m=m: ChatAudioSTT(s.deepseek_api_key, s.llm_base_url, m, vocab))
    if s.gemini_api_key:
        out["gemini"] = lambda: build_provider(s, "gemini", vocab)
    if s.xai_api_key:
        out["grok"] = lambda: build_provider(s, "grok", vocab)
    return {k: v for k, v in out.items() if not want or k in want}


async def main() -> None:
    s = Settings.from_env()
    arg = sys.argv[1]
    want = sys.argv[2:]
    if arg.isdigit():
        a = DB(s.database_url).get(int(arg))
        src = (a or {}).get("audio_path")
        if not src or not Path(src).exists():
            sys.exit("audio not kept for this analysis; set RETENTION_AUDIO_DAYS=3 and analyze a NEW call, or pass a wav path")
    else:
        src = arg
    proc = str(Path(src).with_suffix(".cmp.wav"))
    preprocess(src, proc)
    vf = Path("domain_vocab.txt")
    vocab = vf.read_text(encoding="utf-8").replace("\n", "، ")[:600] if vf.exists() else ""
    llm = OpenAICompatLLM(s.deepseek_api_key, base_url=s.llm_base_url)
    model = s.analysis_model
    md = ["# STT comparison", ""]
    for name, mk in engines(s, vocab, want).items():
        t0 = time.time()
        try:
            tr = await mk().transcribe(proc)
        except Exception as e:  # noqa: BLE001
            md += [f"## {name}", f"FAILED: {type(e).__name__}: {e}", ""]
            print(name, "FAILED", type(e).__name__)
            continue
        el = time.time() - t0
        text = "\n".join(f"[{x.start:.0f}s{' ' + x.speaker if x.speaker else ''}] {x.text}" for x in tr.segments)
        verdict = {}
        try:
            out, _ = await llm.call_tool(system=[{"type": "text", "text": JUDGE}], user=text,
                                         tool={"name": "j", "input_schema": {"type": "object"}}, model=model, temperature=0.0)
            verdict = out if isinstance(out, dict) else {}
        except Exception as e:  # noqa: BLE001
            verdict = {"note": f"judge failed: {type(e).__name__}"}
        md += [f"## {name}  ({el:.0f}s, {len(tr.segments)} segments)", f"judge: {verdict}", "", text, ""]
        print(name, "ok", f"{el:.0f}s", "score", verdict.get("score"))
    Path(proc).unlink(missing_ok=True)
    out_p = Path(os.environ.get("CMP_OUT", r"C:\CallAnalyzer\stt_compare.md"))
    try:
        out_p.write_text("\n".join(md), encoding="utf-8")
    except OSError:
        out_p = Path("stt_compare.md")
        out_p.write_text("\n".join(md), encoding="utf-8")
    print("saved", out_p)


asyncio.run(main())
