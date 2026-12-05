"""مدیریت سیستم: پشتیبان‌گیری از دیتابیس، هشدار اعتبار در تلگرام و تعویض کلید API بدون ویرایش دستی .env."""
from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path

KEEP_BACKUPS = 14
ALERT_REPEAT_S = 12 * 3600


def runtime_path(storage: Path) -> Path:
    return storage / "runtime.json"


def load_runtime(storage: Path) -> dict:
    try:
        return json.loads(runtime_path(storage).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_runtime(storage: Path, data: dict) -> None:
    p = runtime_path(storage); tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def hint(secret: str | None) -> str:
    return ("…" + secret[-4:]) if secret and len(secret) >= 8 else ("تنظیم‌شده" if secret else "")


def backup_dir(storage: Path) -> Path:
    d = storage.parent / "backups"; d.mkdir(parents=True, exist_ok=True)
    return d


def run_backup(conn: sqlite3.Connection, bdir: Path, keep: int = KEEP_BACKUPS) -> dict:
    """نسخه‌ی سازگار از دیتابیس زنده (API پشتیبان‌گیری sqlite، بدون قفل‌کردن برنامه) و نگه‌داشتن آخرین نسخه‌ها."""
    name = time.strftime("callanalyzer-%Y%m%d-%H%M%S.db")
    dest = bdir / name; tmp = bdir / (name + ".part")
    out = sqlite3.connect(tmp)
    try:
        conn.backup(out)
    finally:
        out.close()
    tmp.replace(dest)
    for old in sorted(bdir.glob("callanalyzer-*.db"))[:-keep]:
        old.unlink(missing_ok=True)
    return {"name": name, "size": dest.stat().st_size, "at": dest.stat().st_mtime}


def list_backups(bdir: Path) -> list[dict]:
    items = [{"name": p.name, "size": p.stat().st_size, "at": p.stat().st_mtime} for p in bdir.glob("callanalyzer-*.db")]
    return sorted(items, key=lambda x: -x["at"])


async def send_telegram(token: str, chat_id: str, text: str, *, transport=None) -> tuple[bool, str]:
    import httpx
    try:
        async with httpx.AsyncClient(timeout=15, transport=transport) as c:
            r = await c.post(f"https://api.telegram.org/bot{token}/sendMessage", json={"chat_id": chat_id, "text": text})
        if r.status_code == 200 and r.json().get("ok"):
            return True, ""
        return False, (r.json().get("description") if r.headers.get("content-type", "").startswith("application/json") else f"HTTP {r.status_code}") or f"HTTP {r.status_code}"
    except Exception as e:  # noqa: BLE001
        return False, f"اتصال به تلگرام ممکن نشد ({type(e).__name__})"


def should_alert(rt: dict, balance: float | None, blocked: bool, now: float) -> bool:
    a = rt.get("alert") or {}
    if not (a.get("enabled") and a.get("token") and a.get("chat_id")):
        return False
    low = blocked or (balance is not None and balance < float(a.get("threshold") or 1.0))
    st = rt.setdefault("alert_state", {})
    if not low:
        st["last"] = 0
        return False
    return now - float(st.get("last") or 0) >= ALERT_REPEAT_S


def alert_text(balance: float | None, blocked: bool) -> str:
    if blocked:
        return "🔴 اعتبار سرویس API تمام شده است و تحلیل تماس‌ها متوقف است. لطفاً شارژ کنید و سقف کلید را بالا ببرید."
    return f"🟡 اعتبار سرویس API رو به اتمام است: حدود ${balance:.2f} باقی مانده."
