"""پیگیری‌های باز، گزارش هفتگی مدیر و خروجی Word (فونت B Nazanin، راست‌به‌چپ)."""
from __future__ import annotations

import io
import json
import time
from collections import Counter, defaultdict
from statistics import mean

HEAD_KEYS = ("title", "criterion", "criterion_name", "area", "name", "topic", "issue", "focus", "heading", "عنوان")
SKIP = {"id", "priority", "rank", "score", "criterion_id"}


def flat(x) -> str:
    """رشته یا شیء/لیست مدل → یک متن خوانا."""
    if x is None:
        return ""
    if isinstance(x, str):
        return x.strip()
    if isinstance(x, list):
        return " ؛ ".join(t for t in (flat(i) for i in x) if t)
    if isinstance(x, dict):
        return " — ".join(t for k, v in x.items() if k not in SKIP and (t := flat(v)))
    return str(x)


def _rows(db, since: float | None = None, limit: int = 400) -> list[dict]:
    q = ("SELECT a.id,a.unique_id,a.seller_ext,a.seller_name,a.dst_masked,a.call_datetime,a.created_at,r.result_json,r.overall_score,r.grade "
         "FROM analyses a JOIN results r ON r.analysis_id=a.id WHERE a.status='done'")
    args: list = []
    if since is not None:
        q += " AND a.created_at>=?"; args.append(since)
    q += " ORDER BY a.created_at DESC LIMIT ?"; args.append(limit)
    out = []
    for r in db.q(q, tuple(args)):
        try:
            r["result"] = json.loads(r["result_json"])
        except (TypeError, ValueError):
            continue
        out.append(r)
    return out


def followups(db, days: int = 30, done_only: bool = False) -> dict:
    now = time.time()
    done = {(r["analysis_id"], r["kind"]) for r in db.q("SELECT analysis_id,kind FROM followup_state")}
    fu, ob = [], []
    for r in _rows(db, now - days * 86400):
        res = r["result"]
        base = {"id": r["id"], "unique_id": r["unique_id"], "seller_ext": r["seller_ext"], "seller_name": r["seller_name"],
                "dst_masked": r["dst_masked"], "call_datetime": r["call_datetime"], "age_days": round((now - (r["created_at"] or now)) / 86400, 1),
                "stage": (res.get("customer_status") or {}).get("stage")}
        if (res.get("customer_status") or {}).get("stage") in {"no_conversation", "not_target"}:
            continue
        nb, li = res.get("next_best_action") or {}, res.get("lead_info") or {}
        when = flat(nb.get("suggested_followup")) or flat(li.get("followup_datetime"))
        what = flat(nb.get("recommendation")) or flat(li.get("agreed_next_step"))
        isdone = lambda k: ((r["id"], k) in done) == done_only  # noqa: E731
        if (when or what) and isdone("followup"):
            fu.append({**base, "kind": "followup", "when": when, "what": what})
        for i, o in enumerate((res.get("customer_status") or {}).get("objections") or []):
            if isinstance(o, dict) and o.get("handled") is False and isdone(f"obj{i}"):
                ob.append({**base, "kind": f"obj{i}", "type": flat(o.get("type")), "quote": flat(o.get("quote")), "timestamp": flat(o.get("timestamp"))})
    return {"followups": fu, "objections": ob}


def weekly(db, days: int = 7) -> dict:
    now = time.time()
    cur = _rows(db, now - days * 86400)
    prev = [r for r in _rows(db, now - 2 * days * 86400) if r["created_at"] < now - days * 86400]
    def avg(rows):
        s = [r["overall_score"] for r in rows if r["overall_score"] is not None]
        return round(mean(s), 1) if s else None
    by = defaultdict(list); pby = defaultdict(list)
    for r in cur: by[r["seller_ext"] or "?"].append(r)
    for r in prev: pby[r["seller_ext"] or "?"].append(r)
    sellers = []
    for ext, rows in by.items():
        crit_scores: dict[str, list[float]] = defaultdict(list); weak = Counter(); names = {}
        coaching = Counter()
        for r in rows:
            for c in r["result"].get("criteria") or []:
                if c.get("applicable") and c.get("score") is not None:
                    names[c["id"]] = c.get("name") or c["id"]; crit_scores[c["id"]].append(c["score"])
                    if c["score"] <= 6: weak[c["id"]] += 1
            for t in ((r["result"].get("coaching") or {}).get("top_3_improvements") or [])[:3]:
                if isinstance(t, dict):
                    ttl = names.get(t.get("criterion") or t.get("criterion_id") or "") or ""
                    body = flat({k: v for k, v in t.items() if k not in {"criterion", "criterion_id"}})
                else:
                    ttl, body = "", flat(t)
                if body:
                    body = body if len(body) <= 170 else body[:167].rsplit(" ", 1)[0] + "…"
                    coaching[(ttl, body)] += 1
        ca = sorted(((names[k], round(mean(v), 1)) for k, v in crit_scores.items()), key=lambda x: x[1])
        a, pa = avg(rows), avg(pby.get(ext, []))
        scored = [r for r in rows if r["overall_score"] is not None]
        sellers.append({
            "ext": ext, "name": next((r["seller_name"] for r in rows if r["seller_name"]), None) or f"داخلی {ext}", "calls": len(rows),
            "avg": a, "prev_avg": pa, "delta": round(a - pa, 1) if a is not None and pa is not None else None,
            "best": max(scored, key=lambda r: r["overall_score"])["overall_score"] if scored else None,
            "worst": min(scored, key=lambda r: r["overall_score"])["overall_score"] if scored else None,
            "weakest": ca[:3], "strongest": ca[-2:][::-1] if len(ca) > 3 else [],
            "repeated_weak": [(names[k], n) for k, n in weak.most_common(3) if n >= 2],
            "coaching": [{"t": t, "d": d} for (t, d), _ in coaching.most_common(3)],
        })
    sellers.sort(key=lambda s: -(s["avg"] or 0))
    return {"days": days, "calls": len(cur), "avg": avg(cur), "prev_avg": avg(prev), "sellers": sellers,
            "generated_at": time.strftime("%Y-%m-%d %H:%M")}


FONT = "B Nazanin"


def _fonts(run, size=None, bold=None, color=None):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Pt, RGBColor
    rpr = run._r.get_or_add_rPr()
    f = rpr.find(qn("w:rFonts"))
    if f is None:
        f = OxmlElement("w:rFonts"); rpr.append(f)
    for a in ("ascii", "hAnsi", "cs", "eastAsia"):
        f.set(qn("w:" + a), FONT)
    rpr.append(OxmlElement("w:rtl"))
    if size: run.font.size = Pt(size)
    if bold is not None: run.font.bold = bold
    if color: run.font.color.rgb = RGBColor.from_string(color)


def _para(doc, text, size=12, bold=False, color=None, align=None, space=4):
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.shared import Pt
    p = doc.add_paragraph(); p._p.get_or_add_pPr().append(OxmlElement("w:bidi"))
    p.alignment = align if align is not None else WD_ALIGN_PARAGRAPH.LEFT  # در بند راست‌به‌چپ، «left» یعنی ابتدای خط (سمت راست)
    p.paragraph_format.space_after = Pt(space)
    _fonts(p.add_run(text), size, bold, color)
    return p


def jalali(y: int, m: int, d: int) -> tuple[int, int, int]:
    g_d = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    gy2 = y + 1 if m > 2 else y
    days = 355666 + 365 * y + (gy2 + 3) // 4 - (gy2 + 99) // 100 + (gy2 + 399) // 400 + d + g_d[m - 1]
    jy = -1595 + 33 * (days // 12053); days %= 12053
    jy += 4 * (days // 1461); days %= 1461
    if days > 365:
        jy += (days - 1) // 365; days = (days - 1) % 365
    jm, jd = (1 + days // 31, 1 + days % 31) if days < 186 else (7 + (days - 186) // 30, 1 + (days - 186) % 30)
    return jy, jm, jd


def _fa(n) -> str:
    return "—" if n is None else str(n).translate(str.maketrans("0123456789.", "۰۱۲۳۴۵۶۷۸۹٫"))


def build_docx(rep: dict) -> bytes:
    from docx import Document
    from docx.oxml import OxmlElement
    from docx.shared import Cm
    d = Document()
    for s in d.sections:
        s.left_margin = s.right_margin = Cm(2); s.top_margin = s.bottom_margin = Cm(2)
    st = d.styles["Normal"]; st.font.name = FONT
    _para(d, "گزارش هفتگی عملکرد فروش", 22, True, "101D38")
    gdate = rep["generated_at"].split()[0].split("-")
    jy, jm, jd = jalali(int(gdate[0]), int(gdate[1]), int(gdate[2]))
    _para(d, f"بازه‌ی {_fa(rep['days'])} روز اخیر — تهیه‌شده در {_fa(f'{jy}/{jm:02d}/{jd:02d}')}", 11, color="666666", space=10)
    delta = None if rep["avg"] is None or rep["prev_avg"] is None else round(rep["avg"] - rep["prev_avg"], 1)
    _para(d, f"تعداد تماس تحلیل‌شده: {_fa(rep['calls'])}    میانگین امتیاز: {_fa(rep['avg'])}" + (f"    تغییر نسبت به بازه‌ی قبل: {_fa(delta)}" if delta is not None else ""), 13, True, space=10)
    if not rep["sellers"]:
        _para(d, "در این بازه تماس تحلیل‌شده‌ای ثبت نشده است.", 12)
    else:
        t = d.add_table(rows=1, cols=5); t.style = "Table Grid"
        t._tbl.tblPr.append(OxmlElement("w:bidiVisual"))
        for c, h in zip(t.rows[0].cells, ["کارشناس", "تماس", "میانگین", "تغییر", "بهترین / ضعیف‌ترین"]):
            c.text = ""; _fonts(c.paragraphs[0].add_run(h), 12, True)
        for s in rep["sellers"]:
            cells = t.add_row().cells
            vals = [s["name"], _fa(s["calls"]), _fa(s["avg"]), _fa(s["delta"]) if s["delta"] is not None else "—", f"{_fa(s['best'])} / {_fa(s['worst'])}"]
            for c, v in zip(cells, vals):
                c.text = ""; _fonts(c.paragraphs[0].add_run(v), 12)
        for s in rep["sellers"]:
            _para(d, "", 6)
            _para(d, f"{s['name']} (داخلی {s['ext']})", 15, True, "0A6F63", space=2)
            if s["weakest"]:
                _para(d, "ضعیف‌ترین معیارها: " + "؛ ".join(f"{n} ({_fa(v)})" for n, v in s["weakest"]), 12)
            if s["strongest"]:
                _para(d, "قوی‌ترین معیارها: " + "؛ ".join(f"{n} ({_fa(v)})" for n, v in s["strongest"]), 12)
            if s["repeated_weak"]:
                _para(d, "نقطه‌ضعف تکراری: " + "؛ ".join(f"{n} ({_fa(c)} تماس)" for n, c in s["repeated_weak"]), 12, color="B83A35")
            for i, t_ in enumerate(s["coaching"], 1):
                _para(d, f"{_fa(i)}. " + (t_["t"] + ": " if t_["t"] else "") + t_["d"], 12)
    buf = io.BytesIO(); d.save(buf)
    return buf.getvalue()
