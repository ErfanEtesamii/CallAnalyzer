"""سهم صحبت مشتری نسبت به انتظار تیپ شخصیتی DISC (محاسبه در کد، نه توسط مدل)."""
from __future__ import annotations

VALID = {"D", "I", "S", "C"}
_QUAD = {(True, False): "D", (True, True): "I", (False, True): "S", (False, False): "C"}


def _num(v):
    try:
        return max(0.0, min(10.0, float(v)))
    except (TypeError, ValueError):
        return None


def derive_disc(disc: dict | None) -> dict:
    """تیپ را در کد از دو محور pace/priority می‌سازد تا تصمیم قابل‌توضیح و ثابت باشد؛ اطمینان را با فاصله از مرز کم می‌کند."""
    d = dict(disc or {})
    pace, pri = _num(d.get("pace")), _num(d.get("priority"))
    conf = _num(d.get("confidence"))
    conf = (conf / 10 if conf is not None and conf > 1 else (conf if conf is not None else 0.0))
    if pace is None or pri is None:
        t = str(d.get("type") or "").upper()
        d["type"] = t if t in VALID else None
        d["confidence"] = round(min(conf, 0.5), 2) if d["type"] else 0.0  # بدون محور، اطمینان محدود
        return d
    d["pace"], d["priority"] = pace, pri
    d["type"] = _QUAD[(pace >= 5, pri >= 5)]
    margin = min(abs(pace - 5), abs(pri - 5))
    d["confidence"] = round(max(0.0, min(1.0, conf)) * (0.5 + 0.5 * min(1.0, margin / 3)), 2)
    # تیپ دوم: محوری که به مرز نزدیک‌تر است
    if abs(pace - 5) <= abs(pri - 5):
        sec = _QUAD[(pace < 5, pri >= 5)]
    else:
        sec = _QUAD[(pace >= 5, pri < 5)]
    d["secondary"] = sec if margin < 2 else None
    return d


def compute_talk_share(result: dict, metrics: dict | None, config: dict) -> dict:
    """خروجی همیشه یک dict است؛ available=False یعنی داده‌ی کافی نیست."""
    cfg = (config or {}).get("disc") or {}
    m = metrics or {}
    if not m.get("available"):
        return {"available": False, "reason": "تفکیک گوینده در دسترس نیست"}
    st, ct = float(m.get("seller_talk_seconds") or 0), float(m.get("customer_talk_seconds") or 0)
    basis = "seconds"
    if st + ct < float(cfg.get("min_total_talk_seconds", 45)):
        sw, cw = float(m.get("seller_words") or 0), float(m.get("customer_words") or 0)
        if sw + cw >= 60:  # زمان‌بندی ناقص ولی متن کافی
            st, ct, basis = sw, cw, "words"
        else:
            return {"available": False, "reason": "گفتگو برای محاسبه‌ی سهم صحبت بسیار کوتاه است"}
    total = st + ct
    customer = round(ct / total * 100, 1)
    out = {"available": True, "basis": basis, "customer_pct": customer, "seller_pct": round(100 - customer, 1)}
    disc = ((result.get("customer_status") or {}).get("disc")) or {}
    t = str(disc.get("type") or "").upper()
    conf = float(disc.get("confidence") or 0)
    types = cfg.get("types") or {}
    if t not in VALID or t not in types:
        out.update({"disc_type": None, "verdict": "unknown", "note": "تیپ شخصیتی مشخص نشد؛ فقط سهم صحبت نمایش داده می‌شود."})
        return out
    info = types[t]
    lo, hi = info["range"]; target = float(info["target"])
    gap = lo - customer if customer < lo else (customer - hi if customer > hi else 0.0)
    mismatch = gap > float(cfg.get("mismatch_margin_pct", 15))
    if mismatch:  # سهم صحبت با تیپ همخوان نیست؛ احتمالاً تیپ اشتباه است
        conf = conf * float(cfg.get("mismatch_conf_factor", 0.6))
    low = conf < float(cfg.get("min_confidence_for_verdict", 0.35))
    verdict = "below" if customer < lo else ("above" if customer > hi else "within")
    # موقعیت در گرادیان: کف بازه ← قرمز (۰)، سقف بازه ← سبز (۱)
    pos = 0.5 if hi == lo else max(0.0, min(1.0, (customer - lo) / (hi - lo)))
    out.update({"disc_type": t, "disc_name": info["name"], "target_pct": target, "range": [lo, hi],
                "pos": round(pos, 3), "verdict": verdict, "mismatch": mismatch,
                "low_confidence": low, "disc_confidence": round(conf, 2)})
    if low:
        out["note"] = ("سهم صحبت مشتری با تیپ تشخیص‌داده‌شده همخوان نیست؛ تشخیص تیپ کم‌اعتبار است." if mismatch
                       else "اطمینان تشخیص تیپ پایین است (مکالمه کوتاه یا نشانه‌ها کم).")
    return out
