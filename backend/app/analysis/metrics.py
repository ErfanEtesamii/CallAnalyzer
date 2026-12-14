"""متریک‌های محاسبه‌شده از ترنسکریپت diarized (راهنمای مدل، نه قضاوت)."""
from __future__ import annotations

import re

from app.stt.base import Segment
from app.stt.nonspeech import IVR, LABEL_FA, SPECIAL
from app.util import mmss


def _words(t: str) -> int:
    return len(t.split())


def _count(patterns: list[str], text: str) -> int:
    return sum(len(re.findall(re.escape(p), text)) for p in patterns)


def _norm(t: str) -> str:
    """نیم‌فاصله و فاصله‌ی اضافه یکسان می‌شود تا «می‌دونم» و «میدونم» یکی حساب شوند."""
    return re.sub(r"\s+", " ", re.sub(r"[\u064b-\u065f\u0670]", "", t).replace("\u200c", "").replace("ي", "ی").replace("ك", "ک")).strip()


def _lexicon_hits(lexicon: dict, text: str) -> list[tuple[str, str]]:
    """[(دسته, عبارت)] برای هر وقوع؛ عبارت تک‌کلمه‌ای فقط به‌صورت کلمه‌ی کامل، چندکلمه‌ای به‌صورت زیررشته."""
    t = _norm(text)
    toks = re.findall(r"[\w]+", t)
    out: list[tuple[str, str]] = []
    for cat, spec in lexicon.items():
        if not isinstance(spec, dict):
            continue
        seen: set[str] = set()
        for w in spec.get("words", []):
            nw = _norm(w)
            if not nw or nw in seen:  # املاهای هم‌ارز (نیم‌فاصله/بدون) دوبار شمرده نشود
                continue
            seen.add(nw)
            if " " in nw:
                out += [(cat, w)] * len(re.findall(re.escape(nw), t))
            else:
                out += [(cat, w)] * sum(1 for x in toks if x == nw)
    return out


_TITLES = {"آقای", "اقای", "خانم", "دکتر", "مهندس", "جناب", "استاد", "سرکار", "حاج", "حاجی", "آقا", "بانو"}


def name_tokens(name: str | list[str] | None) -> list[str]:
    """نام مشتری ← توکن‌های معنادار بدون لقب؛ جزوه می‌گوید به‌جای فامیل از لقب‌ها استفاده نشود."""
    if not name:
        return []
    raw = name if isinstance(name, list) else str(name).split()
    toks = [_norm(x) for x in raw if x]
    return [x for x in toks if len(x) >= 3 and x not in {_norm(t) for t in _TITLES}]


def compute_metrics(segments: list[Segment], seller: str | None, lex: dict, customer_name: str | list[str] | None = None) -> dict:
    segments = [s for s in segments if s.speaker not in SPECIAL]  # موسیقی/تلفن گویا گفتگوی انسانی نیست
    if not seller or not any(s.speaker for s in segments):
        return {"available": False, "reason": "تفکیک گوینده در دسترس نیست"}
    sel = [s for s in segments if s.speaker == seller]
    cus = [s for s in segments if s.speaker and s.speaker != seller]
    st = sum(s.end - s.start for s in sel)
    ct = sum(s.end - s.start for s in cus)
    segs = sorted(segments, key=lambda s: s.start)
    interrupts = 0
    for a, b in zip(segs, segs[1:]):
        if a.speaker and b.speaker and a.speaker != b.speaker and b.start < a.end - 0.2 and b.speaker == seller:
            interrupts += 1
    # طولانی‌ترین مونولوگ: segmentهای پیاپی فروشنده
    longest = cur = 0.0
    for s in segs:
        if s.speaker == seller:
            cur += s.end - s.start
            longest = max(longest, cur)
        else:
            cur = 0.0
    # تأخیر پاسخ بعد از سؤال مشتری
    lat = []
    for a, b in zip(segs, segs[1:]):
        if a.speaker and a.speaker != seller and b.speaker == seller and re.search(r"[؟?]\s*$", a.text.strip()):
            lat.append(max(0.0, b.start - a.end))
    seller_text = " ".join(s.text for s in sel)
    wpm = _words(seller_text) / (st / 60) if st > 1 else None
    price = next((s.start for s in segs if s.speaker == seller and re.search(r"قیمت|تومان|هزینه|ریال", s.text)), None)
    cus_text = " ".join(sg.text for sg in cus)
    cues = {}
    for cat, ws in (lex.get("customer_cues") or {}).items():
        if isinstance(ws, list):
            cues[cat] = len(_lexicon_hits({cat: {"words": ws}}, cus_text))
    cues["digits"] = len(re.findall(r"[0-9۰-۹]+", cus_text))
    cues["customer_words"] = _words(cus_text)
    ntoks = name_tokens(customer_name)
    name_times, name_cnt = [], None
    if ntoks:
        name_cnt = 0
        for sg in sel:
            nt = _norm(sg.text)
            k = sum(len(re.findall(r"(?<![\w])" + re.escape(x) + r"(?![\w])", nt)) for x in ntoks)
            if k:
                name_cnt += k
                name_times.append(round(sg.start, 1))
    neg_lex = lex.get("negative_lexicon", {})
    neg_found: dict[tuple[str, str], dict] = {}
    for sg in sel:
        for cat, w in _lexicon_hits(neg_lex, sg.text):
            e = neg_found.setdefault((cat, w), {"word": w, "category": cat, "label": neg_lex[cat].get("label", cat), "count": 0, "times": []})
            e["count"] += 1
            e["times"].append(round(sg.start, 1))
    neg_total = sum(e["count"] for e in neg_found.values())
    return {
        "available": True,
        "talk_ratio_seller_vs_customer": round(st / ct, 2) if ct > 0 else None,
        "seller_talk_seconds": round(st, 1), "customer_talk_seconds": round(ct, 1),
        "seller_words": _words(seller_text), "customer_words": _words(" ".join(s.text for s in cus)),
        "interruption_count_seller_over_customer": interrupts,
        "longest_seller_monologue_seconds": round(longest, 1),
        "avg_response_latency_after_customer_question": round(sum(lat) / len(lat), 2) if lat else None,
        "speech_rate_wpm_seller": round(wpm) if wpm else None,
        "customer_cues": cues,
        "negative_word_count": neg_total,
        "negative_words_found": sorted(neg_found.values(), key=lambda e: (-e["count"], e["word"])),
        "name_usage_times": name_times, "customer_name_used": " ".join(ntoks) or None,
        "hedging_word_count": _count(lex.get("hedging_words", []), seller_text),
        "invite_no_question_count": _count(lex.get("invite_no_patterns", []), seller_text),
        "name_usage_count": name_cnt,
        "seconds_until_greeting_intro_complete": round(sel[0].end, 1) if sel else None,
        "price_first_mentioned_at": mmss(price) if price is not None else None,
    }


def format_transcript(segments: list[Segment], roles: dict[str, str] | None = None) -> str:
    roles = roles or {}
    out = []
    for s in segments:
        if s.speaker in SPECIAL:  # مثل چت: «(موسیقی)» و «(تلفن گویا: متن پیام)»
            tag = LABEL_FA[s.speaker]
            out.append(f"[{mmss(s.start)}] ({tag}: {s.text})" if s.speaker == IVR else f"[{mmss(s.start)}] ({tag})")
            continue
        who = roles.get(s.speaker or "", s.speaker or "گوینده")
        out.append(f"[{mmss(s.start)}] {who}: {s.text}")
    return "\n".join(out)
