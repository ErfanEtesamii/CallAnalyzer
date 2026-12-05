"""آزمون e2e قابلیت‌های جدید پنل با سرور ساختگی (dev/preview.html): کیف پول، توجه/پیگیری، گزارش مدیر، ویرایش جمله و گزینش گروهی.
اجرا: python3 tests/e2e_panel.py — خروجی غیرصفر یعنی شکست."""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

EXT = Path(__file__).resolve().parent.parent
URL = (EXT / "dev" / "preview.html").as_uri()
fails = []


def check(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond:
        fails.append(name)


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pg = b.new_page(viewport={"width": 400, "height": 800})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    pg.goto(URL + "?tab=attention"); pg.wait_for_selector(".fcard", timeout=8000)
    check("attention: follow-up card", pg.locator(".fcard:not(.errc)").count() == 2)
    check("attention: tiles show 4", pg.locator(".stat").count() == 4)
    pg.locator(".fcard:not(.errc) .btn.primary").first.click(); pg.wait_for_timeout(600)
    check("attention: short error cards", pg.locator(".fg-row").count() == 2 and "pre-consume" not in pg.inner_text("#view"))
    pg.locator(".stat.rose").click(); pg.wait_for_timeout(300)
    check("attention: tile filters to objections only", pg.locator(".fcard").count() == 1 and "اعتراض‌های بی‌پاسخ" in pg.inner_text("#view") and "پیگیری‌های باز" not in pg.inner_text("#view"))
    pg.locator(".stat.rose").click(); pg.wait_for_timeout(300)
    check("attention: second click clears filter", pg.locator(".fg-row").count() == 2 and pg.locator(".fcard").count() == 1)
    check("attention: mark-done posts", any("/followups/" in x[0] and x[0].endswith("/done") for x in pg.evaluate("window.__posts||[]")))
    check("attention: card removed", pg.locator(".fcard:not(.errc)").count() == 1)

    pg.goto(URL + "?tab=compare"); pg.wait_for_selector(".wk-toggle", timeout=8000)
    check("weekly: cards hidden by default", not pg.locator(".wk-card").first.is_visible())
    pg.locator(".wk-toggle").click()
    check("weekly: seller cards", pg.locator(".wk-card:visible").count() == 2)
    check("weekly: repeated weakness shown", "نقطه‌ضعف تکراری" in pg.inner_text(".weekly"))
    pg.locator(".weekly .stat").first.click(); pg.wait_for_timeout(300)
    check("weekly: tile shows per-seller breakdown", pg.locator(".weekly .sd-row").count() == 2)
    check("weekly: word button", pg.locator(".weekly .btn.primary").count() == 1)

    pg.goto(URL + "?tab=queue"); pg.wait_for_selector(".stat", timeout=8000)
    check("queue: 3 tiles", pg.locator(".stat").count() == 3)
    pg.locator(".stat.red").click(); pg.wait_for_timeout(300)
    check("queue: error tile filters", pg.locator(".qcard.ok").count() == 0 and pg.locator(".qcard.err").count() >= 1)
    pg.goto(URL + "?tab=history"); pg.wait_for_selector(".stat", timeout=8000); pg.locator(".stat").nth(2).click(); pg.wait_for_timeout(300)
    check("history: best tile lists calls", pg.locator(".sd-row").count() >= 1)

    pg.goto(URL); pg.wait_for_selector("#wallet:not([hidden])", timeout=8000)
    pg.locator("#wallet").click(); pg.wait_for_timeout(300)
    wt = pg.inner_text("#wallet")
    check("wallet: real cost shown", "هر تماس" in wt)
    check("wallet: remaining uses real cost", "۷۳۷" in wt)

    pg.locator(".wl-refresh").click(); pg.wait_for_timeout(400)
    check("wallet: refresh button redraws", pg.locator("#wallet:not([hidden])").count() == 1 and "حساب API" in pg.inner_text("#wallet"))
    pg.goto(URL + "?blocked=1"); pg.wait_for_selector("#wallet:not([hidden])", timeout=8000)
    check("wallet: blocked state", pg.locator("#wallet.bad, #wallet [class*=bad], #wallet [class*=blocked]").count() > 0 or "تمام" in pg.inner_text("#wallet"))

    check("no page errors", not errs)
    b.close()
sys.exit(1 if fails else 0)
