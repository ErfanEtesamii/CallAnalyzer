"""پیشرفت تحلیل: LLM در حین دریافت پاسخ (stream) تعداد نویسه را به این callback (مخصوص همان تسک) می‌دهد."""
from __future__ import annotations

from contextvars import ContextVar

progress_cb: ContextVar = ContextVar("progress_cb", default=None)
