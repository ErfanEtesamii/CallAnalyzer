"""خروجی‌های نامرتب مدل‌ها و خطاهای شبکه نباید به «خطای داخلی» ختم شوند."""
import asyncio
import json

import httpx
import pytest

from app.analysis.analyzer import Analyzer, sanitize_output
from app.analysis.errors import LLMError
from app.analysis.openai_compat import OpenAICompatLLM
from app.analysis.rubric_loader import load_rubric
from app.stt.base import Segment, Transcript

RUBRIC = load_rubric("../rubric")


def _tr():
    return Transcript(segments=[Segment(start=0, end=5, text="سلام از تماس شما متشکریم", speaker="seller")],
                      provider="test", diarized=False)


class FakeLLM:
    def __init__(self, outs):
        self.outs, self.calls = list(outs), 0

    async def call_tool(self, **_):
        self.calls += 1
        return self.outs.pop(0), {"tokens_in": 100, "tokens_out": 10}


IVR_WITH_NULLS = {"call_validity": {"is_analyzable": False, "reason": "فقط تلفن گویا", "call_type": "ivr",
                                    "transcript_quality": None, "role_assignment_confidence": None},
                  "summary": "پیام تلفن گویا", "criteria": None, "participants": None, "overall": None,
                  "customer_status": {"stage": "ivr_only", "interest_level": None}, "lead_info": None,
                  "seller_performance": None, "next_best_action": None, "coaching": None, "warnings": None}


def test_ivr_output_with_nulls_is_accepted():
    llm = FakeLLM([IVR_WITH_NULLS])
    out = asyncio.run(Analyzer(RUBRIC, llm, "m").analyze(_tr(), {}))
    assert llm.calls == 1  # بدون پرسش دوباره (هزینه‌ی دوبرابر)
    assert out.result["call_validity"]["is_analyzable"] is False
    assert out.result["overall"]["score"] is None


def test_sanitize_fixes_criteria_and_enums():
    cid = RUBRIC.criteria[0]["id"]
    raw = {"call_validity": {"is_analyzable": "true", "call_type": "sales"}, "summary": 5,
           "criteria": [{"id": cid, "score": 14, "confidence": 3, "applicable": "yes", "reasoning": None,
                         "evidence": "یک جمله"}, {"id": cid, "score": 2}, {"id": "nope", "score": 3}],
           "customer_status": {"stage": "hot"}}
    r = sanitize_output(raw, RUBRIC)
    assert r["call_validity"] == {"is_analyzable": True, "call_type": "other"}
    assert len(r["criteria"]) == 1 and r["criteria"][0]["score"] == 10 and r["criteria"][0]["confidence"] == 1
    assert r["criteria"][0]["evidence"] == [{"quote": "یک جمله"}]
    assert r["customer_status"] is None and r["summary"] == "5"
    RUBRIC_MODEL = Analyzer(RUBRIC, FakeLLM([]), "m").Result
    RUBRIC_MODEL.model_validate(r)


def test_unfixable_output_is_llm_error_not_internal():
    bad = {"call_validity": {"is_analyzable": True}, "summary": "x", "criteria": [], "overall": {"headline": ["a"]}}
    with pytest.raises(LLMError) as e:
        asyncio.run(Analyzer(RUBRIC, FakeLLM([bad, bad]), "m").analyze(_tr(), {}))
    assert e.value.code == "llm_bad_output" and "overall" in e.value.message


async def _nosleep(_):
    return None


def _llm(handler, **kw):
    return OpenAICompatLLM("k", base_url="https://x/v1", transport=httpx.MockTransport(handler), sleep=_nosleep, **kw)


def _call(llm):
    return asyncio.run(llm.call_tool(system=[{"text": "s"}], user="u", tool={"name": "t", "input_schema": {}},
                                     model="m", temperature=0))


def test_timeout_is_clear_error():
    def h(req):
        raise httpx.ReadTimeout("slow", request=req)
    with pytest.raises(LLMError) as e:
        _call(_llm(h, timeout=5))
    assert e.value.code == "llm_timeout"


def test_network_error_retries_then_clear_error():
    n = {"c": 0}

    def h(req):
        n["c"] += 1
        raise httpx.ConnectError("dns", request=req)
    with pytest.raises(LLMError) as e:
        _call(_llm(h))
    assert e.value.code == "llm_network" and n["c"] == 3


def test_extra_body_and_reasoning_fallback(monkeypatch):
    monkeypatch.setenv("LLM_EXTRA_BODY", '{"chat_template_kwargs":{"thinking":false}}')
    seen = {}

    def h(req):
        seen.update(json.loads(req.content))
        return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {
            "content": "", "reasoning": '{"ok": true}'}}], "usage": {"prompt_tokens": 3, "completion_tokens": 2}})
    out, usage = _call(_llm(h))
    assert seen["chat_template_kwargs"] == {"thinking": False}
    assert out == {"ok": True} and usage["tokens_in"] == 3


def test_analyzable_with_null_customer_status_does_not_crash():
    from tests.test_core import _good
    g = _good(); g["customer_status"] = None; g["seller_performance"] = None
    out = asyncio.run(Analyzer(RUBRIC, FakeLLM([g]), "m").analyze(_tr(), {}))
    assert out.result["overall"]["score"] is not None
