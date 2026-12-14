"""سهم صحبت مشتری نسبت به انتظار تیپ شخصیتی DISC (محاسبه در کد، نه توسط مدل)."""
from __future__ import annotations

VALID = {"D", "I", "S", "C"}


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
    if t not in VALID or t not in types or conf < float(cfg.get("min_confidence_for_verdict", 0.35)):
        out.update({"disc_type": t if t in VALID else None, "verdict": "unknown",
                    "note": "تیپ شخصیتی با اطمینان کافی تشخیص داده نشد؛ فقط سهم صحبت نمایش داده می‌شود."})
        return out
    info = types[t]
    lo, hi = info["range"]; target = float(info["target"])
    ratio = customer / target if target else 1.0
    verdict = "below" if customer < lo else ("above" if customer > hi else "within")
    out.update({"disc_type": t, "disc_name": info["name"], "target_pct": target, "range": [lo, hi],
                "ratio": round(ratio, 2), "verdict": verdict, "disc_confidence": round(conf, 2)})
    return out
