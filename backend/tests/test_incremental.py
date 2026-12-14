import asyncio

from app.analysis.analyzer import Analyzer
from app.analysis.talkshare import derive_disc
from app.stt.base import Segment, Transcript
from tests.test_core import RUBRIC, FakeLLM, _good

TR = Transcript([Segment(0, 30, "سلام وقت بخیر، از فراز هنر تماس می‌گیرم", "S1"),
                 Segment(30, 60, "بفرمایید قیمت باکس چقدره", "S2")], diarized=True)
META = {"call_datetime": "x", "duration_seconds": 60, "direction": "out", "seller_name": "a"}
ADDON = {"disc": {"pace": 8, "priority": 3, "confidence": 0.8, "reasoning": "r"}, "techniques_used": ["سؤال باز", "بازتاب"]}


def run(a, **kw):
    return asyncio.run(a.analyze(TR, META, seller_speaker="S1", **kw))


def test_cached_zero_tokens_and_addon_only():
    llm = FakeLLM([_good()])
    a = Analyzer(RUBRIC, llm, "m")
    first = run(a)
    assert first.result["analysis_mode"] == "full" and llm.calls == 1
    # بدون تغییر: هیچ فراخوانی
    again = run(a, prev=first.result, prev_prompt_version="1.3.0")
    assert llm.calls == 1 and again.usage["tokens_in"] == 0 and again.result["analysis_mode"] == "cached"
    assert again.result["overall"]["score"] == first.result["overall"]["score"]
    # تغییر فقط در افزونه ← یک فراخوانی کوچک، امتیازها دست‌نخورده
    prev = dict(first.result); prev["fingerprints"] = {**prev["fingerprints"], "addon": "old"}
    llm.outputs.append(ADDON)
    up = run(a, prev=prev, prev_prompt_version="1.3.0")
    assert llm.calls == 2 and up.result["analysis_mode"] == "addon"
    assert up.result["customer_status"]["disc"]["type"] == "D"
    assert up.result["seller_performance"]["techniques_used"] == ["سؤال باز", "بازتاب"]
    assert up.result["criteria"] == first.result["criteria"] and up.result["overall"] == first.result["overall"]


def test_core_change_or_legacy_or_force_runs_full():
    llm = FakeLLM([_good(), _good(), _good()])
    a = Analyzer(RUBRIC, llm, "m")
    first = run(a)
    prev = dict(first.result); prev["fingerprints"] = {"core": "other", "addon": "x"}
    assert run(a, prev=prev).result["analysis_mode"] == "full"
    assert run(a, prev=first.result, force=True).result["analysis_mode"] == "full"
    legacy = {k: v for k, v in first.result.items() if k != "fingerprints"}
    llm.outputs[:] = [ADDON]
    assert run(a, prev=legacy, prev_prompt_version="1.2.0").result["analysis_mode"] == "addon"
    llm.outputs[:] = [_good()]
    assert run(a, prev=legacy, prev_prompt_version="0.9").result["analysis_mode"] == "full"


def test_addon_failure_falls_back_to_full():
    llm = FakeLLM([_good()])
    a = Analyzer(RUBRIC, llm, "m")
    first = run(a)
    prev = dict(first.result); prev["fingerprints"] = {**prev["fingerprints"], "addon": "old"}
    llm.outputs += [{"bad": 1}, _good()]
    assert run(a, prev=prev).result["analysis_mode"] == "full"


def test_derive_disc_axes():
    assert derive_disc({"pace": 8, "priority": 8, "confidence": .9})["type"] == "I"
    assert derive_disc({"pace": 2, "priority": 8, "confidence": .9})["type"] == "S"
    assert derive_disc({"pace": 2, "priority": 2, "confidence": .9})["type"] == "C"
    d = derive_disc({"pace": 5.5, "priority": 4.5, "confidence": 1})  # نزدیک مرز ← اطمینان کمتر
    assert d["confidence"] < 0.7 and d["secondary"]
    assert derive_disc({})["type"] is None
