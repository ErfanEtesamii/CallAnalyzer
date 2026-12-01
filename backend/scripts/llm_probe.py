"""تشخیص کندی مدل زبانی: همان درخواست واقعی تحلیل را با streaming می‌فرستد و زمان‌ها را چاپ می‌کند.
اجرا (داخل پوشه‌ی backend، با همان python سرویس):  python scripts/llm_probe.py [analysis_id]
بدون analysis_id آخرین ترنسکریپت ذخیره‌شده استفاده می‌شود. هزینه‌ی هر اجرا ≈ ۱ سنت."""
from __future__ import annotations

import asyncio
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx  # noqa: E402

from app.analysis import prompts  # noqa: E402
from app.analysis.metrics import compute_metrics, format_transcript  # noqa: E402
from app.analysis.openai_compat import OpenAICompatLLM  # noqa: E402
from app.analysis.redact import redact  # noqa: E402
from app.analysis.rubric_loader import load_rubric  # noqa: E402
from app.analysis.schema import tool_schema  # noqa: E402
from app.config import Settings  # noqa: E402
from app.db import DB  # noqa: E402
from app.stt.base import Transcript  # noqa: E402


async def main() -> None:
    s = Settings.from_env()
    db = DB(s.database_url)
    aid = int(sys.argv[1]) if len(sys.argv) > 1 else db.q("SELECT MAX(analysis_id) m FROM transcripts")[0]["m"]
    t = db.get_transcript(aid)
    if not t:
        sys.exit(f"ترنسکریپت {aid} پیدا نشد")
    tr = Transcript.from_json(t["segments"], t["provider"])
    rubric = load_rubric(s.rubric_dir)
    metrics = compute_metrics(tr.segments, None, rubric.config.get("lexicons", {}))
    user = prompts.build_user_message(redact(format_transcript(tr.segments)), {}, metrics, None, tr.diarized)
    tool = tool_schema(rubric)
    llm = OpenAICompatLLM(s.deepseek_api_key, base_url=s.llm_base_url)
    sys_text = "\n\n".join(b["text"] for b in prompts.build_system_blocks(rubric))
    prompt = (f"{user}\n\nخروجی را مستقیماً فقط به‌صورت «یک شیء JSON» برگردان که دقیقاً مطابق JSON Schema زیر باشد "
              f"(همان آرگومان‌های {tool['name']}؛ بدون هیچ متن، توضیح یا کد-بلاک اضافه). فقط JSON.\n"
              f"<json_schema>\n{json.dumps(tool['input_schema'], ensure_ascii=False)}\n</json_schema>")
    body = {"model": s.analysis_model, "temperature": 0.1, "max_tokens": llm.max_tokens, "stream": True,
            "stream_options": {"include_usage": True},
            "messages": [{"role": "system", "content": sys_text}, {"role": "user", "content": prompt}]}
    if llm.json_mode:
        body["response_format"] = {"type": "json_object"}
    body.update(llm.extra_body)
    print(f"analysis={aid} model={s.analysis_model} segments={len(tr.segments)} request={len(json.dumps(body)) // 1024}KB "
          f"max_tokens={body['max_tokens']} json_mode={llm.json_mode} extra={llm.extra_body}")
    t0 = time.monotonic(); first = None; n_content = n_reason = 0; usage = finish = None; text = []
    async with httpx.AsyncClient(timeout=httpx.Timeout(600, connect=20)) as c:
        async with c.stream("POST", f"{llm.base_url}/chat/completions", json=body,
                            headers={"Authorization": f"Bearer {llm.api_key}"}) as r:
            print("http", r.status_code)
            if r.status_code != 200:
                print((await r.aread()).decode("utf-8", "replace")[:600]); return
            async for line in r.aiter_lines():
                if not line.startswith("data:") or line.strip() == "data: [DONE]":
                    continue
                try:
                    j = json.loads(line[5:])
                except ValueError:
                    continue
                usage = j.get("usage") or usage
                for ch in j.get("choices") or []:
                    d = ch.get("delta") or {}
                    if d.get("content"):
                        n_content += 1; text.append(d["content"])
                    if d.get("reasoning") or d.get("reasoning_content"):
                        n_reason += 1
                    if (d.get("content") or d.get("reasoning") or d.get("reasoning_content")) and first is None:
                        first = time.monotonic() - t0
                        print(f"اولین توکن بعد از {first:.1f}s")
                    finish = ch.get("finish_reason") or finish
                if (n_content + n_reason) and (n_content + n_reason) % 500 == 0:
                    print(f"  {n_content + n_reason} chunk در {time.monotonic() - t0:.0f}s (content={n_content}, reasoning={n_reason})")
    tot = time.monotonic() - t0
    print(f"پایان: {tot:.0f}s finish={finish} content_chunks={n_content} reasoning_chunks={n_reason} usage={usage}")
    out = "".join(text)
    print("طول خروجی:", len(out), "نویسه؛ ۳۰۰ نویسه‌ی آخر:\n", out[-300:])
    try:
        json.loads(out[out.find("{"):out.rfind("}") + 1]); print("JSON معتبر ✔")
    except ValueError as e:
        print("JSON نامعتبر ✘", e)


asyncio.run(main())
