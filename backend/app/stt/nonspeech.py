"""بخش‌های غیرگفتاری: موسیقی (انتظار/پس‌زمینه) و تلفن گویا (پیام ضبط‌شده/منوی صوتی).
این بخش‌ها نه کارشناس‌اند نه مشتری؛ در چت به‌صورت «(موسیقی)» و «(تلفن گویا)» نمایش داده می‌شوند و در متریک‌ها نمی‌آیند."""
from __future__ import annotations

import re

MUSIC, IVR = "music", "ivr"
SPECIAL = frozenset({MUSIC, IVR})
LABEL_FA = {MUSIC: "موسیقی", IVR: "تلفن گویا"}

_NOTE = re.compile(r"[♪♫🎵🎶]")
_ONLY_SYMBOLS = re.compile(r"[\s\-–—_.…*#\[\]()♪♫🎵🎶]*")
_MUSIC_WORD = re.compile(r"^\W*(موسیقی|music|آهنگ)\W*$", re.I)
# توهم‌های رایج Whisper روی موسیقی/سکوت
_HALLUCINATION = re.compile(r"زیرنویس|تماشا کردید|ترجمه (شده )?توسط|Subtitles? by|Amara\.org|اشتراک.*کانال", re.I)
_IVR = re.compile(
    r"(عدد|شماره|کلید)\s*\S*\s*(را\s*)?(فشار|بزنید|وارد)|فشار\s*دهید|"
    r"مشترک.{0,25}(در دسترس|پاسخگو|خاموش)|"
    r"پس از (صدای )?بوق|پیام (خود|تان)? ?را (بعد|پس)|"
    r"(تماس|مکالمه) شما.{0,30}(انتظار|ضبط)|لطفاً? (چند لحظه )?(منتظر|پشت خط)|"
    r"در حال برقراری ارتباط|شماره داخلی.{0,20}(را )?(وارد|بگیرید)|"
    r"به (مجموعه|شرکت|سازمان).{0,40}خوش ?آمدید",
)


def is_music(seg: dict) -> bool:
    """seg: دیکشنری segment ورژن verbose_json (text, no_speech_prob, avg_logprob)."""
    txt = str(seg.get("text", "")).strip()
    if not txt or _NOTE.search(txt) or _ONLY_SYMBOLS.fullmatch(txt) or _MUSIC_WORD.match(txt) or _HALLUCINATION.search(txt):
        return True
    return float(seg.get("no_speech_prob") or 0) >= 0.6 and float(seg.get("avg_logprob") or 0) < -0.7


def looks_ivr(text: str) -> bool:
    return bool(_IVR.search(text or ""))


# ---------------------------------------------------------------------------
# دروازه‌ی پیش از تحلیل: آیا اصلاً مکالمه‌ی انسانی وجود دارد؟ (بدون مصرف توکن)
# ---------------------------------------------------------------------------
# الگوهای پیام ضبط‌شده (با املای رایج خروجی Whisper: «می باشد»، «فرمائید»، «سپاس گذاریم»، «شمارگیری»)
_IVR_STRONG = re.compile(
    r"(عدد|کلید|شماره)\s*(یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|صفر|[0-9۰-۹])\b|"
    r"(داخلی|شماره)\s*(ی\s*)?(مورد\s*نظر|مربوطه)|"
    r"شمار[هۀ]?\s*گیری|شمارگیری|"
    r"از\s*تماس\s*(شما|تان|ت)\s*.{0,40}(متشکر|سپاس|ممنون)|"
    r"صف\s*(ه\s*)?انتظار|نفر\s*(اول|دوم|سوم|چهارم|پنجم|[0-9۰-۹]+)\s*(ام)?\s*(صف|صفحه)|"
    r"(ساعت|ساعات)\s*(ی\s*)?(کاری|کار)\s*(شرکت|مجموعه|ما)?|"
    r"(تماس|ارتباط)\s*حاصل\s*(فرما|نما)|"
    r"خواهشمند\s*است|به\s*اطلاع\s*(می\s*‌?\s*)?رسا|"
    r"(کلیه|تمامی)\s*(ی\s*)?(کارشناسان|اپراتورها|همکاران).{0,30}(مشغول|پاسخگو)|"
    r"(جهت|برای)\s*(ارتباط|صحبت)\s*با\s*(اپراتور|واحد|امور|بخش)|"
    r"(مکالمات?|تماس)\s*(شما|ها)?\s*.{0,20}ضبط\s*(می|خواهد)|"
    r"شماره\s*(ی\s*)?(گرفته|مورد)\s*.{0,15}(صحیح|نادرست|اشتباه)|مشترک\s*گرامی"
)
# نشانه‌های رسمیِ متن ضبط‌شده (هرکدام به‌تنهایی کافی نیست)
_IVR_WEAK = re.compile(r"می\s*‌?\s*باشد|فرمائید|فرمایید|فرماید|گرامی|محترم|سپاس\s*گ[ذز]ار|واحد|اپراتور|امور\s*مشتریان|"
                       r"پیگیری|آگاهی\s*از|نمابر|فکس|وب\s*سایت|سایت")
# نشانه‌های گفتگوی زنده‌ی انسانی
_HUMAN = re.compile(r"(^|\s)(الو|الو؟|بله|آره|نه|باشه|مرسی|ممنونم|خواهش\s*می‌?\s*کنم|قربان|قربونت|خوبی|خوبید|خوبین|"
                    r"چطوری|چطورید|بفرمایید|ببخشید|عزیزم|حتماً?|اوکی|چشم)(\s|$|[؟?،.!])")
_FA_WORD = re.compile(r"[؀-ۿ]{2,}")


def _fa_words(t: str) -> int:
    return len(_FA_WORD.findall(t or ""))


def _segment_kind(text: str, speaker: str | None) -> str:
    """music | ivr | junk | human برای یک قطعه."""
    t = (text or "").strip()
    if speaker == MUSIC or (t and all(w in {"موسیقی", "music", "آهنگ"} for w in re.findall(r"\w+", t))):
        return MUSIC
    if speaker == IVR or _IVR.search(t) or _IVR_STRONG.search(t):
        return IVR
    if _fa_words(t) < 1 or _HALLUCINATION.search(t):
        return "junk"
    if len(_IVR_WEAK.findall(t)) >= 2 and not _HUMAN.search(t):
        return IVR
    return "human"


def assess_conversation(segments, duration: float = 0.0, *, min_human_words: int = 12) -> dict:
    """تصمیم «مکالمه‌ی انسانی دارد یا نه» پیش از ارسال به مدل زبانی.
    segments: اشیایی با text/speaker/start/end. خروجی: {has_conversation, reason, kinds, human_words, ivr_ratio}."""
    kinds = [_segment_kind(s.text, s.speaker) for s in segments]
    # قطعه‌ی کوتاهِ بی‌نشانه که بین دو قطعه‌ی گویا افتاده (مثل «و واحد») هم جزو پیام ضبط‌شده است
    for i, k in enumerate(kinds):
        if k == "human" and _fa_words(segments[i].text) <= 4 and not _HUMAN.search(segments[i].text or ""):
            prev = next((kinds[j] for j in range(i - 1, -1, -1) if kinds[j] != "junk"), None)
            nxt = next((kinds[j] for j in range(i + 1, len(kinds)) if kinds[j] != "junk"), None)
            if prev in SPECIAL and (nxt in SPECIAL or nxt is None):
                kinds[i] = IVR
    human = [s for s, k in zip(segments, kinds) if k == "human"]
    human_words = sum(_fa_words(s.text) for s in human)
    markers = sum(1 for s in human if _HUMAN.search(s.text or ""))
    dur = lambda ss: sum(max(0.0, (s.end or 0) - (s.start or 0)) for s in ss)  # noqa: E731
    special_time = dur([s for s, k in zip(segments, kinds) if k in SPECIAL])
    total_time = dur(segments) or 1.0
    ivr_ratio = special_time / total_time
    stats = {"kinds": kinds, "human_words": human_words, "human_markers": markers, "ivr_ratio": round(ivr_ratio, 2)}
    has_ivr, has_music = IVR in kinds, MUSIC in kinds
    what = "تلفن گویا و موسیقی انتظار" if has_ivr and has_music else "تلفن گویا" if has_ivr else "موسیقی انتظار" if has_music else "گفتار"
    if human_words < min_human_words:
        return {**stats, "has_conversation": False,
                "reason": f"مکالمه‌ی انسانی پیدا نشد (فقط {what}؛ {human_words} کلمه‌ی گفتار انسانی)."}
    if (has_ivr or has_music) and ivr_ratio >= 0.75 and human_words < 40 and markers == 0:
        return {**stats, "has_conversation": False,
                "reason": f"بیشتر تماس {what} بود و گفتگوی واقعی شکل نگرفت."}
    return {**stats, "has_conversation": True, "reason": ""}
