/* منطق خالص «انتخاب تماس»: روز تهران، دسته‌بندی شماره (شخصی/ثابت)، فهرست تماس‌های قابل‌تحلیل. هم در مرورگر و هم در Node. */
(function (root) {
  const TZ = 'Asia/Tehran';
  const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
  const digits = (s) => String(s ?? '').replace(/[۰-۹٠-٩]/g, (c) => { const i = FA.indexOf(c); return String(i >= 0 ? i : AR.indexOf(c)); });
  /* نام پیش‌فرض داخلی‌ها؛ نام‌های تنظیم‌شده‌ی کاربر (محلی یا سرور) اولویت دارند. */
  const DEFAULT_EXTS = { 13: 'آقای سورانی', 14: 'خانم حیدریان', 18: 'خانم حیدری', 25: 'شعبه تهران', 33: 'خانم خسروی', 44: 'انبار' };

  const tsOf = (uid) => { const n = parseFloat(String(uid).split('.')[0]); return Number.isFinite(n) && n > 1e9 ? n : null; };
  const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
  const dayKey = (ts) => fmtDay.format(new Date(ts * 1000));
  const fmtClock = new Intl.DateTimeFormat('fa-IR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });
  const clock = (ts) => fmtClock.format(new Date(ts * 1000));
  const fmtJ = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
  const fmtJs = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: TZ, day: 'numeric', month: 'short' });
  const noon = (key) => new Date(key + 'T12:00:00+03:30');
  const dayLabel = (key) => fmtJ.format(noon(key));
  const dayShort = (key) => fmtJs.format(noon(key));
  /** روز میلادی (YYYY-MM-DD) ← «1405/09/14» با ارقام لاتین (فرمت ستون تاریخ پنل) */
  const fmtJp = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' });
  const jalaliStr = (key) => { const p = {}; fmtJp.formatToParts(noon(key)).forEach((x) => { p[x.type] = x.value; }); return `${p.year}/${String(p.month).padStart(2, '0')}/${String(p.day).padStart(2, '0')}`; };
  /** تاریخ شمسی ← روز میلادی (YYYY-MM-DD) */
  function j2g(jy, jm, jd) {
    jy += 1595; let days = -355668 + 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
    let gy = 400 * Math.floor(days / 146097); days %= 146097;
    if (days > 36524) { gy += 100 * Math.floor(--days / 36524); days %= 36524; if (days >= 365) days++; }
    gy += 4 * Math.floor(days / 1461); days %= 1461;
    if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
    let gd = days + 1; const sal = [0, 31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; let gm = 0;
    for (gm = 0; gm < 13 && gd > sal[gm]; gm++) gd -= sal[gm];
    return `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`;
  }
  const jparts = (key) => { const [y, m, d] = jalaliStr(key).split('/').map(Number); return { y, m, d }; };
  const JMONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
  const jMonthLen = (y, m) => (m <= 6 ? 31 : m <= 11 ? 30 : (jparts(j2g(y, 12, 30)).m === 12 && jparts(j2g(y, 12, 30)).d === 30 ? 30 : 29));
  /** شنبه=0 … جمعه=6 برای اولین روز ماه شمسی */
  const jFirstDow = (y, m) => (noon(j2g(y, m, 1)).getUTCDay() + 1) % 7;
  const shiftDay = (key, n) => dayKey(noon(key).getTime() / 1000 + n * 86400);

  /** شماره‌ی طرف مقابل: خروجی ← مقصد؛ ورودی ← مبدأ */
  const isShort = (x) => /^\d{1,5}$/.test(digits(x).trim());
  function otherParty(c) {
    if (c.direction === 'out') return digits(c.dst).trim();
    if (c.direction === 'in') return digits(c.src).trim();
    return isShort(c.dst) ? digits(c.src).trim() : digits(c.dst).trim();
  }
  /** mobile | landline | other  (فرمت‌های 0912…، +98912…، 0098912…، 912… و ثابت با پیش‌شماره یا ۸ رقمی) */
  function classify(raw) {
    let d = digits(raw).replace(/[^\d]/g, ''); if (!d) return 'other';
    let n = null;
    if (d.length === 14 && d.startsWith('0098')) n = d.slice(4);
    else if (d.length === 12 && d.startsWith('98')) n = d.slice(2);
    else if (d.length === 11 && d.startsWith('0')) n = d.slice(1);
    else if (d.length === 10) n = d;
    else if (d.length === 8 && /^[2-9]/.test(d)) return 'landline';
    if (n == null) return 'other';
    if (/^9\d{9}$/.test(n)) return 'mobile';
    if (/^[1-8]\d{9}$/.test(n)) return 'landline';
    return 'other';
  }
  const talkOf = (c, cdr) => (cdr && cdr.talkSec != null ? cdr.talkSec : c.durationSec) || 0;
  const extOf = (c, cdr) => (cdr && cdr.extension) || c.extension || '';

  /** کاندیدای تحلیل؟ (ضبط دارد، پاسخ داده شده، داخلی نیست، حداقل مدت) */
  function eligible(c, cdr, minSec) {
    if (!c || !c.downloadUrl) return false;
    if (cdr && cdr.internal) return false;
    if (cdr && ['no_answer', 'busy', 'failed'].includes(cdr.disposition)) return false;
    if (talkOf(c, cdr) < minSec) return false;
    const o = otherParty(c);
    return o !== '' && !isShort(o);
  }

  /**
   * calls: {uid: row}, cdr: {uid: {...}}
   * خروجی: days (روزهای دارای تماس قابل‌تحلیل، نزولی)، exts (تعداد به تفکیک داخلی در روز day)،
   *        groups {mobile, landline, other} (فقط برای day و ext)
   */
  function build(calls, cdr, { day = null, from = null, to = null, ext = null, minSec = 60 } = {}) {
    const items = [];
    for (const [uid, c] of Object.entries(calls || {})) {
      const ts = tsOf(c.uniqueId || uid); if (ts == null) continue;
      const cd = (cdr || {})[c.uniqueId || uid];
      if (!eligible(c, cd, minSec)) continue;
      const num = otherParty(c);
      items.push({ uid: c.uniqueId || uid, ts, day: dayKey(ts), ext: String(extOf(c, cd) || ''), num, kind: classify(num), talk: talkOf(c, cd), row: c, cdr: cd || null });
    }
    const dayCount = {}; items.forEach((i) => { dayCount[i.day] = (dayCount[i.day] || 0) + 1; });
    const days = Object.keys(dayCount).sort().reverse().map((d) => ({ day: d, n: dayCount[d] }));
    const cur = day || (days[0] && days[0].day) || null;
    const ofDay = from ? items.filter((i) => i.day >= from && i.day <= (to || from)) : items.filter((i) => i.day === cur);
    const exts = {}; ofDay.forEach((i) => { exts[i.ext || '—'] = (exts[i.ext || '—'] || 0) + 1; });
    const sel = ofDay.filter((i) => !ext || (ext === '—' ? !i.ext : i.ext === ext));
    const by = (k) => sel.filter((i) => i.kind === k).sort((a, b) => b.talk - a.talk || a.ts - b.ts);
    return { days, day: cur, exts, total: sel.length, groups: { mobile: by('mobile'), landline: by('landline'), other: by('other') } };
  }
  /** نام داخلی: تنظیم محلی ← نام سرور ← پیش‌فرض ← «داخلی N» */
  function extName(ext, ...maps) {
    for (const m of maps) if (m && m[ext]) return m[ext];
    return DEFAULT_EXTS[ext] || (ext && ext !== '—' ? 'داخلی ' + ext : 'نامشخص');
  }
  const api = { TZ, DEFAULT_EXTS, digits, tsOf, dayKey, clock, dayLabel, dayShort, jalaliStr, j2g, jparts, JMONTHS, jMonthLen, jFirstDow, shiftDay, otherParty, classify, talkOf, eligible, build, extName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CACalls = api;
})(typeof self !== 'undefined' ? self : globalThis);
