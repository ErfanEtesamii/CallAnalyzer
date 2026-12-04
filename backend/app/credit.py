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
