"""دروازه‌ی تلفن گویا: تماس بدون مکالمه‌ی انسانی به مدل زبانی فرستاده نمی‌شود."""
import pytest

from app.stt.base import Segment
from app.stt.nonspeech import assess_conversation


def segs(rows):
    out = []
    for i, r in enumerate(rows):
        spk, text = r if isinstance(r, tuple) else ("seller", r)
        out.append(Segment(start=i * 6, end=i * 6 + 5, text=text, speaker=spk))
    return out


# نمونه‌های واقعی از سرور (۳۰ آبان)
PARS = segs(["سلام از تماس شما با شرکت پارس خود رو متشکرین",
             "به اطلاع می رسانین ساعت کاری شرکت در روزهای شنبه تا چهار شنبه از ساعت هفت در ساعت شانزده می باشد",
             "در صورت نیاز به امداد خود رو با شماره 096 550 تماس حاصل فرمائید",
             "خواهشمند است جهت آگاهی و پیگیری خود روی سبتنامی خود",
             "عدد یک جهت ارتباط با امور مشتریان عدد دو جهت ارتباط با امور سهم عدد سه جهت آگاهی از آدرس شرکت عدد چهار جهت ارسال فکس عدد پنج و برای ارتباط با اپراتور عدد صفر را شماره گیری فرماند",
             "شما نفر اول صفحه انتظار هستید"])
GOLNOOR = segs(["با سلام از تماس شما با شرکت گل نور سپاس گذاریم", "لطفا داخلی مورد نظر خود را شمارگیری",
                "و یا جهت ارتباط با واحد خرید داخلی عدد یک", "واحد منابع انسانی عدد دو", "و واحد",
                ("customer", "PYM JBZ"), ("customer", "PYM JBZ"), ("music", "موسیقی"), ("music", "موسیقی"),
                ("seller", "موسیقی موسیقی"), ("music", "موسیقی")])
REAL_SALES = segs([("seller", "الو سلام وقتتون بخیر"), ("customer", "سلام بفرمایید"),
                   ("seller", "از شرکت فراز هنر تماس می‌گیرم درباره‌ی هدایای تبلیغاتی آخر سال"),
                   ("customer", "بله در جریانم، کاتالوگ رو برامون بفرستید"),
                   ("seller", "حتماً، چه تعداد مدنظرتونه؟"), ("customer", "حدود دویست تا")])
IVR_THEN_TALK = segs(["با سلام از تماس شما با شرکت آلفا سپاس گذاریم", "لطفا داخلی مورد نظر خود را شمارگیری کنید",
                      ("music", "موسیقی"), ("customer", "الو بفرمایید"),
                      ("seller", "سلام وقتتون بخیر از فراز هنر تماس می‌گیرم با واحد خرید کار داشتم"),
                      ("customer", "خودم هستم بفرمایید چه محصولی دارید"),
                      ("seller", "سبد هدیه و ست چرمی، می‌تونم کاتالوگ بفرستم؟"), ("customer", "آره بفرستید ممنون")])
RECEPTION = segs([("customer", "شرکت پارسیان بفرمایید"), ("seller", "سلام خسته نباشید با آقای محمدی کار داشتم"),
                  ("customer", "ایشون جلسه هستن، پیغام دارید؟"),
                  ("seller", "بله لطفاً بگید از فراز هنر تماس گرفتم برای پیگیری سفارش"), ("customer", "چشم حتماً")])
REAL_7 = segs(["بله", "خاتمه مون برای", "پک های بی آی پی زفرانتون", "آره آره", "خوبی که همون زرمتید",
               "شما خوبی که همون زرمتید", "ما دیگه آخرین ارتباط", "باشه پس هفته‌ی بعد دوباره تماس می‌گیرم",
               "ممنون از وقتی که گذاشتید"])


HOLD_ONLY = segs(["سلام", "فراموش برگردید", ("music", "موسیقی"), ("music", "موسیقی"), "بیشتر بیشتر"])  # نمونه‌ی واقعی #۱
TIPAX = segs(["با سلام، متیپات خوش آمدید. در راستای نظارت و کفیت خدمات، تمامی مکالمات شما با همکاران ما زفت می شود.",
              "دکمه یک را فشار دهید", ("music", "موسیقی"), "سلام وقتون به خیلی خستانه باشین", "ممنون در خدمتون هستم",
              "من یک شکایتی سرس کرده بودم", "لازم بود براتون بخونم",
              "این صفاش به دست مشتری رسیده بود تحفیل شده بود ولی همچنان زمانی که ما کدره گیر رو چیک می کردیم",
              "در این خصوص تماس گرفتم که ببینم پیگیری این شکایت کجا رسیده"])  # نمونه‌ی واقعی #۳


@pytest.mark.parametrize("name,s", [("pars_ivr", PARS), ("golnoor_ivr_music", GOLNOOR), ("hold_only", HOLD_ONLY)])
def test_ivr_only_is_skipped(name, s):
    g = assess_conversation(s)
    assert not g["has_conversation"], (name, g)


@pytest.mark.parametrize("name,s", [("sales", REAL_SALES), ("ivr_then_talk", IVR_THEN_TALK),
                                    ("reception", RECEPTION), ("real_7", REAL_7),
                                    ("tipax_ivr_then_complaint", TIPAX)])
def test_real_conversations_pass(name, s):
    g = assess_conversation(s)
    assert g["has_conversation"], (name, g)


def test_music_only_and_empty():
    assert not assess_conversation(segs([("music", "موسیقی")] * 5))["has_conversation"]
    assert not assess_conversation([])["has_conversation"]


def test_pipeline_skips_llm_for_ivr(tmp_path, monkeypatch):
    import asyncio
    from app.config import Settings
    from app.db import DB
    from app.jobs import Pipeline
    from app.analysis.analyzer import Analyzer
    from app.analysis.rubric_loader import load_rubric
    from app.stt.base import Transcript
    from tests.test_core import _tone

    class STT:
        async def transcribe(self, path, language="fa"):
            return Transcript(segments=[Segment(s.start, s.end, s.text, None) for s in PARS], provider="t")

    class LLM:
        calls = 0

        async def call_tool(self, **_):
            LLM.calls += 1
            raise AssertionError("LLM must not be called for IVR")

    monkeypatch.setenv("LIVE_LLM", "0")
    s = Settings(storage_dir=str(tmp_path), min_speech_ratio=0.0)
    db = DB(":memory:")
    p = Pipeline(s, db, lambda: STT(), Analyzer(load_rubric("../rubric"), LLM(), "m"))
    wav = tmp_path / "a.wav"; _tone(wav, 40, 0.5)
    aid = db.create_analysis(unique_id="1.1", filename="f.wav", seller_ext="14", seller_name="x", direction="out",
                             call_datetime="2026-11-30T12:57:55")
    asyncio.run(p.run(aid, str(wav)))
    a = db.get(aid)
    assert a["status"] == "done" and LLM.calls == 0
    res = a["result"] if isinstance(a["result"], dict) else __import__("json").loads(a["result"])
    assert res["call_validity"]["is_analyzable"] is False and "تلفن گویا" in res["call_validity"]["reason"]
    assert {x["speaker"] for x in db.get_transcript(aid)["segments"]} <= {"ivr", "music", None}


def test_global_roles_assigned_in_one_call_and_forced_on_result(tmp_path, monkeypatch):
    """Groq بدون تفکیک گوینده: اولین صحبت‌کننده مشتری است (تماس خروجی)؛ نقش‌ها با یک فراخوانی از کل گفتگو می‌آیند."""
    import asyncio
    import json
    from app.analysis.analyzer import Analyzer
    from app.analysis.rubric_loader import load_rubric
    from app.config import Settings
    from app.db import DB
    from app.jobs import Pipeline
    from app.stt.base import Transcript
    from tests.test_core import _good, _tone

    texts = ["الو سلام وقتتون بخیر", "سلام من حیدریان هستم از فراز هنر تماس می‌گیرم",
             "بله بفرمایید", "درباره‌ی هدایای مناسبتی می‌خواستم صحبت کنم چطور می‌تونیم همکاری کنیم؟",
             "تا حالا هدیه‌ای نخریدیم", "خوشحال می‌شیم اولین تجربه‌تون با ما باشه کاتالوگ بفرستم؟"]

    class STT:
        async def transcribe(self, path, language="fa"):
            return Transcript(segments=[Segment(i * 6, i * 6 + 5, t, None) for i, t in enumerate(texts)], provider="t")

    calls = {"roles": 0, "analysis": 0}

    class LLM:
        async def call_tool(self, *, system, user, tool, model, temperature):
            if tool["name"] == "refine_turns":
                calls["roles"] += 1
                assert "خروجی" in user and "1. الو سلام" in user  # کل رونوشت و جهت تماس در یک درخواست
                roles = ["customer", "seller", "customer", "seller", "customer", "seller"]
                fixed = [t.replace("حیدریان", "حیدریان") for t in texts]
                fixed[1] = "سلام، من حیدریان هستم از فراز هنر تماس می‌گیرم."
                fixed[2] = "بله بفرمایید 99999 بیشتر"  # عدد اضافه → محافظ رد می‌کند و متن اصلی می‌ماند
                return {"turns": [{"speaker": r, "text": t} for r, t in zip(roles, fixed)]}, {"tokens_in": 1, "tokens_out": 1}
            calls["analysis"] += 1
            assert "seller:" in user and "customer:" in user  # برچسب‌های قطعیِ مرحله‌ی نقش‌دهی به مدل تحلیل می‌رسد
            g = _good(); g["participants"] = {"seller_speaker": "S2", "customer_speaker": "S1"}
            return g, {"tokens_in": 10, "tokens_out": 10}

    monkeypatch.setenv("LIVE_LLM", "0")
    s = Settings(storage_dir=str(tmp_path), min_speech_ratio=0.0)
    db = DB(":memory:")
    p = Pipeline(s, db, lambda: STT(), Analyzer(load_rubric("../rubric"), LLM(), "m"))
    wav = tmp_path / "a.wav"; _tone(wav, 40, 0.5)
    aid = db.create_analysis(unique_id="2.2", filename="f.wav", seller_ext="14", seller_name="x", direction="out",
                             call_datetime="2026-12-01T12:00:00")
    asyncio.run(p.run(aid, str(wav)))
    a = db.get(aid)
    assert a["status"] == "done", a
    assert calls == {"roles": 1, "analysis": 1}
    segs = db.get_transcript(aid)["segments"]
    assert [x["speaker"] for x in segs] == ["customer", "seller", "customer", "seller", "customer", "seller"]
    assert segs[1]["text"].startswith("سلام، من حیدریان") and segs[1]["raw_text"] == texts[1]  # ویرایش اعمال شد، اصل حفظ شد
    assert segs[2]["text"] == texts[2]  # ویرایشِ دارای عدد اضافه رد شد
    part = a["result"]["participants"] if isinstance(a["result"], dict) else json.loads(a["result"])["participants"]
    assert part["seller_speaker"] == "seller" and part["customer_speaker"] == "customer"
