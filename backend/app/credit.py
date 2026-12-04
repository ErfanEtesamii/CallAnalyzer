"""ردگیری اعتبار سرویس مدل (گپ‌جی‌پی‌تی): خطای سهمیه را از پاسخ می‌خواند، تا شارژ دوباره، کار تازه را زودتر و بدون خرج رونویسی رد می‌کند."""
from __future__ import annotations

import re
import time

_QUOTA = re.compile(r"quota|insufficient|balance|اعتبار", re.I)
_REMAIN = re.compile(r"remaining[^$＄0-9]*[＄$]\s*([0-9]*\.?[0-9]+)", re.I)


class CreditTracker:
    def __init__(self) -> None:
        self.blocked_at: float | None = None
        self.remaining: float | None = None
        self.message: str = ""

    def note_error(self, status: int, text: str) -> bool:
        """اگر پاسخ خطا از نوع سهمیه/اعتبار بود، ثبت می‌شود و True برمی‌گردد."""
        if status not in (402, 403, 429) or not _QUOTA.search(text or ""):
            return False
        self.blocked_at, self.message = time.time(), (text or "")[:200]
        m = _REMAIN.search(text or "")
        self.remaining = float(m.group(1)) if m else None
        return True

    def note_ok(self) -> None:
        self.blocked_at = None

    @property
    def blocked(self) -> bool:
        return self.blocked_at is not None

    def state(self) -> dict:
        return {"blocked": self.blocked, "blocked_at": self.blocked_at, "remaining_usd": self.remaining}


CREDIT = CreditTracker()


_cache: dict = {"t": 0.0, "v": None}


async def fetch_balance(base_url: str, api_key: str, *, transport=None, ttl: float = 15.0) -> dict | None:
    """موجودی کیف پول از API سازگار با OpenAI/New-API: remaining = hard_limit_usd - total_usage/100 (total_usage بر حسب سنت). خطا → None."""
    import httpx
    if not api_key or not base_url:
        return None
    if _cache["v"] is not None and time.time() - _cache["t"] < ttl:
        return _cache["v"]
    base = base_url.rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=8, transport=transport) as c:
            h = {"Authorization": "Bearer " + api_key}
            sub = (await c.get(base + "/dashboard/billing/subscription", headers=h)).json()
            use = (await c.get(base + "/dashboard/billing/usage", headers=h)).json()
        limit, used = float(sub["hard_limit_usd"]), float(use["total_usage"]) / 100
    except Exception:  # noqa: BLE001
        return None
    v = {"limit_usd": round(limit, 6), "used_usd": round(used, 6), "balance_usd": round(limit - used, 6)}
    _cache.update(t=time.time(), v=v)
    return v
