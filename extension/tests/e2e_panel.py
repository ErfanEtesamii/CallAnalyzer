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
    pg.locator(".wl-sys").click(); pg.wait_for_selector(".sys-card", timeout=5000)
    check("system: three cards", pg.locator(".sys-card").count() == 3)
    pg.locator(".sys-card .btn.primary").first.click(); pg.wait_for_timeout(400)
    check("system: backup now posts", any(x[0] == "/api/v1/system/backup" for x in pg.evaluate("window.__posts||[]")))
    pg.locator(".sys-sw").click(); pg.locator(".sys-card").nth(1).locator("input").nth(0).fill("123:abc"); pg.locator(".sys-card").nth(1).locator("input").nth(1).fill("55"); pg.locator(".sys-card").nth(1).locator(".btn.primary").click(); pg.wait_for_timeout(400)
    check("system: alert save posts json", any(x[0] == "/api/v1/system/alert" and '"enabled":true' in x[1] for x in pg.evaluate("window.__posts||[]")))
    pg.locator(".sys-card").nth(2).locator("input").fill("sk-newkey-123456789"); pg.locator(".sys-card").nth(2).locator(".btn.primary").click(); pg.wait_for_timeout(400)
    check("system: key replace posts", any(x[0] == "/api/v1/system/key" for x in pg.evaluate("window.__posts||[]")))
    pg.goto(URL + "?tab=attention"); pg.wait_for_selector(".dn-wrap", timeout=8000); pg.locator(".dn-wrap .wk-toggle").click(); pg.wait_for_selector(".dn-row", timeout=4000)
    pg.locator(".dn-row .btn").click(); pg.wait_for_timeout(500)
    check("attention: undo done sends DELETE", any(x[0].startswith("DELETE /api/v1/followups/3/followup/done") for x in pg.evaluate("window.__posts||[]")))
    pg.goto(URL + "?blocked=1"); pg.wait_for_selector("#wallet:not([hidden])", timeout=8000)
    check("wallet: blocked state", pg.locator("#wallet.bad, #wallet [class*=bad], #wallet [class*=blocked]").count() > 0 or "تمام" in pg.inner_text("#wallet"))

    pg.goto(URL + "?tab=calls"); pg.wait_for_selector(".cc", timeout=8000)
    t = pg.inner_text("#view")
    check("calls: groups ordered mobile then landline", t.index("شماره‌های شخصی") < t.index("شماره‌های ثابت"))
    n_all = pg.locator(".cc").count()
    pg.locator(".cp-exts .ex", has_text="آقای سورانی").first.click(); pg.wait_for_timeout(300)
    check("calls: extension filter narrows list", 0 < pg.locator(".cc").count() < n_all)
    pg.locator(".cc").first.click(); pg.locator(".cc").nth(1).click()
    check("calls: action bar counts selection", "۲ تماس" in pg.inner_text(".cp-bar"))
    pg.locator(".cp-bar .btn.primary").click(); pg.wait_for_timeout(400)
    check("calls: enqueue sent", any(x[0] == "ENQUEUE" for x in pg.evaluate("window.__posts||[]")))
    pg.goto(URL + "?tab=calls"); pg.wait_for_selector(".cc", timeout=8000)
    check("calls: all 6 default extensions visible", pg.locator(".cp-exts .ex").count() >= 7)
    pg.locator(".cp-fld").first.click(); pg.wait_for_selector(".jc-d", timeout=3000)
    pg.locator(".jc-d:not([disabled])").nth(0).click(); pg.wait_for_timeout(250); pg.locator(".jc-d:not([disabled])").nth(2).click(); pg.wait_for_timeout(250)
    check("calls: jalali calendar range selected", pg.locator(".jc-d.s").count() == 1 and pg.locator(".jc-d.in").count() >= 1)
    pg.locator(".jc-ft .btn.primary").click(); pg.wait_for_timeout(500)
    posts = pg.evaluate("window.__posts||[]")
    check("calls: range search sent to panel", any(x[0] == "PANEL_SEARCH" and x[1] and x[2] for x in posts))
    check("calls: range label has 'تا'", " تا " in (pg.get_attribute(".cp-flds", "title") or ""))
    check("no page errors", not errs)
    b.close()
sys.exit(1 if fails else 0)
