/* پنل کناری. همه‌ی متن پویا با textContent ساخته می‌شود (بدون innerHTML) تا XSS ممکن نباشد. */
'use strict';
const $ = (s) => document.querySelector(s);
const fa = new Intl.NumberFormat('fa-IR');
const fa1 = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag, cls, text, attrs) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const call = (type, extra = {}) => chrome.runtime.sendMessage({ type, ...extra });
const api = (path, init) => call('API', { path, init });

/* ---------- آیکون‌ها (مسیرهای ثابت) ---------- */
const ICONS = {
  calendar: ['M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  music: ['M9 18V5l11-2v13', 'M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3z', 'M20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z'],
  analysis: ['M4 19V5', 'M4 19h16', 'M8 15l3-4 3 2 4-6'],
  queue: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'],
  history: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  compare: ['M5 20V11', 'M12 20V4', 'M19 20v-6'],
  settings: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 5v4', 'M9 15v4'],
  theme: ['M12 21a9 9 0 1 0 0-18z'],
  copy: ['M9 9h10v11H9z', 'M5 15V4h10'],
  play: ['M8 5.5v13l11-6.5z'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  alert: ['M12 4l9 16H3z', 'M12 10v4', 'M12 17h.01'],
  bolt: ['M13 3L5 14h6l-1 7 8-11h-6z'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'],
  headset: ['M4 14v-2a8 8 0 0 1 16 0v2', 'M4 14h3v5H4z', 'M17 14h3v5h-3z', 'M20 19a4 4 0 0 1-4 3h-2'],
  phone: ['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z'],
  calendar: ['M5 6h14v14H5z', 'M5 10h14', 'M9 3v4', 'M15 3v4'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  flag: ['M5 21V4', 'M5 4h11l-2 4 2 4H5'],
  list: ['M6 4h12v16H6z', 'M9 9h6', 'M9 13h6', 'M9 17h3'],
  chat: ['M4 5h16v11H9l-5 4z'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  refresh: ['M20 11a8 8 0 1 0-2 6', 'M20 5v6h-6'],
  swap: ['M7 7h13', 'M16 3l4 4-4 4', 'M17 17H4', 'M8 13l-4 4 4 4'],
  chevron: ['M6 9l6 6 6-6'],
  mobile: ['M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M11 18h2'],
  building: ['M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16', 'M15 9h3a1 1 0 0 1 1 1v11', 'M9 8h2', 'M9 12h2', 'M9 16h2', 'M3 21h18'],
  pick: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4 6l1 1 2-2', 'M4 12l1 1 2-2', 'M4 18l1 1 2-2'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  db: ['M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z', 'M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6', 'M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6'],
  send: ['M21 3L10 14', 'M21 3l-7 18-4-7-7-4z'],
  key: ['M14 10a4 4 0 1 0-4 4', 'M10 14L3 21', 'M6 18l2 2'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  doc: ['M7 3h8l4 4v14H7z', 'M15 3v4h4', 'M10 12h6', 'M10 16h6'],
  bell: ['M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z', 'M10 21h4'],
  trend: ['M3 17l6-6 4 4 8-8', 'M15 7h6v6'],
  undo: ['M9 8L4 13l5 5', 'M4 13h10a6 6 0 0 1 0 12'],
  edit: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  wallet: ['M4 7h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M4 7l2-3h10', 'M16 13h.01'],
  pause: ['M7 5h3.5v14H7z', 'M13.5 5H17v14h-3.5z'],
  select: ['M5 12.5l4.5 4.5L19 7.5', 'M4 4h16v16H4z'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
  bulb: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z'],
  inbox: ['M4 13l2-8h12l2 8', 'M4 13v6h16v-6', 'M4 13h5l1 2h4l1-2h5'],
  logo: ['M12 3l2.2 5 5.3-2.3-2.3 5.3 5 2.2-5 2.2 2.3 5.3-5.3-2.3L12 21l-2.2-5-5.3 2.3 2.3-5.3-5-2.2 5-2.2-2.3-5.3L9.8 8z'],
};
function icon(name, cls = '') {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + cls); s.setAttribute('aria-hidden', 'true');
  for (const d of ICONS[name] || []) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }
  return s;
}
const withIcon = (name, text, cls) => { const e = el('span', cls); e.append(icon(name), document.createTextNode(text)); return e; };

/* ---------- برچسب‌ها و قالب‌ها ---------- */
const STAGE = { hot_ready: 'آماده‌ی اقدام', warm_followup: 'علاقه‌مند', nurturing: 'پرورش بلندمدت', gatekeeper_blocked: 'مانع مسیر', not_now: 'فعلاً نه', lost_competitor: 'خرید از رقیب', not_target: 'مخاطب هدف نیست', no_conversation: 'مکالمه‌ی معنادار نشد' };
const STAGE_HEAT = { hot_ready: 5, warm_followup: 4, nurturing: 3, gatekeeper_blocked: 2, not_now: 2, lost_competitor: 1, not_target: 1, no_conversation: 0 };
const LEAD = { contact_name: 'نام مخاطب', contact_title: 'سمت', tenure_in_org: 'سابقه در سازمان', familiar_with_handicrafts: 'آشنایی با صنایع‌دستی', occasion: 'مناسبت', recipients: 'گیرندگان هدیه', decision_unit_or_person: 'تصمیم‌گیر', other_influencers: 'سایر اثرگذاران', budget_range: 'بودجه', volume: 'تعداد یا حجم', last_year_gifting: 'هدیه‌ی سال قبل', previous_supplier: 'تأمین‌کننده‌ی قبلی', main_challenges: 'چالش‌های اصلی', decision_criteria: 'معیارهای تصمیم', timeline: 'زمان‌بندی', preferred_channel: 'کانال ترجیحی', agreed_next_step: 'قدم بعدی توافق‌شده', followup_datetime: 'زمان پیگیری', gatekeeper_info: 'اطلاعات مانع یا منشی' };
const STEPS = ['دانلود', 'آپلود', 'آماده‌سازی', 'رونویسی', 'تحلیل'];
const toneOf = (s) => (s >= 8.5 ? 'a' : s >= 7 ? 'b' : s >= 5.5 ? 'c' : s >= 4 ? 'd' : 'f');
const mmss = (s) => { const t = Math.max(0, Math.floor(s)); return fa.format(Math.floor(t / 60)).padStart(1, '۰') + ':' + String(t % 60).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]).padStart(2, '۰'); };
const toSec = (t) => String(t || '0').split(':').map(Number).reduce((a, n) => a * 60 + (n || 0), 0);
const dateFa = (iso) => { try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch { return iso || ''; } };
/** مدل گاهی به‌جای رشته، شیء می‌دهد ({criterion, action, example, ...}); همیشه به {head, lines} خوانا تبدیل می‌شود. */
const HEAD_KEYS = ['title', 'criterion', 'criterion_name', 'area', 'name', 'topic', 'issue', 'focus', 'heading', 'عنوان'];
const EVID_KEYS = /evidence|quote|شاهد|excerpt/i, ACT_KEYS = /action|recommend|suggest|fix|should|what_to|how|بهبود|پیشنهاد/i;
const EX_KEYS = /example|phrase|sample|better|script|نمونه/i;
function parts(x) {
  if (x == null) return { head: '', lines: [], kinds: [] };
  if (typeof x !== 'object') return { head: '', lines: [String(x)], kinds: ['plain'] };
  if (Array.isArray(x)) { const l = x.map((y) => parts(y).lines.join(' ')).filter(Boolean); return { head: '', lines: l, kinds: l.map(() => 'plain') }; }
  let head = ''; const lines = [], kinds = [];
  for (const [k, v] of Object.entries(x)) {
    if (v == null || v === '' || typeof v === 'boolean' || /^(id|priority|rank|score|criterion_id)$/i.test(k)) continue;
    const t = typeof v === 'object' ? parts(v).lines.join('، ') : String(v);
    if (!t) continue;
    if (!head && HEAD_KEYS.includes(k)) head = t; else { lines.push(EX_KEYS.test(k) ? 'نمونه: «' + t + '»' : t); kinds.push(EX_KEYS.test(k) ? 'ex' : EVID_KEYS.test(k) ? 'ev' : ACT_KEYS.test(k) ? 'act' : /^\[?\d{1,2}:\d{2}\]?/.test(t) ? 'ev' : /^نمونه/.test(t) ? 'ex' : 'what'); }
  }
  return { head, lines, kinds };
}
const txt = (x) => { const p = parts(x); return [p.head, ...p.lines].filter(Boolean).join(' — '); };
const leadLabel = (k) => LEAD[k.replace(/\(.*?\)/g, '').trim()] || k;
let cpT = null, histSeed = '', tab = 'analysis', timer = null, SELLERS = {}, viewKind = 'empty'; // viewKind: empty | live | report (برای دنبال‌کردن خودکار کار تازه)
const sellerName = (a) => a.seller_name || SELLERS[a.seller_ext] || (a.seller_ext ? 'داخلی ' + a.seller_ext : '—');
const applyTheme = (th) => { if (th === 'light' || th === 'dark') document.documentElement.dataset.theme = th; else delete document.documentElement.dataset.theme; };

function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = el('div', 'toast', msg, { role: 'status' }); document.body.append(t); setTimeout(() => t.remove(), 2200);
}
async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done || 'کپی شد'); } catch { toast('کپی ممکن نشد'); }
}
function empty(iconName, title, text, action) {
  const d = el('div', 'empty'); const art = el('div', 'art'); art.append(icon(iconName));
  d.append(art, el('h3', null, title), el('p', null, text));
  if (action) { const b = el('button', 'btn primary', action.label); b.onclick = action.fn; d.append(b); }
  return d;
}
/** خطای API: اگر مشکل اتصال/توکن است به تنظیمات هدایت می‌کند، وگرنه تلاش دوباره */
function errState(title, r, retry) {
  if (r.code === 'no_config' || r.code === 'auth') return empty('settings', r.code === 'auth' ? 'توکن پذیرفته نشد' : 'اتصال هنوز تنظیم نشده', r.error, { label: 'باز کردن تنظیمات', fn: () => chrome.runtime.openOptionsPage() });
  return empty('alert', title, r.error, { label: 'تلاش دوباره', fn: retry });
}
function skeleton() {
  const f = document.createDocumentFragment();
  [250, 84, 140, 200].forEach((h) => { const s = el('div', 'skel'); s.style.height = h + 'px'; f.append(s); });
  return f;
}
function secHead(iconName, title, extra) {
  const h = el('h2', 'sec-h'); h.append(icon(iconName), document.createTextNode(title)); if (extra) { h.append(el('span', 'sp'), extra); } return h;
}

/* ---------- بلوک اصلی ---------- */
function callStrip(a, r, jump) {
  const segs = (a.transcript && a.transcript.segments) || [];
  const total = Math.max(a.real_duration || 0, ...segs.map((s) => s.end), 1);
  const seller = (r.participants || {}).seller_speaker;
  const wrap = el('div', 'strip-wrap');
  const h = el('div', 'strip-h'); h.append(el('span', null, 'نوار تماس'), el('span', null, 'روی هر نقطه بزنید'));
  const strip = el('div', 'strip', null, { role: 'group', 'aria-label': 'نوار زمانی تماس' });
  const track = el('div', 'track');
  segs.forEach((s) => {
    const d = el('div', 'seg ' + (CALive.isSpecial(s) ? 'n' : s.speaker === seller || !s.speaker ? 's' : 'c'));
    d.style.insetInlineStart = (s.start / total * 100) + '%'; d.style.width = Math.max(0.4, (s.end - s.start) / total * 100) + '%';
    track.append(d);
  });
  strip.append(track);
  const mark = (t, text, cls, label) => {
    const b = el('button', 'mk ' + cls, null, { 'aria-label': label + ' در ' + mmss(t), title: label + ' ' + mmss(t) + (text ? ': ' + text : '') });
    b.style.insetInlineStart = Math.min(97, Math.max(3, t / total * 100)) + '%';
    b.onclick = (e) => { e.stopPropagation(); jump(t); }; strip.append(b);
  };
  const cs = r.customer_status || {};
  (cs.buying_signals || []).forEach((b) => mark(toSec(b.timestamp), b.quote, 'sig', 'نشانه‌ی خرید'));
  (cs.objections || []).forEach((o) => mark(toSec(o.timestamp), o.quote, 'obj', 'اعتراض'));
  strip.onclick = (e) => { const rc = strip.getBoundingClientRect(); jump(Math.max(0, Math.min(1, (rc.right - e.clientX) / rc.width)) * total); };
  const times = el('div', 'times'); times.append(el('span', null, mmss(0)), el('span', null, mmss(total)));
  const lg = el('div', 'legend');
  [['lg-s', 'فروشنده'], ['lg-c', 'مشتری'], ['lg-sig', 'نشانه‌ی خرید'], ['lg-obj', 'اعتراض']].forEach(([c, t]) => { const s = el('span'); s.append(el('i', c), document.createTextNode(t)); lg.append(s); });
  wrap.append(h, strip, times, lg);
  return wrap;
}

function discChip(r) {
  const t = r.talk_share || {}, d = (r.customer_status || {}).disc || {};
  const ty = t.disc_type || d.type; if (!ty) return null;
  const nm = t.disc_name || ({ D: 'غالب', I: 'اجتماعی', S: 'ثابت‌قدم', C: 'دقیق' })[ty] || '';
  const c = el('span', 'disc-chip' + (t.low_confidence ? ' low' : ''), null, { title: 'تیپ شخصیتی مشتری (DISC)' + (t.low_confidence ? ' — تخمینی' : '') });
  c.append(el('b', null, ty), document.createTextNode(' ' + nm + (t.low_confidence ? ' (تخمینی)' : '')));
  return c;
}

function talkShare(r) {
  const t = r.talk_share; if (!t || !t.available) return null;
  const wrap = el('div', 'ts-wrap');
  const pct = Math.max(0, Math.min(100, t.customer_pct));
  const typed = !!t.disc_type && t.pos != null;
  const hue = typed ? Math.round(t.pos * 120) : 210; /* کف بازه‌ی تیپ = قرمز، سقف = سبز */
  const ring = el('div', 'ts-ring', null, { role: 'img', 'aria-label': `سهم صحبت مشتری ${fa.format(Math.round(pct))} درصد` });
  ring.style.setProperty('--col', `hsl(${hue} 72% 46%)`);
  const inner = el('div', 'ts-in'); inner.append(el('b', null, fa.format(Math.round(pct)) + '٪'), el('small', null, 'مشتری'));
  ring.append(inner);
  if (typed) { const tk = el('i', 'ts-tick'); tk.style.setProperty('--a', (t.target_pct * 3.6) + 'deg'); ring.append(tk); }
  ring.style.setProperty('--p', '0');
  requestAnimationFrame(() => ring.style.setProperty('--p', String(pct)));
  const tx = el('div', 'ts-tx');
  tx.append(el('div', 'ts-h', 'سهم صحبت مشتری'));
  tx.append(el('div', 'ts-s', `مشتری ${fa.format(Math.round(pct))}٪ · کارشناس ${fa.format(Math.round(t.seller_pct))}٪`));
  const dd = (r.customer_status || {}).disc || {};
  if (typed) {
    const msg = t.verdict === 'above' ? 'بیشتر از سقف انتظار تیپش حرف زده' : t.verdict === 'below' ? 'کمتر از کف انتظار تیپش حرف زده؛ با سؤال‌های بازتر می‌شد بیشتر به حرف بیاید' : 'در محدوده‌ی طبیعی تیپش';
    const d = el('div', 'ts-d'); const chip = discChip(r); if (chip) d.append(chip);
    d.append(document.createTextNode(` انتظار ${fa.format(t.range[0])} تا ${fa.format(t.range[1])}٪ (کف قرمز ← سقف سبز)`));
    tx.append(d);
    const bar = el('div', 'ts-scale'); const mk = el('i'); mk.style.left = (t.pos * 100) + '%'; bar.append(mk); tx.append(bar);
    tx.append(el('div', 'ts-m', msg));
    if (t.note) tx.append(el('div', 'ts-warn', '⚠️ ' + t.note));
    if (dd.reasoning) tx.append(el('div', 'ts-r', dd.reasoning));
    if (t.verdict === 'below' && dd.talk_coaching) tx.append(el('div', 'ts-tip', '💡 ' + dd.talk_coaching));
  } else tx.append(el('div', 'ts-m', t.note || 'تیپ شخصیتی مشخص نشد.'));
  wrap.append(ring, tx);
  return wrap;
}

function heroKpis(r, jump) {
  const m = r.computed_metrics || {}, sp = r.seller_performance || {};
  const tech = Array.isArray(sp.techniques_used) ? sp.techniques_used : null;
  const negs = Array.isArray(m.negative_words_found) ? m.negative_words_found : null;
  const nameT = Array.isArray(m.name_usage_times) ? m.name_usage_times : null;
  const ad = ((r.customer_status || {}).disc || {}).adaptation_scored || null;
  const chip = (t, label) => { const b = el('button', 'hk-chip', label); if (t != null && jump) { b.onclick = () => jump(t); b.title = 'پخش از ' + mmss(t); } return b; };
  const defs = [
    { k: 'neg', l: 'کلمات منفی', v: m.negative_word_count, title: 'کلمات منفی که کارشناس به کار برده',
      body: () => negs && negs.length ? negs.map((e) => { const d = el('div', 'hk-row'); d.append(el('b', null, '«' + e.word + '»'), el('span', 'hk-cat', e.label || ''), el('span', null, '× ' + fa.format(e.count))); const w = el('span', 'hk-tms'); (e.times || []).slice(0, 6).forEach((t) => w.append(chip(t, mmss(t)))); d.append(w); return d; }) : [el('p', 'hk-n', 'کلمه‌ی منفی ثبت نشده (یا جزئیات این تماس ذخیره نشده؛ «تحلیل مجدد» بزن).')] },
    { k: 'tec', l: 'تکنیک فروش', v: tech ? tech.length : null, title: tech ? tech.join('، ') : '',
      body: () => tech && tech.length ? tech.map((t) => { const d = el('div', 'hk-row'); d.append(el('span', null, '• ' + t)); return d; }) : [el('p', 'hk-n', 'تکنیکی ثبت نشده.')] },
    { k: 'nam', l: 'نام مشتری', v: m.name_usage_count, title: 'دفعاتی که کارشناس نام مشتری را گفته',
      body: () => { const rows = []; if (m.customer_name_used) rows.push(el('p', 'hk-n', 'نام شناسایی‌شده: «' + m.customer_name_used + '»')); if (nameT && nameT.length) { const d = el('div', 'hk-row'); d.append(el('span', null, 'زمان‌ها:')); const w = el('span', 'hk-tms'); nameT.slice(0, 12).forEach((t) => w.append(chip(t, mmss(t)))); d.append(w); rows.push(d); } else rows.push(el('p', 'hk-n', m.customer_name_used ? 'کارشناس نام مشتری را نگفته است.' : 'نام مشتری در گفتگو شناسایی نشد (یا «تحلیل مجدد» لازم است).')); return rows; } },
    ...(ad ? [{ k: 'adp', l: 'تطبیق با تیپ ' + ad.type, v: null, vtxt: fa.format(ad.ok) + '/' + fa.format(ad.total), title: 'رعایت بایدها و خط‌قرمزهای تیپ مشتری',
      body: () => { const rows = []; if (ad.flow) rows.push(el('p', 'hk-n', 'مسیر مناسب: ' + ad.flow)); [['بایدها', ad.dos], ['خط قرمزها', ad.donts]].forEach(([h, arr]) => { if (!arr.length) return; rows.push(el('div', 'hk-h', h)); arr.forEach((x) => { const d = el('div', 'hk-row'); d.append(el('span', x.ok ? 'hk-ok' : 'hk-bad', x.ok ? '✓' : '✗'), el('b', null, x.item)); if (x.evidence) d.append(el('span', 'hk-n', x.evidence)); rows.push(d); }); }); return rows; } }] : []),
  ].filter((d) => d.v != null || d.vtxt || m.available);
  if (!defs.length) return null;
  const wrap = el('div', 'hk-wrap'), g = el('div', 'hk-grid'), box = el('div', 'hk-box'); box.hidden = true;
  let cur = null;
  defs.forEach((d) => {
    const b = el('button', 'hk ' + d.k, null, { title: d.title || '', 'aria-expanded': 'false' });
    b.append(el('b', null, d.vtxt || (d.v == null ? '—' : fa.format(d.v))), el('small', null, d.l));
    b.onclick = () => {
      if (cur === d.k) { cur = null; box.hidden = true; g.querySelectorAll('.hk').forEach((x) => { x.setAttribute('aria-expanded', 'false'); x.classList.remove('on'); }); return; }
      cur = d.k; box.replaceChildren(el('div', 'hk-h', d.l), ...d.body()); box.hidden = false;
      g.querySelectorAll('.hk').forEach((x) => { const on = x === b; x.setAttribute('aria-expanded', on); x.classList.toggle('on', on); });
    };
    g.append(b);
  });
  wrap.append(g, box);
  return wrap;
}

function hero(a, r, jump) {
  const o = r.overall || {}; const s = el('section', 'hero');
  const nm = sellerName(a), ini = (nm.replace(/^داخلی\s*/, '').trim()[0] || '؟');
  const who = el('div', 'hero-who'); const av = el('span', 'hw-av', ini); av.setAttribute('aria-hidden', 'true');
  const wt = el('div', 'hw-tx'); wt.append(el('small', null, 'کارشناس فروش'), el('b', null, nm));
  who.append(av, wt);
  if (a.seller_ext) who.append(el('span', 'hw-ext', 'داخلی ' + fa.format(a.seller_ext)));
  s.append(who);
  const top = el('div', 'hero-top');
  const sc = el('div', 'score'); const num = el('b', null, fa.format(0)); sc.append(num, el('span', null, 'از ۱۰۰ امتیاز'));
  const stamp = el('div', 'stamp s-' + (o.grade || 'C')); stamp.append(el('b', null, o.grade || '-'), el('small', null, o.rank_label || ''));
  stamp.setAttribute('role', 'img'); stamp.setAttribute('aria-label', `درجه ${o.grade}، ${o.rank_label || ''}`);
  top.append(sc, stamp); s.append(top);
  const target = Math.round(o.score ?? 0);
  if (reduceMotion) num.textContent = fa.format(target);
  else { const t0 = performance.now(); const tick = (t) => { const p = Math.min(1, (t - t0) / 700); num.textContent = fa.format(Math.round(target * (1 - Math.pow(1 - p, 3)))); if (p < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  s.append(el('p', 'headline', o.headline || r.summary || ''));
  const meta = el('div', 'meta');
  [['calendar', dateFa(a.call_datetime)], ['phone', a.dst_masked, 'ltr'], ['clock', a.real_duration ? mmss(a.real_duration) : '']].forEach(([i, t, c]) => { if (t) meta.append(withIcon(i, t, c)); });
  { const dc = discChip(r); if (dc) meta.append(dc); }
  s.append(meta);
  if (a.transcript && a.transcript.segments.length) s.append(callStrip(a, r, jump));
  { const ts = talkShare(r); if (ts) s.append(ts); const hk = heroKpis(r, jump); if (hk) s.append(hk); }
  s.append(el('p', 'conf', 'اطمینان تحلیل: ' + fa.format(Math.round((o.confidence || 0) * 100)) + '٪' + (a.transcript && a.transcript.provider ? ' · موتور متن: ' + a.transcript.provider : '') + (a.cost_usd ? ' · هزینه ≈ ' + fa1.format(a.cost_usd * 100) + ' سنت' : '') + (r.analysis_mode === 'cached' ? ' · بدون تغییر؛ بدون مصرف توکن' : r.analysis_mode === 'addon' ? ' · فقط افزونه به‌روز شد' : '')));
  return s;
}

/* ---------- خطای تحلیل: کوتاه، قابل‌فهم، با راه‌حل ---------- */
function errInfo(code, msg) {
  const m = String(msg || ''), low = /quota|اعتبار|balance|insufficient/i.test(m);
  if (low || ['credit_low', 'llm_balance'].includes(code)) return { t: 'اعتبار سرویس مدل تمام شده', h: 'حساب سرویس API را شارژ کنید، سپس «تحلیل مجدد» را بزنید.', ic: 'bolt' };
  if (code === 'llm_auth') return { t: 'کلید سرویس مدل نامعتبر است', h: 'کلید (DEEPSEEK_API_KEY) را در فایل .env سرور بررسی کنید.', ic: 'settings' };
  if (code === 'llm_network') return { t: 'اتصال سرور به مدل برقرار نشد', h: 'اینترنت و DNS سرور را بررسی کنید، بعد «تحلیل مجدد» را بزنید.', ic: 'alert' };
  if (code === 'llm_http' && /403/.test(m)) return { t: 'دسترسی سرور به مدل رد شد', h: 'پلن یا کلید را در پنل سرویس‌دهنده و محدودیت IP/منطقه را بررسی کنید.', ic: 'alert' };
  if (code === 'llm_model') return { t: 'مدل تحلیل پیدا نشد', h: 'نام مدل (ANALYSIS_MODEL) را در .env بررسی کنید.', ic: 'settings' };
  if (code === 'llm_rate_limit') return { t: 'سقف درخواست پر شده', h: 'چند دقیقه بعد «تحلیل مجدد» را بزنید.', ic: 'clock' };
  if (code === 'budget_exceeded') return { t: 'سقف بودجه‌ی امروز پر شده', h: 'فردا دوباره تلاش کنید یا DAILY_BUDGET_USD را بالا ببرید.', ic: 'clock' };
  if (code === 'timeout') return { t: 'پردازش بیش از حد طول کشید', h: 'یک بار دیگر «تحلیل مجدد» را بزنید.', ic: 'clock' };
  if (code === 'llm_bad_output') return { t: 'پاسخ مدل قابل‌استفاده نبود', h: 'یک بار دیگر «تحلیل مجدد» را بزنید.', ic: 'refresh' };
  if (code === 'stt_unavailable') return { t: 'رونویسی صدا انجام نشد', h: 'اعتبار و کلید سرویس صوتی را بررسی کنید، بعد دوباره تلاش کنید.', ic: 'alert' };
  return { t: 'تحلیل انجام نشد', h: 'یک بار «تحلیل مجدد» را بزنید؛ اگر تکرار شد جزئیات را برای پشتیبانی بفرستید.', ic: 'alert' };
}
function failCard(a, noOld) {
  const i = errInfo(a.error_code, a.error_message), c = el('section', 'failcard');
  const top = el('div', 'fc-top'), ic = el('span', 'fc-ic'); ic.append(icon(i.ic));
  const tx = el('div', 'fc-tx'); tx.append(el('b', null, i.t), el('span', null, i.h)); top.append(ic, tx); c.append(top);
  if (!noOld) c.append(el('p', 'fc-old', 'نتیجه‌ی زیر مربوط به آخرین تحلیل موفق است و ممکن است قدیمی باشد.'));
  const row = el('div', 'btns'); const b = el('button', 'btn sm primary'); b.append(icon('refresh'), document.createTextNode('تحلیل مجدد'));
  b.onclick = () => api(`/api/v1/analyses/${a.id}/reanalyze`, { method: 'POST' }).then((x) => { if (x.error) { toast(x.error); return; } toast('تحلیل مجدد شروع شد'); load(a.unique_id); });
  row.append(b); c.append(row);
  if (a.error_message) { const d = el('details', 'fc-det'); d.append(el('summary', null, 'جزئیات فنی'), el('code', 'ltr', String(a.error_message).slice(0, 400))); c.append(d); }
  return c;
}

/* ---------- نمای تحلیل ---------- */
function renderAnalysis(a, audio) {
  const v = $('#view'); v.replaceChildren();
  const r = a.result;
  if (!r) { v.append(a.status === 'failed'
    ? failCard(a, true)
    : empty('clock', 'در حال پردازش', 'نتیجه همین‌جا ظاهر می‌شود؛ لازم نیست صفحه را باز نگه دارید.')); return; }
  if (!r.call_validity.is_analyzable) { v.append(empty('inbox', 'این تماس قابل‌تحلیل نیست', r.call_validity.reason || 'مکالمه‌ی معناداری ثبت نشده است.')); return; }

  /* ترنسکریپت (ساخته می‌شود تا نوار تماس بتواند به آن برود) */
  const tr = a.transcript, seller = (r.participants || {}).seller_speaker;
  const bubbles = []; let trBox = null, trOpen = null;
  const jump = (t) => {
    if (audio && audio.src) { audio.currentTime = t; audio.play().catch(() => {}); }
    if (!bubbles.length) return;
    trOpen(true);
    let best = bubbles[0]; for (const b of bubbles) if (b.t <= t) best = b;
    bubbles.forEach((b) => b.e.classList.remove('hit')); best.e.classList.add('hit');
    best.e.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  if (a.status === 'failed') v.append(failCard(a));
  v.append(hero(a, r, jump));
  const q = a.quality;
  if (q && q.level && q.level !== 'ok') {
    const qb = el('div', 'qbar ' + q.level); qb.append(icon('alert'));
    const tx = el('div', 'tx'); tx.append(el('b', null, q.level === 'bad' ? 'اعتماد به متن پایین است' : 'متن کاملاً قابل‌اتکا نیست'), el('span', null, (q.reasons || []).join(' ')));
    qb.append(tx);
    if (a.has_audio) { const rb = el('button', 'btn sm primary', 'پردازش مجدد'); rb.onclick = () => api(`/api/v1/analyses/${a.id}/reprocess`, { method: 'POST' }).then((x) => { toast(x.error || 'پردازش مجدد شروع شد'); if (!x.error) load(a.unique_id); }); qb.append(rb); }
    v.append(qb);
  }
  (r.warnings || []).forEach((w) => { const al = el('div', 'alert'); al.append(icon('alert'), el('span', null, txt(w))); v.append(al); });

  const cs = r.customer_status || {};
  const heat = el('div', 'heat'); for (let i = 1; i <= 5; i++) heat.append(el('i', i <= (STAGE_HEAT[cs.stage] ?? 0) ? 'on' : ''));
  const objs = cs.objections || [];
  const nbx = r.next_best_action || {};
  v.append(statBoard([
    { key: 's', label: 'وضعیت مشتری', value: STAGE[cs.stage] || cs.stage || '—', icon: 'flag', tone: 'amber', cls: 'sm', extra: heat, detail: () => sdList([['وضعیت', STAGE[cs.stage] || cs.stage || '—', ''], ['میزان گرمی', fa.format(STAGE_HEAT[cs.stage] ?? 0) + ' از ۵', (STAGE_HEAT[cs.stage] ?? 0) >= 4 ? 'good' : (STAGE_HEAT[cs.stage] ?? 0) <= 1 ? 'bad' : ''], ['قدم بعدی', txt(nbx.recommendation) || '—', ''], ['زمان پیگیری', txt(nbx.suggested_followup) || '—', '']]) },
    { key: 'i', label: objs.length ? fa.format(objs.length) + ' اعتراض' : 'علاقه‌مندی', value: fa.format(cs.interest_level ?? 0) + ' از ۱۰', icon: 'bolt', tone: 'rose', cls: 'sm', detail: () => sdList(objs.length ? objs.map((o) => [txt(o.type) + (o.quote ? ' — «' + txt(o.quote) + '»' : ''), o.handled === false ? 'بی‌پاسخ' : 'پاسخ داده شد', o.handled === false ? 'bad' : 'good']) : [['علاقه‌مندی مشتری', fa.format(cs.interest_level ?? 0) + ' از ۱۰', ''], ['اعتراض', 'ندارد', 'good']]) },
    { key: 'p', label: 'نسبت به قبل', value: a.percentile != null ? 'بهتر از ' + fa.format(Math.round(a.percentile)) + '٪' : '—', icon: 'trend', tone: 'violet', cls: 'sm', detail: () => sdList([['امتیاز این تماس', a.overall_score != null ? fa.format(Math.round(a.overall_score)) : '—', ''], ['جایگاه نسبت به تماس‌های همین فروشنده', a.percentile != null ? 'بهتر از ' + fa.format(Math.round(a.percentile)) + '٪' : 'داده‌ی کافی نیست', a.percentile >= 60 ? 'good' : a.percentile != null && a.percentile < 40 ? 'bad' : '']]) },
  ]));

  /* قدم بعدی */
  const nb = r.next_best_action || {};
  if (nb.recommendation) {
    const n = el('section', 'next'); const t = el('div', 't'); const ic = el('div', 'ic'); ic.append(icon('bolt'));
    const tx = el('div'); tx.append(el('div', 'main', txt(nb.recommendation))); if (nb.suggested_followup) tx.append(el('div', 'when', txt(nb.suggested_followup))); t.append(ic, tx); n.append(t);
    if ((nb.talking_points || []).length) { const ul = el('ul'); nb.talking_points.forEach((p) => { const li = el('li'); li.append(icon('check'), el('span', null, txt(p))); ul.append(li); }); n.append(ul); }
    const b = el('button', 'btn sm', null); b.append(icon('copy'), document.createTextNode('کپی برای CRM')); b.style.justifySelf = 'start';
    b.onclick = () => copy([txt(nb.recommendation), txt(nb.suggested_followup), ...(nb.talking_points || []).map((x) => '- ' + txt(x))].filter(Boolean).join('\n'), 'برای CRM کپی شد'); n.append(b);
    v.append(secHead('bolt', 'قدم بعدی'), n);
  }

  /* معیارها */
  const crits = r.criteria || [], applicable = crits.filter((c) => c.applicable && c.score != null);
  const weak = applicable.filter((c) => c.score <= 6), strong = applicable.filter((c) => c.score >= 8);
  let filter = 'all'; const list = el('div', 'panel');
  const rows = new Map();
  const buildRow = (c) => {
    const d = el('div', 'crit' + (c.applicable ? '' : ' is-na')); const hb = el('button', null, null, { 'aria-expanded': 'false' });
    hb.append(el('span', 'nm', c.name || c.id));
    if (c.applicable) hb.append(el('span', 'sc t-' + toneOf(c.score ?? 0), fa1.format(c.score ?? 0))); else hb.append(el('span', 'na', 'قابل‌اعمال نیست'));
    hb.append(icon('chevron', 'chev'));
    if (c.applicable) { const m = el('div', 'meter'), bar = el('i', 't-' + toneOf(c.score ?? 0)); bar.style.background = 'var(--g-' + toneOf(c.score ?? 0) + ')'; m.append(bar); hb.append(m); requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = (c.score ?? 0) * 10 + '%'; })); }
    const det = el('div', 'detail');
    if (c.reasoning) det.append(el('p', null, c.reasoning));
    (c.evidence || []).forEach((e) => { const q = el('button', 'q' + (e.verified === false ? ' unv' : '')); const tm = el('span', 'tm'); tm.append(icon('play', 'fill'), document.createTextNode(mmss(toSec(e.timestamp)))); q.append(tm, el('span', null, '«' + e.quote + '»')); if (e.verified === false) q.append(el('span', 'flag', 'تأییدنشده')); q.onclick = () => jump(toSec(e.timestamp)); det.append(q); });
    if (c.improvement) { const t = el('div', 'tip'); t.append(icon('bulb'), el('span', null, c.improvement)); det.append(t); }
    if (c.better_phrase_example) { const bt = el('div', 'better'); bt.append(el('small', null, 'نمونه‌ی جمله‌ی بهتر'), document.createTextNode('«' + c.better_phrase_example + '»')); det.append(bt); }
    hb.onclick = () => { const open = d.classList.toggle('open'); hb.setAttribute('aria-expanded', open); };
    d.append(hb, det); rows.set(c.id, { d, hb }); return d;
  };
  crits.forEach((c) => list.append(buildRow(c)));
  const applyFilter = () => { crits.forEach((c) => { const { d } = rows.get(c.id); d.hidden = filter === 'weak' ? !(c.applicable && c.score != null && c.score <= 6) : filter === 'strong' ? !(c.applicable && c.score != null && c.score >= 8) : false; }); };
  const ctl = el('div', 'seg-ctl', null, { role: 'group', 'aria-label': 'فیلتر معیارها' });
  [['all', 'همه (' + fa.format(crits.length) + ')'], ['weak', 'نیازمند بهبود (' + fa.format(weak.length) + ')'], ['strong', 'نقاط قوت (' + fa.format(strong.length) + ')']].forEach(([k, t]) => { const b = el('button', null, t, { 'aria-pressed': k === 'all' }); b.onclick = () => { filter = k; ctl.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); applyFilter(); }; ctl.append(b); });
  const openRow = (c) => { filter = 'all'; ctl.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-pressed', i === 0)); applyFilter(); const { d, hb } = rows.get(c.id); d.classList.add('open'); hb.setAttribute('aria-expanded', 'true'); d.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' }); };
  const hl = el('div', 'hl');
  if (applicable.length) {
    const lo = applicable.reduce((m, c) => (c.score < m.score ? c : m)), hi = applicable.reduce((m, c) => (c.score > m.score ? c : m));
    const mk = (label, c) => { const b = el('button'); b.append(document.createTextNode(label + ': ' + c.name + ' '), el('b', null, fa1.format(c.score))); b.onclick = () => openRow(c); return b; };
    hl.append(mk('ضعیف‌ترین', lo), mk('قوی‌ترین', hi));
  }
  v.append(secHead('analysis', 'ارزیابی معیارها'), hl, ctl, list);

  /* قوت و ضعف */
  const sp = r.seller_performance || {};
  if ((sp.strengths || []).length || (sp.weaknesses || []).length) {
    const two = el('div', 'two');
    const col = (title, items, cls, ic) => { const c = el('div'); c.append(el('div', 'sub-h', title)); const ul = el('ul', 'pts ' + cls); items.forEach((t) => { const li = el('li'); li.append(icon(ic), el('span', null, txt(t))); ul.append(li); }); c.append(ul); return c; };
    if ((sp.strengths || []).length) two.append(col('نقاط قوت', sp.strengths, 'good', 'check'));
    if ((sp.weaknesses || []).length) two.append(col('نقاط قابل بهبود', sp.weaknesses, 'bad', 'flag'));
    v.append(secHead('user', 'عملکرد فروشنده'), two);
  }
  if ((sp.compliance_flags || []).length) {
    const l = el('div', 'panel'); sp.compliance_flags.forEach((f) => { const it = el('div', 'item'); const g = el('div', 'grow'); g.append(el('span', 'nm', f.type), el('span', 'sb', f.quote || '')); it.append(icon('alert'), g, el('span', 'chip warm', { high: 'مهم', medium: 'متوسط', low: 'جزئی' }[f.severity] || f.severity)); l.append(it); });
    v.append(secHead('alert', 'موارد انطباق'), l);
  }

  /* کوچینگ */
  const co = r.coaching || {};
  if ((co.top_3_improvements || []).length) {
    const ol = el('ol', 'coach panel'); const cname = Object.fromEntries((r.criteria || []).map((c) => [c.id, c.name]));
    co.top_3_improvements.forEach((t) => {
      const p = parts(t), li = el('li'), bx = el('div', 'cb');
      if (p.head) { const h = el('div', 'ch'); h.append(icon('flag'), el('b', null, cname[p.head] || p.head.replace(/_/g, ' '))); bx.append(h); }
      const seq = p.lines.map((l, i) => ({ l, k: p.kinds[i] || 'what' }));
      const mm = (l) => { const m = l.match(/^\[?(\d{1,2}):(\d{2})\]?\s*(.*)$/s); return m ? { t: +m[1] * 60 + +m[2], q: m[3] } : null; };
      seq.forEach(({ l, k }, i) => {
        if (k === 'ev') { const m = mm(l); const q = el('button', 'cq'); const tm = el('span', 'tm'); tm.append(icon('play', 'fill'), document.createTextNode(m ? mmss(m.t) : '')); q.append(tm, el('span', null, (m ? m.q : l).replace(/^[«"]|[»"]$/g, ''))); if (m) q.onclick = () => jump(m.t); bx.append(q); }
        else if (k === 'ex') { const b = el('div', 'better'); b.append(el('small', null, 'نمونه‌ی جمله‌ی بهتر'), document.createTextNode(l.replace(/^نمونه:\s*/, ''))); bx.append(b); }
        else { const prevEv = seq.slice(0, i).some((x) => x.k === 'ev'); const d = el('div', 'cl ' + (k === 'act' || prevEv || k === 'plain' ? 'act' : 'what')); if (k !== 'plain') d.append(el('small', null, k === 'act' || prevEv ? 'چه کنید' : 'چه شد')); d.append(el('p', null, l)); bx.append(d); }
      });
      li.append(bx); ol.append(li);
    });
    const cb = el('button', 'link'); cb.append(icon('copy'), document.createTextNode('کپی برای فروشنده')); cb.onclick = () => copy(co.top_3_improvements.map((t, i) => `${fa.format(i + 1)}. ${txt(t)}`).join('\n'), 'نکات کوچینگ کپی شد');
    v.append(secHead('flag', 'سه پیشنهاد اولویت‌دار', cb), ol);
  }

  /* اطلاعات لید */
  const li = Object.entries(r.lead_info || {}); const known = li.filter(([, x]) => !(x == null || x === '' || (Array.isArray(x) && !x.length))), unknown = li.filter(([k]) => !known.some(([kk]) => kk === k));
  if (li.length) {
    const dl = el('dl', 'dl panel'); let showUnk = false;
    const draw = () => { dl.replaceChildren(); [...known, ...(showUnk ? unknown : [])].forEach(([k, x]) => { const rw = el('div', known.some(([kk]) => kk === k) ? '' : 'unk'); rw.append(el('dt', null, leadLabel(k)), el('dd', null, x == null || x === '' || (Array.isArray(x) && !x.length) ? 'نامشخص' : Array.isArray(x) ? x.join('، ') : String(x))); dl.append(rw); }); if (!known.length && !showUnk) dl.append(el('div', 'note', 'هنوز چیزی درباره‌ی مشتری مشخص نشده است.', { style: 'padding:12px 16px' })); };
    draw();
    const tg = unknown.length ? el('button', 'link', '+ ' + fa.format(unknown.length) + ' نامشخص') : null;
    if (tg) tg.onclick = () => { showUnk = !showUnk; tg.textContent = showUnk ? 'پنهان‌کردن' : '+ ' + fa.format(unknown.length) + ' نامشخص'; draw(); };
    v.append(secHead('list', 'اطلاعات مشتری', tg), dl);
  }

  /* ترنسکریپت */
  if (tr && tr.segments.length) {
    const box = el('div', 'panel tr-wrap'); box.hidden = true; trBox = box;
    const find = el('label', 'field slim'); const fi = el('input', null, null, { type: 'search', placeholder: 'جستجو در مکالمه', 'aria-label': 'جستجو در مکالمه' }); find.append(icon('search'), fi); box.append(find);
    const bw = el('div', 'bubbles');
    let editing = false;
    tr.segments.forEach((s, idx) => { if (CALive.isSpecial(s)) { const n = LiveView.sysNote(s); if (s.speaker === 'ivr') n.body.append(el('p', 'ln', s.text)); bubbles.push({ t: s.start, e: n.row }); bw.append(n.row); return; } const b = el('button', 'b ' + (s.speaker === seller || !s.speaker ? 's' : 'c')); b.append(el('small', null, mmss(s.start) + (s.speaker === seller ? ' فروشنده' : s.speaker ? ' مشتری' : '')), document.createTextNode(s.text)); b.onclick = () => { if (editing) openEditor(idx, s, b); else jump(s.start); }; bubbles.push({ t: s.start, e: b }); bw.append(b); });
    const dirty = el('div', 'qbar warn'); dirty.hidden = true; dirty.append(icon('check'));
    const dtx = el('div', 'tx'); dtx.append(el('b', null, 'اصلاح ذخیره شد'), el('span', null, 'برای به‌روزشدن امتیازها «تحلیل مجدد» را بزنید.')); dirty.append(dtx);
    const rb2 = el('button', 'btn sm primary', 'تحلیل مجدد'); rb2.onclick = () => api(`/api/v1/analyses/${a.id}/reanalyze`, { method: 'POST' }).then(() => { toast('تحلیل مجدد شروع شد'); load(a.unique_id); }); dirty.append(rb2);
    const closeEd = () => document.querySelectorAll('.editor').forEach((x) => x.remove());
    const otherSp = (cur) => (cur === seller ? ((r.participants || {}).customer_speaker || (tr.segments.find((x) => x.speaker && x.speaker !== seller && !CALive.isSpecial(x)) || {}).speaker || 'customer') : seller);
    function openEditor(idx2, sg, bub) {
      closeEd();
      const ed = el('div', 'editor'); const ta = el('textarea', null, null, { rows: 3, 'aria-label': 'ویرایش جمله' }); ta.value = sg.text;
      const row = el('div', 'btns');
      const save = el('button', 'btn sm primary', 'ذخیره'); const sw = el('button', 'btn sm', null); sw.append(icon('swap'), document.createTextNode('عوض‌کردن گوینده')); const cn = el('button', 'btn sm', 'بستن');
      save.onclick = async () => { const t = ta.value.trim(); if (!t || t === sg.text) { closeEd(); return; } const x = await api(`/api/v1/analyses/${a.id}/segments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ index: idx2, text: t }) }); if (x.error) { toast(x.error); return; } sg.text = t; bub.lastChild.textContent = t; dirty.hidden = false; closeEd(); toast('ذخیره شد'); };
      sw.onclick = async () => { const to = otherSp(sg.speaker); const x = await api(`/api/v1/analyses/${a.id}/segments`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ index: idx2, speaker: to }) }); if (x.error) { toast(x.error); return; } sg.speaker = to; const isS = to === seller; bub.className = 'b ' + (isS ? 's' : 'c'); bub.firstChild.textContent = mmss(sg.start) + (isS ? ' فروشنده' : ' مشتری'); dirty.hidden = false; closeEd(); toast('گوینده عوض شد'); };
      cn.onclick = closeEd; row.append(save, sw, cn); ed.append(ta, row); bub.after(ed); ta.focus();
    }
    const edTg = el('button', 'link'); const setEd = () => { edTg.replaceChildren(icon(editing ? 'check' : 'edit'), document.createTextNode(editing ? 'پایان' : 'ویرایش')); edTg.classList.toggle('on', editing); }; setEd(); edTg.onclick = () => { editing = !editing; box.classList.toggle('editing', editing); setEd(); if (!editing) closeEd(); else toast('روی هر جمله بزنید'); };
    box.prepend(dirty);
    box.append(bw);
    fi.oninput = () => { const q = fi.value.trim(); bubbles.forEach((b) => { b.e.hidden = !!q && !b.e.textContent.includes(q); }); };
    const tg = el('button', 'link'); const setTg = (open) => { tg.replaceChildren(icon(open ? 'chevron' : 'eye'), document.createTextNode(open ? 'بستن' : 'نمایش')); tg.classList.toggle('on', open); }; setTg(false); trOpen = (open) => { box.hidden = !open; setTg(open); };
    tg.onclick = () => trOpen(box.hidden);
    const hx = el('span', 'hx'); hx.append(el('span', 'chip', fa.format(tr.segments.length) + ' جمله'), edTg, tg);
    v.append(secHead('chat', 'ترنسکریپت', hx), box);
  }

  /* پخش‌کننده‌ی ثابت */
  if (audio) {
    const pl = el('div', 'player'); pl.hidden = true;
    const pb = el('button', 'pbtn', null, { 'aria-label': 'پخش/توقف' }); pb.append(icon('play', 'fill'));
    const seek = el('input', null, null, { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'جابه‌جایی در صدا', dir: 'ltr' });
    const tm = el('span', 'ptime', mmss(0)); const sp = el('button', 'pspeed', '۱x', { 'aria-label': 'سرعت پخش' });
    pl.append(pb, seek, tm, sp); document.body.append(pl);
    const speeds = [1, 1.5, 2]; let si = 0;
    sp.onclick = () => { si = (si + 1) % speeds.length; audio.playbackRate = speeds[si]; sp.textContent = fa1.format(speeds[si]) + 'x'; };
    pb.onclick = () => (audio.paused ? audio.play().catch(() => {}) : audio.pause());
    audio.onplay = () => pb.replaceChildren(icon('pause', 'fill')); audio.onpause = () => pb.replaceChildren(icon('play', 'fill'));
    audio.onloadedmetadata = () => { pl.hidden = false; };
    seek.oninput = () => { if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration; };
    let last = null;
    audio.ontimeupdate = () => {
      if (audio.duration) seek.value = Math.round(audio.currentTime / audio.duration * 1000);
      tm.textContent = mmss(audio.currentTime);
      if (!bubbles.length || (trBox && trBox.hidden)) return;
      let best = bubbles[0]; for (const b of bubbles) if (b.t <= audio.currentTime) best = b;
      if (best !== last) { bubbles.forEach((b) => b.e.classList.remove('hit')); best.e.classList.add('hit'); last = best; best.e.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' }); }
    };
  }

  /* یادداشت مدیر */
  const nv = el('div', 'notes panel');
  (a.notes || []).forEach((n) => { const it = el('div', 'note-it'); it.append(el('p', null, n.text), el('small', null, dateFa(n.created_at * 1000))); nv.append(it); });
  const nf = el('div', 'note-add'); const nt = el('textarea', null, null, { rows: 2, placeholder: 'یادداشت مدیر برای این تماس…', 'aria-label': 'یادداشت' });
  const ns = el('button', 'btn sm primary', 'ثبت یادداشت'); ns.onclick = async () => { const t = nt.value.trim(); if (!t) return; const x = await api(`/api/v1/analyses/${a.id}/notes`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: t }) }); if (x.error) { toast(x.error); return; } toast('یادداشت ثبت شد'); load(a.unique_id, true); };
  nf.append(nt, ns); nv.append(nf); v.append(secHead('list', 'یادداشت مدیر'), nv);

  /* ابزارها */
  const act = el('div', 'btns');
  const mkBtn = (ic, text, fn) => { const b = el('button', 'btn sm'); b.append(icon(ic), document.createTextNode(text)); b.onclick = fn; return b; };
  act.append(
    mkBtn('refresh', 'تحلیل مجدد', () => api(`/api/v1/analyses/${a.id}/reanalyze`, { method: 'POST' }).then(() => { toast('تحلیل مجدد شروع شد'); load(a.unique_id); })),
    ...(a.has_audio ? [mkBtn('bolt', 'پردازش مجدد از صدا', () => api(`/api/v1/analyses/${a.id}/reprocess`, { method: 'POST' }).then((x) => { toast(x.error || 'پردازش مجدد شروع شد'); if (!x.error) load(a.unique_id); }))] : []),
    mkBtn('swap', 'جابه‌جایی نقش‌ها', () => { const other = (a.transcript.segments.find((s) => s.speaker && s.speaker !== seller) || {}).speaker; api(`/api/v1/analyses/${a.id}/reanalyze`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seller_speaker: other }) }).then(() => { toast('با نقش‌های جابه‌جاشده تحلیل می‌شود'); load(a.unique_id); }); }),
    mkBtn('copy', 'کپی خلاصه', () => copy([`امتیاز ${fa.format(Math.round((r.overall || {}).score ?? 0))} از ۱۰۰ (${(r.overall || {}).grade || '-'})`, (r.overall || {}).headline || r.summary || '', '', ...((r.coaching || {}).top_3_improvements || []).map((t, i) => `${fa.format(i + 1)}. ${txt(t)}`)].join('\n').trim(), 'خلاصه کپی شد')),
    mkBtn('download', 'دریافت JSON', () => { const u = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })); const l = el('a'); l.href = u; l.download = `analysis-${a.id}.json`; l.click(); URL.revokeObjectURL(u); }));
  v.append(secHead('settings', 'ابزارها'), act, el('p', 'fine', 'این ارزیابی را هوش مصنوعی انجام داده است. آن را کمک‌ابزاری برای کوچینگ ببینید، نه مبنای تنها برای تصمیم‌های منابع انسانی. مدیر می‌تواند هر امتیاز را بازبینی کند.'));
}

/** نگهبان نمای باز: اگر سرور همین تماس را دوباره پردازش/تحلیل کرد، پنل خودکار تازه می‌شود (بدون نیاز به بستن و باز کردن). */
let watcher = null;
function watchReport(uid, sig) {
  stopWatch();
  const w = { dead: false, t: null }; watcher = w;
  const tickW = async () => {
    if (w.dead) return;
    if (!document.hidden) {
      const r = await call('BATCH_STATUS', { uniqueIds: [uid] });
      const a = r && r.data && r.data[uid];
      if (!w.dead && a && (['queued', 'preprocessing', 'transcribing', 'analyzing'].includes(a.status) || String(a.updated_at) !== sig)) { stopWatch(); load(uid, true); return; }
    }
    if (!w.dead) w.t = setTimeout(tickW, 4000);
  };
  w.t = setTimeout(tickW, 4000);
}
function stopWatch() { if (watcher) { watcher.dead = true; clearTimeout(watcher.t); watcher = null; } }

let loadSeq = 0;
async function load(uid, silent) {
  if (LiveView.isShowing(uid)) return;
  const my = ++loadSeq; // نمای زنده همین تماس در حال اجراست
  clearTimeout(timer); LiveView.stop(); stopWatch(); document.querySelector('.player')?.remove();
  if (!silent) $('#view').replaceChildren(skeleton());
  const r = await api('/api/v1/analyses/by-unique-id/' + encodeURIComponent(uid));
  if (r.error) {
    if (r.code === 'not_found') { // هنوز روی سرور نیست؛ اگر کار فعالی در افزونه دارد، نمای زنده
      const { jobs } = await call('GET_JOBS'); const j = (jobs || {})[uid];
      if (j && ['queued', 'downloading', 'uploading', 'processing'].includes(j.state) && tab === 'analysis') { LiveView.show({ uid, number: j.meta && j.meta.dst, sub: jobSub(j.meta), jobState: j.state }); return; }
    }
    $('#view').replaceChildren(errState('دریافت نتیجه ممکن نشد', r, () => load(uid))); return;
  }
  let cur = r.data; const full = await api('/api/v1/analyses/' + cur.id); if (full.data) cur = full.data;
  if (tab !== 'analysis' || my !== loadSeq) return;
  if (!['done', 'failed'].includes(cur.status)) { LiveView.show({ uid, aid: cur.id, number: cur.dst_masked, sub: sellerName(cur) + (cur.call_datetime ? ' · ' + dateFa(cur.call_datetime) : ''), status: cur.status }); return; }
  let audio = null;
  if (cur.audio_path) {
    audio = el('audio', null, null, { controls: '' });
    const cfg = await chrome.storage.local.get(['backendUrl', 'token']);
    fetch(cfg.backendUrl.replace(/\/$/, '') + '/api/v1/analyses/' + cur.id + '/audio', { headers: { Authorization: 'Bearer ' + cfg.token } })
      .then((x) => (x.ok ? x.blob() : null)).then((b) => { if (b) audio.src = URL.createObjectURL(b); }).catch(() => {});
  }
  if (tab !== 'analysis' || my !== loadSeq) return;
  viewKind = 'report'; const keep = scrollY; renderAnalysis(cur, audio); if (silent) scrollTo(0, keep);
  watchReport(uid, String(cur.updated_at));
}
const jobSub = (m) => (m ? ((m.extension && (SELLERS[m.extension] || 'داخلی ' + m.extension)) || '') + (m.date ? ' · ' + m.date + (m.time ? ' ' + m.time : '') : '') : '');

/* ---------- صف ---------- */
let qFilter = null;
async function renderQueue() {
  const v = $('#view'); v.replaceChildren(); const { jobs } = await call('GET_JOBS');
  const items = Object.entries(jobs || {}).sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  const live = (j) => ['queued', 'downloading', 'uploading', 'processing'].includes(j.state);
  updateBadge(items.filter(([, j]) => live(j)).length);
  if (!items.length) { v.append(empty('queue', 'صف خالی است', 'در صفحه‌ی مکالمات پنل، چند تماس را انتخاب کنید و «تحلیل» را بزنید.')); return; }
  const errCount = items.filter(([, j]) => j.state === 'error').length, doneCount = items.filter(([, j]) => j.state === 'done' || j.state === 'cancelled').length;
  const nLive = items.filter(([, j]) => live(j)).length, nDone = items.filter(([, j]) => j.state === 'done').length;
  v.append(statBoard([{ key: 'live', label: 'در حال انجام', value: fa.format(nLive), n: nLive, icon: 'clock', tone: 'teal' }, { key: 'ok', label: 'موفق', value: fa.format(nDone), n: nDone, icon: 'check', tone: 'green' }, { key: 'err', label: 'خطا', value: fa.format(errCount), n: errCount, icon: 'alert', tone: 'red' }], { active: qFilter, onPick: (k) => { qFilter = k; renderQueue(); } }));
  if (errCount || doneCount) {
    const bar = el('div', 'q-bar');
    if (errCount) { const b = el('button', 'btn sm primary'); b.append(icon('refresh'), document.createTextNode(`تلاش مجدد خطاها (${fa.format(errCount)})`)); b.onclick = () => call('RETRY_ALL').then(() => toast('خطاها دوباره به صف رفتند')); bar.append(b); }
    if (doneCount) { const b = el('button', 'btn sm'); b.append(icon('trash'), document.createTextNode(`پاک‌کردن تمام‌شده‌ها (${fa.format(doneCount)})`)); b.onclick = () => call('CLEAR_FINISHED').then(() => renderQueue()); bar.append(b); }
    v.append(bar);
  }
  const jobWhen = (m) => { if (!m || !m.date) return ''; const d = new Date((m.date || '') + ' ' + (m.time || '')); if (isNaN(d)) return [m.date, m.time].filter(Boolean).join(' '); try { return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d); } catch { return m.date; } };
  const group = (title, arr, ic) => {
    if (!arr.length) return; v.append(secHead(ic || 'queue', title)); const l = el('div', 'fstack');
    arr.forEach(([uid, j]) => {
      const tone = j.state === 'error' ? 'err' : j.state === 'done' ? 'ok' : j.state === 'cancelled' ? 'mute' : 'live';
      const it = el('div', 'qcard ' + tone); const hd = el('div', 'q-h');
      const si = el('span', 'q-ic'); si.append(icon({ err: 'alert', ok: 'check', mute: 'x', live: 'clock' }[tone] || 'clock'));
      const nm = el('div', 'q-nm'); const mt = el('div', 'ec-meta');
      const sname = j.meta?.extension ? sellerName({ seller_ext: j.meta.extension }) : '';
      mt.append(el('span', 'mc ltr', j.meta?.dst || uid)); const wh = jobWhen(j.meta); if (wh) mt.append(el('span', 'mc', wh));
      const stateText = { queued: 'در صف انتظار', downloading: 'در حال دانلود', uploading: 'در حال ارسال', processing: 'در حال پردازش', done: 'موفق', error: 'ناموفق', cancelled: 'لغو شد' }[j.state] || j.state;
      const tt = el('div', 'q-tt'); tt.append(el('b', null, sname || 'تماس'), el('span', 'q-pill ' + tone, stateText)); nm.append(tt, mt); hd.append(si, nm); it.append(hd);
      if (j.state === 'error' && j.error) { const er = String(j.error); it.append(el('p', 'q-err', er.length > 90 ? er.slice(0, 88) + '…' : er, { title: er })); }
      const g = el('div', 'q-steps'); it.append(g);
      if (live(j)) { const idx = { queued: -1, downloading: 0, uploading: 1, processing: { preprocessing: 2, transcribing: 3, analyzing: 4 }[j.serverStatus] ?? 2 }[j.state]; const st = el('div', 'steps', null, { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 5, 'aria-valuenow': Math.max(0, idx), 'aria-label': 'مرحله‌ی پردازش' }); STEPS.forEach((s, i) => { const d = el('div', i < idx ? 'on' : i === idx ? 'cur' : ''); d.append(el('i'), document.createTextNode(s)); st.append(d); }); g.append(st); }
      const act = el('div', 'q-act'); const mkb = (t, fn, cls, ic2) => { const b = el('button', 'btn sm ' + (cls || '')); if (ic2) b.append(icon(ic2)); b.append(document.createTextNode(t)); b.onclick = fn; return b; };
      if (j.state === 'done') act.append(mkb('مشاهده‌ی تحلیل', () => { chrome.storage.local.set({ focusUid: uid }); setTab('analysis'); }, 'primary', 'eye'));
      else if (j.state === 'error') act.append(mkb('تلاش دوباره', () => call('RETRY', { uniqueId: uid }), 'primary', 'refresh'));
      else if (live(j)) act.append(mkb('مشاهده‌ی زنده', () => { chrome.storage.local.set({ focusUid: uid }).then(() => setTab('analysis')); }, 'primary', 'eye'), mkb('لغو', () => call('CANCEL', { uniqueId: uid })));
      if (act.children.length) it.append(act);
      l.append(it);
    }); v.append(l);
  };
  const pass = ([, j]) => !qFilter || (qFilter === 'live' ? live(j) : qFilter === 'ok' ? j.state === 'done' : j.state === 'error');
  const shownQ = items.filter(pass);
  if (qFilter && !shownQ.length) v.append(empty('queue', 'موردی نیست', 'در این دسته تماسی وجود ندارد. برای دیدن همه، دوباره روی همان کاشی بزنید.'));
  group('در حال انجام', shownQ.filter(([, j]) => live(j)), 'clock');
  group(qFilter === 'ok' ? 'موفق' : qFilter === 'err' ? 'خطادار' : 'تمام‌شده و خطادار', shownQ.filter(([, j]) => !live(j)), 'history');
}
function updateBadge(n) { const b = document.querySelector('#tab-queue .badge'); if (b) { b.hidden = !n; b.textContent = fa.format(n); } }

/* ---------- تاریخچه ---------- */
async function renderHistory() {
  const v = $('#view'); v.replaceChildren(skeleton());
  const r = await api('/api/v1/analyses?limit=100&status=done'); v.replaceChildren();
  if (r.error) { v.append(errState('دریافت تاریخچه ممکن نشد', r, renderHistory)); return; }
  const all = r.data.items;
  if (!all.length) { v.append(empty('history', 'هنوز تحلیلی ندارید', 'بعد از تحلیل اولین تماس، اینجا فهرست می‌شود.')); return; }
  const tools = el('div', 'tools'); const fld = el('label', 'field'); const inp = el('input', null, null, { type: 'search', placeholder: 'شماره یا فروشنده', 'aria-label': 'جستجو' }); fld.append(icon('search'), inp);
  const sel = el('select', 'sel', null, { 'aria-label': 'مرتب‌سازی' }); [['new', 'تازه‌ترین'], ['hi', 'بالاترین امتیاز'], ['lo', 'پایین‌ترین امتیاز']].forEach(([k, t]) => sel.append(Object.assign(el('option', null, t), { value: k })));
  const selBtn = el('button', 'btn sm', null); selBtn.append(icon('select'), document.createTextNode('انتخاب')); selBtn.style.gridColumn = '1/-1'; selBtn.style.justifySelf = 'start';
  tools.append(fld, sel, selBtn); if (histSeed) { inp.value = histSeed; histSeed = ''; }
  const holder = el('div'); let shown = all; let selMode = false; const picked = new Map();
  const scored = all.filter((a) => a.overall_score != null);
  const avg = scored.length ? scored.reduce((m, a) => m + a.overall_score, 0) / scored.length : null;
  const bySel = {}; scored.forEach((a) => { const k = sellerName(a); (bySel[k] = bySel[k] || []).push(a.overall_score); });
  const openCall = (a) => () => { chrome.storage.local.set({ focusUid: a.unique_id }); setTab('analysis'); };
  const best = scored.slice().sort((x, y) => y.overall_score - x.overall_score);
  const sum = statBoard([
    { key: 'n', label: 'تماس تحلیل‌شده', value: fa.format(all.length), icon: 'analysis', tone: 'teal', detail: () => { const g = {}; all.forEach((a) => { const k = a.grade || '—'; g[k] = (g[k] || 0) + 1; }); return sdList(Object.entries(g).sort().map(([k, n]) => ['درجه‌ی ' + k, fa.format(n) + ' تماس', k === 'A' || k === 'B' ? 'good' : k === 'D' || k === 'F' ? 'bad' : ''])); } },
    { key: 'avg', label: 'میانگین امتیاز', value: avg == null ? '—' : fa.format(Math.round(avg)), icon: 'trend', tone: 'violet', detail: () => sdList(Object.entries(bySel).map(([k, a]) => [k, fa.format(Math.round(a.reduce((m, x) => m + x, 0) / a.length)), '']).sort((x, y) => y[1].localeCompare(x[1])), 'امتیازی ثبت نشده.') },
    { key: 'best', label: 'بهترین امتیاز', value: scored.length ? fa.format(Math.round(best[0].overall_score)) : '—', icon: 'check', tone: 'green', detail: () => sdList(best.slice(0, 5).map((a) => [sellerName(a) + ' · ' + (a.dst_masked || ''), fa.format(Math.round(a.overall_score)), 'good', openCall(a)]), 'امتیازی ثبت نشده.') },
  ]);
  let gradeF = 'all'; const chips = el('div', 'chips', null, { role: 'group', 'aria-label': 'فیلتر درجه' });
  [['all', 'همه'], ['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D'], ['F', 'F']].forEach(([k, t]) => { const b = el('button', 'fchip' + (k === 'all' ? '' : ' g-' + k), t, { 'aria-pressed': k === 'all' }); b.onclick = () => { gradeF = k; chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(); }; chips.append(b); });
  const exp = el('button', 'link', null); exp.append(icon('download'), document.createTextNode(' خروجی CSV')); exp.style.justifySelf = 'start';
  const shownCsv = (list) => {
    const rowsCsv = list.map((a) => [a.call_datetime, sellerName(a), a.seller_ext || '', a.dst_masked || '', a.overall_score != null ? Math.round(a.overall_score) : '', a.grade || '', STAGE[a.customer_stage] || a.customer_stage || '', a.unique_id]);
    const csv = CACsv.toCsv(['تاریخ تماس', 'فروشنده', 'داخلی', 'شماره (ماسک‌شده)', 'امتیاز', 'درجه', 'وضعیت مشتری', 'شناسه'], rowsCsv);
    const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const l = el('a'); l.href = u; l.download = 'call-analyses.csv'; l.click(); URL.revokeObjectURL(u); toast('فایل CSV ساخته شد');
  };
  exp.onclick = () => shownCsv(shown);
  const bar = el('div', 'selbar'); bar.hidden = true;
  const cnt = el('b'); const bRe = el('button', 'btn sm primary', 'پردازش مجدد'); const bCsv = el('button', 'btn sm', 'CSV انتخاب‌شده'); const bX = el('button', 'btn sm', 'لغو');
  bar.append(cnt, bRe, bCsv, bX);
  const refreshBar = () => { bar.hidden = !selMode || !picked.size; cnt.textContent = fa.format(picked.size) + ' مورد'; };
  selBtn.onclick = () => { selMode = !selMode; picked.clear(); selBtn.lastChild.textContent = selMode ? 'پایان انتخاب' : 'انتخاب'; draw(); refreshBar(); };
  bX.onclick = () => { picked.clear(); draw(); refreshBar(); };
  bCsv.onclick = () => { shownCsv([...picked.values()]); };
  bRe.onclick = async () => { const items = [...picked.values()]; let ok = 0, fail = 0; bRe.disabled = true; for (const a of items) { const x = await api(`/api/v1/analyses/${a.id}/reprocess`, { method: 'POST' }); if (x.error) fail++; else ok++; } bRe.disabled = false; toast(fa.format(ok) + ' مورد شروع شد' + (fail ? ' · ' + fa.format(fail) + ' ناموفق (صدا روی سرور نیست)' : '')); picked.clear(); draw(); refreshBar(); };
  v.append(sum, tools, chips, holder, exp, bar);
  const draw = () => {
    const q = inp.value.trim(); let rows = all.filter((a) => (gradeF === 'all' || a.grade === gradeF) && (!q || (a.dst_masked || '').includes(q) || sellerName(a).includes(q) || (a.seller_ext || '') === q));
    rows = [...rows].sort((a, b) => sel.value === 'hi' ? (b.overall_score ?? -1) - (a.overall_score ?? -1) : sel.value === 'lo' ? (a.overall_score ?? 101) - (b.overall_score ?? 101) : 0);
    holder.replaceChildren(); shown = rows; exp.hidden = !rows.length;
    if (!rows.length) { holder.append(empty('search', 'موردی پیدا نشد', 'عبارت دیگری را جستجو کنید.')); return; }
    const l = el('div', 'list');
    rows.forEach((a) => {
      const b = el('button', 'item' + (picked.has(a.id) ? ' picked' : '')); if (selMode) b.append(el('span', 'ck' + (picked.has(a.id) ? ' on' : ''))); b.append(a.grade ? el('span', 'mini s-' + a.grade, a.grade) : el('span', 'mini none', '؟'));
      const g = el('div', 'grow'); g.append(el('span', 'nm', sellerName(a)));
      const sub = el('span', 'sb'); sub.append(el('span', 'ltr', a.dst_masked || ''), document.createTextNode('  ' + dateFa(a.call_datetime))); g.append(sub);
      if (a.customer_stage) g.append(el('span', 'chip brand', STAGE[a.customer_stage] || a.customer_stage));
      b.append(g, el('span', 'num', a.overall_score != null ? fa.format(Math.round(a.overall_score)) : '—'));
      b.onclick = () => { if (selMode) { picked.has(a.id) ? picked.delete(a.id) : picked.set(a.id, a); draw(); refreshBar(); return; } chrome.storage.local.set({ focusUid: a.unique_id }); setTab('analysis'); }; l.append(b);
    }); holder.append(l);
  };
  inp.oninput = draw; sel.onchange = draw; draw();
}

/* ---------- کاشی‌های آماری (یکسان در همه‌ی صفحه‌ها) ---------- */
function sdList(rows, emptyText) {
  const l = el('div', 'sd-list'); if (!rows.length) l.append(el('p', 'sd-empty', emptyText || 'موردی نیست.'));
  rows.forEach(([k, val, tone, fn]) => { const r = el(fn ? 'button' : 'div', 'sd-row' + (tone ? ' ' + tone : ''), null, fn ? { type: 'button' } : {}); r.append(el('span', 'sd-k', k), el('b', 'sd-v', val)); if (fn) { r.onclick = fn; r.append(icon('chevron', 'sd-go')); } l.append(r); });
  return l;
}
function statBoard(defs, { active = null, onPick = null } = {}) {
  const wrap = el('section', 'statboard'), row = el('div', 'stats n' + defs.length), panel = el('div', 'sd'); panel.hidden = true;
  let cur = active; const btns = [];
  const paint = () => btns.forEach(([k, b]) => { b.classList.toggle('on', k === cur); b.setAttribute('aria-pressed', String(k === cur)); });
  defs.forEach((d) => {
    const clickable = !!(d.detail || onPick), has = d.n == null ? true : d.n > 0;
    const t = el(clickable ? 'button' : 'div', 'stat ' + (d.tone || 'teal') + (has ? ' has' : ''), null, clickable ? { type: 'button', 'aria-pressed': 'false' } : {});
    const i = el('span', 'si'); i.append(icon(d.icon || 'analysis'));
    t.append(i, el('b', 'sv' + (d.cls ? ' ' + d.cls : ''), String(d.value)), el('small', null, d.label)); if (d.extra) t.append(d.extra);
    if (clickable) {
      t.onclick = () => {
        cur = cur === d.key ? null : d.key; paint();
        if (onPick) { onPick(cur); return; }
        if (!cur) { panel.hidden = true; return; }
        const hd = el('div', 'sd-h'); hd.append(el('b', null, d.label)); const x = el('button', 'sd-x', null, { type: 'button', 'aria-label': 'بستن' }); x.append(icon('x')); x.onclick = () => { cur = null; paint(); panel.hidden = true; }; hd.append(x);
        panel.replaceChildren(hd, d.detail()); panel.hidden = false; panel.classList.remove('pop'); void panel.offsetWidth; panel.classList.add('pop');
      };
      btns.push([d.key, t]);
    }
    row.append(t);
  });
  paint(); wrap.append(row, panel); return wrap;
}

/* ---------- مدیریت سیستم ---------- */
const agoTxt = (at) => { const m = (Date.now() / 1000 - at) / 60; return m < 2 ? 'لحظاتی پیش' : m < 60 ? fa.format(Math.floor(m)) + ' دقیقه پیش' : m < 1440 ? fa.format(Math.floor(m / 60)) + ' ساعت پیش' : fa.format(Math.floor(m / 1440)) + ' روز پیش'; };
const mb = (b) => fa1.format(Math.round(b / 104857.6) / 10) + ' MB';
async function openSystem() {
  clearTimeout(timer); LiveView.stop(); stopWatch(); window.scrollTo(0, 0);
  const v = $('#view'); v.replaceChildren(skeleton());
  const r = await api('/api/v1/system'); v.replaceChildren();
  const back = el('button', 'sys-back'); back.append(icon('arrow'), document.createTextNode('بازگشت')); back.onclick = () => setTab(tab === 'sys' ? 'analysis' : tab);
  const top = el('div', 'sys-top'); top.append(el('h2', null, 'مدیریت سیستم'), back); v.append(top);
  if (r.error) { v.append(errState('دریافت اطلاعات سیستم ممکن نشد', r, openSystem)); return; }
  let d = r.data;
  const card = (ic, title, desc) => { const c = el('section', 'sys-card'); const h = el('div', 'sys-h'); const i = el('span', 'sys-ic'); i.append(icon(ic)); const t = el('div', 'sys-t'); t.append(el('b', null, title), el('span', null, desc)); h.append(i, t); c.append(h); v.append(c); return c; };
  const field = (cap, input) => { const f = el('label', 'sys-f'); f.append(el('small', null, cap), input); return f; };
  const inp = (type, ph, val) => { const x = el('input', 'sys-in', null, { type, placeholder: ph, autocomplete: 'off', spellcheck: 'false' }); if (val != null) x.value = val; if (type !== 'number') x.dir = 'ltr'; return x; };
  const btn = (label, ic, cls, fn) => { const b = el('button', 'btn sm ' + (cls || '')); b.append(icon(ic), document.createTextNode(label)); b.onclick = async () => { b.disabled = true; try { await fn(); } finally { b.disabled = false; } }; return b; };

  /* ۱) پشتیبان‌گیری */
  const bk = d.backup, bc = card('db', 'پشتیبان‌گیری از دیتابیس', 'هر روز خودکار یک نسخه گرفته می‌شود و ' + fa.format(bk.keep) + ' نسخه‌ی آخر نگه داشته می‌شود.');
  const bkBoard = el('div'); bc.append(bkBoard);
  const drawBk = () => { bkBoard.replaceChildren(statBoard([
    { key: 'l', label: 'آخرین نسخه', value: bk.last ? agoTxt(bk.last.at) : '—', icon: 'clock', tone: 'teal', cls: 'sm', detail: () => sdList(bk.items.map((x) => [dateFa(x.at * 1000), mb(x.size), '']), 'هنوز نسخه‌ای نیست.') },
    { key: 'n', label: 'نسخه‌های نگه‌داری‌شده', value: fa.format(bk.count) + ' از ' + fa.format(bk.keep), icon: 'db', tone: 'violet', cls: 'sm' },
    { key: 's', label: 'حجم آخرین نسخه', value: bk.last ? mb(bk.last.size) : '—', icon: 'analysis', tone: 'green', cls: 'sm' },
  ])); };
  drawBk();
  bc.append(btn('پشتیبان‌گیری همین حالا', 'db', 'primary sys-wide', async () => { const x = await api('/api/v1/system/backup', { method: 'POST' }); if (x.error) { toast(x.error); return; } d = x.data; Object.assign(bk, d.backup); drawBk(); toast('نسخه‌ی پشتیبان ساخته شد'); }));

  /* ۲) هشدار تلگرام */
  const al = d.alert, ac = card('send', 'هشدار اعتبار در تلگرام', 'وقتی اعتبار کم یا تمام شود، حتی بدون باز بودن کروم پیام می‌رسد (نهایتاً هر ۱۲ ساعت یک بار).');
  const sw = el('button', 'sys-sw' + (al.enabled ? ' on' : ''), null, { type: 'button', role: 'switch', 'aria-checked': String(!!al.enabled) }); sw.append(el('i'), el('span', null, 'ارسال هشدار'));
  let on = !!al.enabled; sw.onclick = () => { on = !on; sw.classList.toggle('on', on); sw.setAttribute('aria-checked', String(on)); };
  const tok = inp('password', al.token_hint ? 'ذخیره‌شده (' + al.token_hint + ') — برای تغییر، توکن تازه بنویسید' : 'توکن ربات (از BotFather)');
  const chat = inp('text', 'شناسه‌ی عددی چت (از ربات userinfobot)', al.chat_id);
  const thr = inp('number', '', String(al.threshold)); thr.min = '0.1'; thr.step = '0.5'; thr.dir = 'ltr';
  ac.append(sw, field('توکن ربات', tok), field('شناسه‌ی چت', chat), field('هشدار وقتی موجودی کمتر از این مقدار (دلار) شد', thr));
  const row = el('div', 'sys-row');
  const save = async () => { const x = await api('/api/v1/system/alert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: on, token: tok.value.trim() || null, chat_id: chat.value.trim(), threshold: parseFloat(thr.value) || 1 }) }); if (x.error) { toast(x.error); return false; } tok.value = ''; tok.placeholder = 'ذخیره‌شده (' + x.data.alert.token_hint + ') — برای تغییر، توکن تازه بنویسید'; toast('تنظیمات هشدار ذخیره شد'); return true; };
  row.append(btn('ذخیره', 'check', 'primary', save), btn('پیام آزمایشی', 'send', '', async () => { if (!(await save())) return; const x = await api('/api/v1/system/alert/test', { method: 'POST' }); toast(x.error || 'پیام آزمایشی ارسال شد'); }));
  ac.append(row);

  /* ۳) کلید API */
  const kc = card('key', 'کلید API', 'کلید فعلی: ' + (d.key.hint || 'ندارد') + (d.key.from_panel ? ' (تنظیم‌شده از پنل)' : ' (از فایل تنظیمات سرور)') + '. کلید جدید ابتدا بررسی می‌شود؛ اگر معتبر نبود، کلید قبلی دست‌نخورده می‌ماند.');
  const nk = inp('password', 'کلید جدید را اینجا بچسبانید');
  kc.append(field('کلید جدید', nk), btn('بررسی و جایگزینی', 'refresh', 'primary sys-wide', async () => { if (!nk.value.trim()) { toast('کلید را وارد کنید.'); return; } const x = await api('/api/v1/system/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: nk.value.trim() }) }); if (x.error) { toast(x.error); return; } nk.value = ''; toast('کلید جایگزین شد ✓'); refreshConn(); openSystem(); }));
}

/* ---------- گزارش هفتگی مدیر ---------- */
async function weeklyCard(v) {
  let days = 7; const box = el('section', 'weekly'); v.append(secHead('doc', 'گزارش مدیر'), box);
  const draw = async () => {
    box.replaceChildren(el('div', 'skel', null, { style: 'height:120px' }));
    const r = await api('/api/v1/report/weekly?days=' + days); box.replaceChildren();
    const top = el('div', 'wk-top'); const seg = el('div', 'seg-ctl', null, { role: 'group', 'aria-label': 'بازه' });
    [[7, '۷ روز'], [30, '۳۰ روز']].forEach(([k, t]) => { const b = el('button', null, t, { 'aria-pressed': k === days }); b.onclick = () => { days = k; draw(); }; seg.append(b); });
    const dl = el('button', 'btn sm primary'); dl.append(icon('download'), document.createTextNode('دریافت Word'));
    dl.onclick = async () => { dl.disabled = true; try { const cfg = await chrome.storage.local.get(['backendUrl', 'token']); const x = await fetch(cfg.backendUrl.replace(/\/$/, '') + '/api/v1/report/weekly.docx?days=' + days, { headers: { Authorization: 'Bearer ' + cfg.token } }); if (!x.ok) throw new Error(); const u = URL.createObjectURL(await x.blob()); const a = el('a'); a.href = u; a.download = `report-${days}d.docx`; a.click(); URL.revokeObjectURL(u); toast('گزارش Word ساخته شد'); } catch { toast('ساخت گزارش ممکن نشد'); } dl.disabled = false; };
    top.append(seg, dl); box.append(top);
    if (r.error) { box.append(el('p', 'note', r.error)); return; }
    const d = r.data, delta = d.avg != null && d.prev_avg != null ? Math.round((d.avg - d.prev_avg) * 10) / 10 : null;
    const dv = (x) => (x == null ? '—' : (x > 0 ? '▲ ' : x < 0 ? '▼ ' : '● ') + fa1.format(Math.abs(x)));
    box.append(statBoard([
      { key: 'c', label: 'تماس تحلیل‌شده', value: fa.format(d.calls), icon: 'phone', tone: 'teal', detail: () => sdList(d.sellers.map((s) => [s.name, fa.format(s.calls) + ' تماس', ''])) },
      { key: 'a', label: 'میانگین امتیاز', value: d.avg == null ? '—' : fa1.format(d.avg), icon: 'trend', tone: 'violet', detail: () => sdList(d.sellers.map((s) => [s.name, s.avg == null ? '—' : fa1.format(s.avg), s.avg >= 70 ? 'good' : s.avg < 50 ? 'bad' : ''])) },
      { key: 'd', label: 'تغییر نسبت به قبل', value: dv(delta), icon: 'analysis', tone: delta > 0 ? 'green' : delta < 0 ? 'red' : 'teal', detail: () => sdList(d.sellers.map((s) => [s.name, dv(s.delta), s.delta > 0 ? 'good' : s.delta < 0 ? 'bad' : ''])) },
    ]));
    if (!d.sellers.length) { box.append(el('p', 'note', 'در این بازه تماس تحلیل‌شده‌ای نیست.')); return; }
    const tg = el('button', 'wk-toggle', null, { 'aria-expanded': 'false' }); const tl = el('span', null, 'نمایش تحلیل کارشناس‌ها (ویژه‌ی مدیر)'); const ch = icon('chevron'); ch.classList.add('wk-ch'); tg.append(icon('doc'), tl, ch);
    const det = el('div', 'wk-det'); det.hidden = true; box.append(tg, det);
    tg.onclick = () => { const o = det.hidden; det.hidden = !o; tg.setAttribute('aria-expanded', String(o)); tl.textContent = o ? 'پنهان کردن تحلیل کارشناس‌ها' : 'نمایش تحلیل کارشناس‌ها (ویژه‌ی مدیر)'; };
    d.sellers.forEach((s) => {
      const c = el('div', 'wk-card'); const h = el('div', 'wk-h'); const av = el('span', 'fc-av', (s.name.replace(/^(داخلی|خانم|آقای)\s*/, '')[0] || '؟')); const nm = el('div', 'fc-nm'); nm.append(el('b', null, s.name), el('span', 'sb', fa.format(s.calls) + ' تماس'));
      const sc = el('div', 'wk-sc'); sc.append(el('b', null, s.avg == null ? '—' : fa.format(Math.round(s.avg))), el('small', 'trend ' + (s.delta > 0 ? 'up' : s.delta < 0 ? 'down' : ''), s.delta == null ? '' : (s.delta > 0 ? '▲ ' : s.delta < 0 ? '▼ ' : '') + fa1.format(Math.abs(s.delta))));
      h.append(av, nm, sc); c.append(h);
      const pill = (arr, cls, cnt) => { const w = el('div', 'crit-list'); arr.forEach(([n, x]) => { const pc = cnt ? Math.max(4, Math.min(100, x / cnt * 100)) : Math.max(4, Math.min(100, x > 10 ? x : x * 10)); const r = el('div', 'crit ' + cls); const h = el('div', 'crit-h'); h.append(el('span', 'crit-n', n), el('b', 'crit-v', cnt ? fa.format(x) + ' از ' + fa.format(cnt) : fa1.format(x))); const bar = el('div', 'crit-bar'); const f = el('i'); f.style.width = pc + '%'; bar.append(f); r.append(h, bar); w.append(r); }); return w; };
      if (s.repeated_weak.length) { c.append(el('small', 'wk-k bad', 'نقطه‌ضعف تکراری')); c.append(pill(s.repeated_weak, 'bad', s.calls)); }
      if (s.weakest.length) { c.append(el('small', 'wk-k', 'ضعیف‌ترین معیارها')); c.append(pill(s.weakest, 'warm')); }
      if (s.strongest.length) { c.append(el('small', 'wk-k', 'قوی‌ترین معیارها')); c.append(pill(s.strongest, 'brand')); }
      if (s.coaching.length) { const ol = el('div', 'wk-co'); s.coaching.forEach((t, i) => { const q = el('div', 'co-i'); q.append(el('span', 'co-n', fa.format(i + 1))); const x = el('div', 'co-x'); if (t.t) x.append(el('b', null, t.t)); x.append(el('span', null, t.d)); q.append(x); ol.append(q); }); c.append(el('small', 'wk-k', 'پیشنهاد کوچینگ'), ol); }
      det.append(c);
    });
  };
  await draw();
}

/* ---------- مقایسه ---------- */
function spark(vals) {
  const NS = 'http://www.w3.org/2000/svg', W = 120, H = 28, lo = Math.min(...vals), hi = Math.max(...vals), rg = Math.max(1, hi - lo);
  const sv = document.createElementNS(NS, 'svg'); sv.setAttribute('viewBox', `0 0 ${W} ${H}`); sv.setAttribute('class', 'spark'); sv.setAttribute('aria-hidden', 'true');
  const pts = vals.map((x, i) => [W - (i / (vals.length - 1)) * (W - 4) - 2, H - 3 - ((x - lo) / rg) * (H - 6)]);
  const pl = document.createElementNS(NS, 'polyline'); pl.setAttribute('points', pts.map((p) => p.join(',')).join(' ')); sv.append(pl);
  const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', pts[pts.length - 1][0]); c.setAttribute('cy', pts[pts.length - 1][1]); c.setAttribute('r', 2.6); sv.append(c);
  return sv;
}
async function renderCompare() {
  const v = $('#view'); v.replaceChildren(skeleton());
  const [r, hist] = await Promise.all([api('/api/v1/sellers/stats'), api('/api/v1/analyses?limit=200&status=done')]); v.replaceChildren();
  const byS = {}; ((hist.data && hist.data.items) || []).filter((x) => x.overall_score != null).sort((x, y) => String(x.call_datetime).localeCompare(String(y.call_datetime))).forEach((x) => (byS[x.seller_ext] = byS[x.seller_ext] || []).push(x.overall_score));
  if (r.error) { v.append(errState('دریافت آمار ممکن نشد', r, renderCompare)); return; }
  if (!r.data.length) { v.append(empty('compare', 'هنوز داده‌ی کافی نیست', 'بعد از تحلیل چند تماس، رتبه‌بندی فروشنده‌ها اینجا می‌آید.')); return; }
  const cmpTop = r.data.slice().sort((x, y) => y.avg_score - x.avg_score)[0], cmpCalls = r.data.reduce((m, x) => m + x.calls, 0);
  const cmpAvg = cmpCalls ? r.data.reduce((m, x) => m + x.avg_score * x.calls, 0) / cmpCalls : null;
  v.append(statBoard([
    { key: 'sl', label: 'فروشنده', value: fa.format(r.data.length), n: r.data.length, icon: 'user', tone: 'teal' },
    { key: 'cl', label: 'تماس تحلیل‌شده', value: fa.format(cmpCalls), n: cmpCalls, icon: 'analysis', tone: 'violet' },
    { key: 'av', label: 'میانگین کل', value: cmpAvg == null ? '—' : fa.format(Math.round(cmpAvg)), n: cmpAvg, icon: 'trend', tone: 'amber' },
    { key: 'bs', label: 'بهترین: ' + sellerName(cmpTop), value: fa.format(Math.round(cmpTop.avg_score)), n: cmpTop.avg_score, icon: 'check', tone: 'green' },
  ]));
  await weeklyCard(v);
  v.append(secHead('compare', 'میانگین امتیاز فروشنده‌ها')); const l = el('div', 'list');
  r.data.forEach((s, i) => {
    const row = el('button', 'bar-row'); row.title = 'نمایش تماس‌های این فروشنده'; row.onclick = () => { histSeed = sellerName(s); setTab('history'); }; row.append(el('span', 'rk', ['🥇', '🥈', '🥉'][i] || fa.format(i + 1)));
    const g = el('div'); g.append(el('div', 'nm', sellerName(s)), el('div', 'sb', fa.format(s.calls) + ' تماس تحلیل‌شده', { style: 'font-size:12.5px;color:var(--text-2)' }));
    const bt = el('div', 'bt'), f = el('i'); bt.append(f); g.append(bt); requestAnimationFrame(() => requestAnimationFrame(() => { f.style.width = Math.round(s.avg_score) + '%'; }));
    const ser = byS[s.seller_ext] || [];
    if (ser.length >= 2) { g.append(spark(ser)); const half = Math.ceil(ser.length / 2), a1 = ser.slice(0, half).reduce((m, x) => m + x, 0) / half, a2 = ser.slice(half).reduce((m, x) => m + x, 0) / (ser.length - half), d = Math.round(a2 - a1); g.append(el('span', 'trend ' + (d > 1 ? 'up' : d < -1 ? 'down' : ''), (d > 1 ? '▲ ' : d < -1 ? '▼ ' : '● ') + fa.format(Math.abs(d)) + ' امتیاز نسبت به نیمه‌ی اول')); }
    row.append(g, el('span', 'num', fa.format(Math.round(s.avg_score)))); l.append(row);
  });
  v.append(l, el('p', 'fine', 'میانگین امتیازِ همه‌ی تماس‌های تحلیل‌شده‌ی هر فروشنده. برای نتیجه‌ی قابل‌اتکا، دست‌کم چند تماس لازم است.'));
}

/* ---------- نیازمند توجه ---------- */
const agoFa = (d) => (d < 1 ? 'امروز' : d < 2 ? 'دیروز' : fa.format(Math.floor(d)) + ' روز پیش');
function doneBox() {
  const wrap = el('div', 'dn-wrap'); const tg = el('button', 'wk-toggle', null, { 'aria-expanded': 'false' }); const tl = el('span', null, 'انجام‌شده‌ها (بازگردانی)'); const ch = icon('chevron'); ch.classList.add('wk-ch'); tg.append(icon('undo'), tl, ch);
  const det = el('div', 'wk-det'); det.hidden = true; wrap.append(tg, det); let loaded = false;
  tg.onclick = async () => {
    const o = det.hidden; det.hidden = !o; tg.setAttribute('aria-expanded', String(o)); if (!o || loaded) return; loaded = true; det.replaceChildren(el('div', 'skel', null, { style: 'height:70px' }));
    const r = await api('/api/v1/followups?days=30&done=1'); det.replaceChildren(); if (r.error) { det.append(el('p', 'note', r.error)); loaded = false; return; }
    const all = [...(r.data.followups || []).map((x) => ({ ...x, lbl: 'پیگیری' })), ...(r.data.objections || []).map((x) => ({ ...x, lbl: 'اعتراض' }))];
    if (!all.length) { det.append(el('p', 'sd-empty', 'هنوز موردی «انجام‌شده» ثبت نشده است.')); return; }
    all.forEach((a) => { const row = el('div', 'dn-row'); const nm = el('div', 'dn-nm'); nm.append(el('b', null, a.seller_name || (a.seller_ext ? 'داخلی ' + a.seller_ext : '—')), el('span', null, a.lbl + ' · ' + (a.what || a.quote || a.type || a.when || '')));
      const u = el('button', 'btn sm'); u.append(icon('undo'), document.createTextNode('بازگردانی')); u.onclick = async () => { u.disabled = true; const x = await api(`/api/v1/followups/${a.id}/${a.kind}/done`, { method: 'DELETE' }); if (x.error) { toast(x.error); u.disabled = false; return; } row.classList.add('gone'); attCache = null; toast('به لیست پیگیری‌ها برگشت'); setTimeout(() => renderAttention(), 350); };
      row.append(nm, u); det.append(row); });
  };
  return wrap;
}
let attFilter = null, attCache = null;
async function renderAttention(reuse) {
  const v = $('#view'); if (!(reuse === true && attCache)) v.replaceChildren(skeleton());
  const [done, failed, fu] = reuse === true && attCache ? attCache : await Promise.all([api('/api/v1/analyses?limit=200&status=done'), api('/api/v1/analyses?limit=30&status=failed'), api('/api/v1/followups?days=30')]); attCache = [done, failed, fu];
  v.replaceChildren();
  if (done.error) { v.append(errState('دریافت اطلاعات ممکن نشد', done, renderAttention)); return; }
  const items = done.data.items, low = items.filter((a) => a.overall_score != null && a.overall_score < 50).sort((a, b) => a.overall_score - b.overall_score).slice(0, 15);
  const fails = (failed.data && failed.data.items) || [], F = (fu.data && fu.data.followups) || [], O = (fu.data && fu.data.objections) || [];
  const open = (a) => { chrome.storage.local.set({ focusUid: a.unique_id }); setTab('analysis'); };
  const who = (a) => sellerName({ seller_name: a.seller_name, seller_ext: a.seller_ext });
  const total = low.length + fails.length + F.length + O.length;
  v.append(statBoard([{ key: 'fu', label: 'پیگیری باز', value: fa.format(F.length), n: F.length, icon: 'bell', tone: 'amber' }, { key: 'ob', label: 'اعتراض بی‌پاسخ', value: fa.format(O.length), n: O.length, icon: 'flag', tone: 'rose' }, { key: 'low', label: 'امتیاز پایین', value: fa.format(low.length), n: low.length, icon: 'trend', tone: 'violet' }, { key: 'fail', label: 'ناموفق', value: fa.format(fails.length), n: fails.length, icon: 'alert', tone: 'red' }], { active: attFilter, onPick: (k) => { attFilter = k; renderAttention(true); } }));
  const show = (k) => !attFilter || attFilter === k;
  if (attFilter && !({ fu: F, ob: O, low, fail: fails }[attFilter] || []).length) { v.append(empty('check', 'موردی نیست', 'در این دسته موردی وجود ندارد.')); return; }
  if (!total) { v.append(empty('check', 'همه‌چیز مرتب است', 'پیگیری باز، اعتراض بی‌پاسخ، تماس ضعیف یا پردازش ناموفقی وجود ندارد.')); v.append(doneBox()); return; }
  const card = (a, kind, lines) => {
    const late = a.age_days >= 2, c = el('div', 'fcard fu' + (late ? ' late' : '')); const top = el('div', 'fc-h');
    const av = el('span', 'fc-av', (who(a).replace(/^(داخلی|خانم|آقای)\\s*/, '')[0] || '؟')); const nm = el('div', 'fc-nm'); nm.append(el('b', null, who(a)));
    const m = el('div', 'ec-meta'); m.append(el('span', 'mc ltr', a.dst_masked || ''), el('span', 'mc' + (late ? ' late' : ''), agoFa(a.age_days))); nm.append(m);
    top.append(av, nm); if (late) { const lt = el('span', 'late-tag'); lt.append(icon('clock'), document.createTextNode('دیرکرد')); top.append(lt); } c.append(top);
    const ic = { when: 'clock', what: 'doc', q: 'flag' };
    lines.forEach(([cls, t]) => { if (!t) return; const r = el('div', 'fu-l ' + cls); const i = el('span', 'fu-i'); i.append(icon(ic[cls] || 'doc')); r.append(i, el('span', 'fu-t', t)); c.append(r); });
    const row = el('div', 'fu-act'); const d = el('button', 'btn primary fu-done'); d.append(icon('check'), document.createTextNode('انجام شد')); d.onclick = async () => { d.disabled = true; const x = await api(`/api/v1/followups/${a.id}/${kind}/done`, { method: 'POST' }); if (x.error) { toast(x.error); d.disabled = false; return; } if (attCache && attCache[2] && attCache[2].data) { const fd = attCache[2].data; fd.followups = (fd.followups || []).filter((z) => !(z.id === a.id && z.kind === kind)); fd.objections = (fd.objections || []).filter((z) => !(z.id === a.id && z.kind === kind)); } c.classList.add('gone'); setTimeout(() => { c.remove(); toast('ثبت شد'); }, 260); };
    const o = el('button', 'ib', null, { title: 'باز کردن تماس', 'aria-label': 'باز کردن تماس' }); o.append(icon('eye')); o.onclick = () => open(a);
    row.append(d, o); c.append(row); return c;
  };
  if (F.length && show('fu')) { v.append(secHead('bell', 'پیگیری‌های باز')); const l = el('div', 'fstack'); F.forEach((a) => l.append(card(a, 'followup', [['when', a.when], ['what', a.what]]))); v.append(l); }
  if (O.length && show('ob')) { v.append(secHead('flag', 'اعتراض‌های بی‌پاسخ')); const l = el('div', 'fstack'); O.forEach((a) => l.append(card(a, a.kind, [['q', a.quote ? '«' + a.quote + '»' : ''], ['what', (a.type ? 'نوع اعتراض: ' + a.type : '') + (a.timestamp ? ' · دقیقه ' + a.timestamp : '')]]))); v.append(l); }
  const row = (a, tag) => { const c = el('button', 'lowcard'); const sc = Math.round(a.overall_score), tone = sc < 35 ? 'r' : 'o';
    const ring = el('span', 'lc-sc ' + tone); ring.style.setProperty('--p', Math.max(4, sc) + '%'); const n = el('b', null, fa.format(sc)); ring.append(n);
    const info = el('div', 'lc-in'); const top = el('div', 'lc-top'); top.append(el('b', null, sellerName(a)), a.grade ? el('span', 'mini s-' + a.grade, a.grade) : '');
    const mt = el('div', 'ec-meta'); mt.append(el('span', 'mc ltr', a.dst_masked || ''), el('span', 'mc', dateFa(a.call_datetime)));
    const tg = el('span', 'lc-tag'); tg.append(icon('bulb'), document.createTextNode(tag)); info.append(top, mt, tg);
    c.append(ring, info, icon('chevron', 'lc-go')); c.onclick = () => open(a); return c; };
  if (show('fu') || show('ob')) v.append(doneBox());
  if (low.length && show('low')) { v.append(secHead('trend', 'تماس‌های با امتیاز پایین')); const l = el('div', 'fstack'); low.forEach((a) => l.append(row(a, 'نیاز به کوچینگ'))); v.append(l); }
  if (fails.length && show('fail')) {
    v.append(secHead('alert', 'پردازش ناموفق'));
    const groups = new Map(); fails.forEach((a) => { const i = errInfo(a.error_code, a.error_message); if (!groups.has(i.t)) groups.set(i.t, { i, items: [] }); groups.get(i.t).items.push(a); });
    const stack = el('div', 'fstack');
    groups.forEach(({ i, items }) => {
      const g = el('section', 'fgroup'); const hd = el('div', 'fg-h'); const ic = el('span', 'ec-ic'); ic.append(icon(i.ic));
      const tx = el('div', 'fg-tx'); tx.append(el('b', null, i.t), el('span', null, i.h)); hd.append(ic, tx, el('span', 'fg-n', fa.format(items.length))); g.append(hd);
      const list = el('div', 'fg-list');
      const retry = async (a, c) => { const x = await api(`/api/v1/analyses/${a.id}/reanalyze`, { method: 'POST' }); if (x.error) { toast(x.error); return false; } c.classList.add('gone'); setTimeout(() => c.remove(), 260); return true; };
      items.forEach((a) => {
        const r = el('div', 'fg-row'); const nm = el('div', 'fg-nm'); nm.append(el('b', null, who(a)));
        const mt = el('div', 'ec-meta'); mt.append(el('span', 'mc ltr', a.dst_masked || ''), el('span', 'mc', dateFa(a.call_datetime))); nm.append(mt);
        const bt = el('div', 'fg-bt'); const rt = el('button', 'ib primary', null, { title: 'تحلیل مجدد', 'aria-label': 'تحلیل مجدد' }); rt.append(icon('refresh'));
        rt.onclick = async () => { rt.disabled = true; if (await retry(a, r)) toast('تحلیل مجدد شروع شد'); else rt.disabled = false; };
        const o = el('button', 'ib', null, { title: 'باز کردن', 'aria-label': 'باز کردن' }); o.append(icon('eye')); o.onclick = () => open(a);
        bt.append(rt, o); r.append(nm, bt); list.append(r);
      });
      g.append(list);
      if (items.length > 1) { const all = el('button', 'btn sm primary fg-all'); all.append(icon('refresh'), document.createTextNode('تحلیل مجدد همه (' + fa.format(items.length) + ')'));
        all.onclick = async () => { all.disabled = true; let ok = 0; for (const a of items) { const r = [...list.children][items.indexOf(a)]; if (await retry(a, r)) ok++; } toast(fa.format(ok) + ' تحلیل مجدد شروع شد'); all.remove(); };
        g.append(all); }
      stack.append(g);
    });
    v.append(stack);
  }
}

/* ---------- ناوبری ---------- */
/* ---------- انتخاب تماس ---------- */
let cpFrom = null, cpTo = null, cpExt = null, cpKind = null, cpSel = new Set(), SRV_SELLERS = null, cpCal = null;
let cpSearching = null, cpErr = null; const cpSearched = {};
const CP_GROUPS = [['mobile', 'شماره‌های شخصی', 'mobile'], ['landline', 'شماره‌های ثابت', 'building'], ['other', 'سایر شماره‌ها', 'phone']];
const CP_ERR = { not_monitoring: 'صفحه‌ی «ضبط مکالمات» پنل باز نشد.', no_table: 'جدول «ضبط مکالمات» در پاسخ پنل پیدا نشد (شاید نشست پنل منقضی شده؛ یک بار وارد پنل شوید).', unknown: 'نسخه‌ی افزونه هنوز به‌روز نشده؛ در chrome://extensions دکمه‌ی ری‌لود افزونه را بزنید و دوباره امتحان کنید.', no_content: 'افزونه در تب پنل فعال نیست؛ تب پنل را یک بار رفرش کنید.', open_failed: 'باز کردن پنل تلفنی ممکن نشد (اتصال/گواهی را بررسی کنید).', exception: 'در جستجوی پنل خطایی رخ داد.' };
const cpKey = () => cpFrom + '_' + cpTo + '_' + (cpExt && /^\d+$/.test(cpExt) ? cpExt : '');
/** از افزونه می‌خواهیم بازه را در پنل تلفنی جستجو کند؛ نتیجه از طریق storage می‌آید و فهرست خودش تازه می‌شود. */
let cpQueued = false;
const cpAllLoaded = () => !!cpSearched[cpFrom + '_' + cpTo + '_'];
async function cpSearch() {
  if (cpSearching) { cpQueued = true; return; } const key = cpKey(); cpSearching = key; cpErr = null; renderCalls();
  let r; try { r = await call('PANEL_SEARCH', { from: cpFrom, to: cpTo, ext: cpExt && /^\d+$/.test(cpExt) ? cpExt : '' }); } catch (e) { r = { ok: false, error: 'exception', detail: String(e && e.message || e) }; }
  cpSearching = null; if (r && r.ok) cpSearched[key] = { t: Date.now(), n: r.n }; else cpErr = { key, ...(r || { error: 'exception' }) };
  if (cpQueued) { cpQueued = false; if (!cpSearched[cpKey()] && !(cpExt && cpAllLoaded())) { cpSearch(); return; } }
  if (tab === 'calls') renderCalls();
}
function cpSetRange(f, t, search = true) { if (f > t) [f, t] = [t, f]; cpFrom = f; cpTo = t; cpSel.clear(); cpErr = null; cpCal = null; renderCalls(); if (search && !cpSearched[cpKey()]) setTimeout(cpSearch, 60); }
function cpPresets(today) {
  const C = CACalls, j = C.jparts(today), m0 = C.j2g(j.y, j.m, 1), pm = j.m === 1 ? [j.y - 1, 12] : [j.y, j.m - 1];
  return [['امروز', today, today], ['دیروز', C.shiftDay(today, -1), C.shiftDay(today, -1)], ['۷ روز اخیر', C.shiftDay(today, -6), today], ['این ماه', m0, today], ['ماه قبل', C.j2g(pm[0], pm[1], 1), C.j2g(pm[0], pm[1], C.jMonthLen(pm[0], pm[1]))]];
}
const toFa = (x) => String(x).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
const jFull = (key) => { const p = CACalls.jparts(key); return `${toFa(p.d)} ${CACalls.JMONTHS[p.m - 1]} ${toFa(p.y)}`; };
const jNum = (key) => toFa(CACalls.jalaliStr(key));
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000) + 1;
function cpCalendar(today) {
  const C = CACalls, cal = cpCal, box = el('div', 'jc');
  const nb = (txt, aria, fn) => { const b = el('button', 'jc-nb', txt, { type: 'button', 'aria-label': aria }); b.onclick = fn; return b; };
  const step = (dm, dy = 0) => { let m = cal.m + dm, y = cal.y + dy; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } cal.m = m; cal.y = y; renderCalls(); };
  const hd = el('div', 'jc-hd'); hd.append(nb('»', 'سال قبل', () => step(0, -1)), nb('›', 'ماه قبل', () => step(-1)), el('b', null, `${C.JMONTHS[cal.m - 1]} ${toFa(cal.y)}`), nb('‹', 'ماه بعد', () => step(1)), nb('«', 'سال بعد', () => step(0, 1)));
  box.append(hd);
  const g = el('div', 'jc-grid'); ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'].forEach((d, i) => g.append(el('span', 'jc-w' + (i === 6 ? ' fri' : ''), d)));
  for (let i = 0; i < C.jFirstDow(cal.y, cal.m); i++) g.append(el('span', 'jc-e'));
  const lo = cal.a, hi = cal.b || cal.a;
  for (let d = 1; d <= C.jMonthLen(cal.y, cal.m); d++) {
    const key = C.j2g(cal.y, cal.m, d), b = el('button', 'jc-d', toFa(d), { type: 'button' });
    if (key > today) b.disabled = true; if (key === today) b.classList.add('today');
    if (lo && key >= lo && key <= hi) b.classList.add('in'); if (key === lo) b.classList.add('s'); if (key === hi && cal.b) b.classList.add('e');
    b.onclick = () => {
      if (cal.f === 'from') { cal.a = key; if (!cal.b || cal.b < key) cal.b = key; cal.f = 'to'; }
      else { if (key < cal.a) { cal.b = cal.a; cal.a = key; } else cal.b = key; cal.f = 'from'; }
      renderCalls();
    };
    g.append(b);
  }
  box.append(g);
  const ft = el('div', 'jc-ft'); const ok = el('button', 'btn primary sm', 'اعمال بازه', { type: 'button' }); ok.onclick = () => cpSetRange(cal.a, cal.b || cal.a);
  const cn = el('button', 'btn ghost sm', 'بستن', { type: 'button' }); cn.onclick = () => { cpCal = null; renderCalls(); };
  ft.append(el('small', null, `${toFa(dayDiff(cal.a, cal.b || cal.a))} روز · ${jFull(cal.a)} تا ${jFull(cal.b || cal.a)}`), cn, ok); box.append(ft);
  return box;
}
async function renderCalls() {
  const v = $('#view'); if (!v.querySelector('.cp-day')) v.replaceChildren(skeleton());
  const cfg = await chrome.storage.local.get(['calls', 'cdr', 'jobs', 'minSeconds', 'confirmBulkOver']);
  if (SRV_SELLERS === null) { SRV_SELLERS = {}; try { const r = await api('/api/v1/system'); if (r && r.data && r.data.config) SRV_SELLERS = r.data.config.sellers || {}; } catch (_) { /* بدون اتصال: نام‌های پیش‌فرض */ } }
  if (tab !== 'calls') return;
  const C = CACalls, calls = cfg.calls || {}, jobs = cfg.jobs || {}, minSec = 60, today = C.dayKey(Date.now() / 1000);
  const nm = (e) => C.extName(e, SELLERS, SRV_SELLERS);
  if (!cpFrom) { cpFrom = cpTo = today; }
  const multi = cpFrom !== cpTo;
  const r = C.build(calls, cfg.cdr, { from: cpFrom, to: cpTo, ext: cpExt, minSec });
  const rangeExts = C.build(calls, cfg.cdr, { from: cpFrom, to: cpTo, minSec }).exts;
  const knownExts = new Set([...Object.keys(C.DEFAULT_EXTS), ...Object.keys(SELLERS), ...Object.keys(SRV_SELLERS || {}), ...Object.keys(rangeExts)]);
  const st = (uid) => { const j = jobs[uid]; if (!j) return null; if (j.state === 'done') return 'done'; if (['queued', 'downloading', 'uploading', 'processing'].includes(j.state)) return 'live'; return j.state === 'error' ? 'err' : null; };
  const canPick = (it) => { const k = st(it.uid); return k !== 'done' && k !== 'live'; };
  v.replaceChildren();
  const busy = cpSearching === cpKey();

  /* بازه: فیلدهای «از» و «تا» + تقویم شمسی */
  const hero = el('section', 'cp-day');
  const sub = busy ? 'در حال جستجو در پنل تلفنی…' : r.total ? `${fa.format(r.total)} تماس قابل‌تحلیل` + (cpSearched[cpKey()] && cpSearched[cpKey()].n != null ? ` از ${fa.format(cpSearched[cpKey()].n)} ضبط` : '') + (cpExt ? ' · ' + nm(cpExt) : '') : cpSearched[cpKey()] ? 'تماس قابل‌تحلیلی پیدا نشد' + (cpSearched[cpKey()].n != null ? ` (${fa.format(cpSearched[cpKey()].n)} ضبط از پنل خوانده شد)` : '') : 'برای دیدن تماس‌ها جستجو کنید';
  const top = el('div', 'cp-top'); top.append(el('small', 'cp-cap', 'بازه‌ی زمانی'), el('span', 'cp-badge', toFa(dayDiff(cpFrom, cpTo)) + ' روز'));
  const open = (f) => { const k = f === 'to' ? cpTo : cpFrom, p = C.jparts(k); cpCal = cpCal && cpCal.f === f ? null : { y: p.y, m: p.m, a: cpFrom, b: cpTo, f }; renderCalls(); };
  const fld = (f, lab, key) => { const b = el('button', 'cp-fld' + (cpCal && cpCal.f === f ? ' on' : ''), null, { type: 'button', 'aria-expanded': String(!!cpCal) }); b.append(el('small', null, lab), el('b', null, jNum(key))); b.onclick = () => open(f); return b; };
  const row = el('div', 'cp-flds'); const arr = el('span', 'cp-arr'); arr.append(icon('arrow'));
  row.append(fld('from', 'از', cpFrom), arr, fld('to', 'تا', cpTo), el('span', 'cp-badge', toFa(dayDiff(cpFrom, cpTo)) + ' روز'));
  const st2 = el('div', 'cp-state' + (busy ? ' busy' : '')); if (busy) st2.append(el('i', 'cp-dot')); st2.append(document.createTextNode(sub));
  row.title = `${jFull(cpFrom)} تا ${jFull(cpTo)}`; hero.append(row, st2); v.append(hero);
  const pre = el('div', 'cp-presets');
  cpPresets(today).forEach(([t, f, e]) => { const b = el('button', 'fchip', t, { type: 'button', 'aria-pressed': String(cpFrom === f && cpTo === e) }); b.onclick = () => cpSetRange(f, e); pre.append(b); });
  v.append(pre);

  /* جستجو در پنل */
  const sb = el('div', 'cp-search');
  const go = el('button', 'btn primary', null, { type: 'button' }); go.disabled = !!cpSearching; go.append(icon(busy ? 'clock' : 'refresh'), document.createTextNode(busy ? 'در حال جستجو…' : (cpSearched[cpKey()] ? 'به‌روزرسانی از پنل تلفنی' : 'جستجوی این بازه در پنل تلفنی'))); go.onclick = () => cpSearch();
  sb.append(go); if (busy) { sb.append(el('div', 'cp-prog')); sb.append(el('small', 'cp-pt', 'در حال اتصال به پنل…')); } v.append(sb);
  if (cpErr && cpErr.key === cpKey()) {
    const eb = el('div', 'cp-err'); eb.append(el('b', null, CP_ERR[cpErr.error] || 'جستجو ناموفق بود.'));
    if (cpErr.form) { const d = el('details'); d.append(el('summary', null, 'جزئیات فنی (برای ارسال به سازنده)')); const pr = el('pre', 'ltr', JSON.stringify(cpErr.form, null, 1)); const cp = el('button', 'btn sm', 'کپی'); cp.type = 'button'; cp.onclick = () => navigator.clipboard.writeText(pr.textContent).then(() => toast('کپی شد.')); d.append(cp, pr); eb.append(d); }
    else if (cpErr.detail) eb.append(el('small', 'ltr', cpErr.detail));
    v.append(eb);
  }
  if (!cpSearched[cpKey()] && !cpSearching && !r.total && !(cpErr && cpErr.key === cpKey())) setTimeout(() => { if (tab === 'calls' && !cpSearching && !cpSearched[cpKey()]) cpSearch(); }, 150);

  /* داخلی */
  v.append(secHead('user', 'کارشناس (داخلی)'));
  const ech = el('div', 'cp-exts'); const totalAll = Object.values(rangeExts).reduce((a, b) => a + b, 0);
  const mkE = (key, label, n) => { const b = el('button', 'ex' + (n ? '' : ' zero'), null, { type: 'button', 'aria-pressed': String((cpExt || null) === key) }); const [nmPart, exPart] = String(label).split(' · '); const tt = el('span', 'ex-t'); tt.append(el('b', null, nmPart)); if (exPart) tt.append(el('small', null, 'داخلی ' + toFa(exPart))); b.append(tt, el('span', 'ex-n', fa.format(n))); b.onclick = () => { cpExt = key; cpSel.clear(); renderCalls(); if (key && /^\d+$/.test(key) && !cpSearched[cpKey()] && !cpAllLoaded()) setTimeout(cpSearch, 60); }; return b; };
  ech.append(mkE(null, 'همه', totalAll));
  [...knownExts].filter((e) => e !== '—').sort((a, b) => (rangeExts[b] || 0) - (rangeExts[a] || 0) || Number(a) - Number(b)).forEach((e) => ech.append(mkE(e, nm(e).replace(/^داخلی\s*/, 'داخلی ') + (nm(e).includes(e) ? '' : ' · ' + e), rangeExts[e] || 0)));
  if (rangeExts['—']) ech.append(mkE('—', 'نامشخص', rangeExts['—']));
  v.append(ech);

  /* فهرست */
  const bar = el('div', 'cp-bar'); bar.hidden = true;
  const upBar = () => {
    const all = [...G.mobile, ...G.landline, ...G.other].filter((i) => cpSel.has(i.uid) && canPick(i));
    bar.hidden = !all.length; if (!all.length) return;
    const min = Math.ceil(all.reduce((a, i) => a + i.talk, 0) / 60);
    bar.replaceChildren(); const go = el('button', 'btn primary'); go.append(icon('analysis'), document.createTextNode(`تحلیل ${fa.format(all.length)} تماس (حدود ${fa.format(min)} دقیقه)`));
    go.onclick = async () => {
      if (all.length > (cfg.confirmBulkOver || 20) && !confirm(`${fa.format(all.length)} تماس (حدود ${fa.format(min)} دقیقه صوت) به صف تحلیل اضافه شود؟ این کار هزینه‌ی API دارد.`)) return;
      go.disabled = true;
      const rows = all.map((i) => ({ ...i.row, extension: i.ext || i.row.extension || null, talkSec: i.talk }));
      const res = await call('ENQUEUE', { rows, force: false });
      if (res && res.ok) { toast(`${fa.format(res.added)} تماس به صف تحلیل رفت.`); cpSel.clear(); setTab('queue'); } else { go.disabled = false; toast('ارسال به صف ناموفق بود. افزونه را دوباره بارگذاری کنید.'); }
    };
    const clr = el('button', 'btn ghost sm', 'لغو انتخاب'); clr.onclick = () => { cpSel.clear(); renderCalls(); };
    bar.append(go, clr);
  };
  let any = false;
  CP_GROUPS.filter(([k]) => !cpKind || cpKind === k).forEach(([k, title, ic]) => {
    const list = G[k]; if (!list.length) return; any = true;
    const pickable = list.filter(canPick), allOn = pickable.length && pickable.every((i) => cpSel.has(i.uid));
    const toggle = el('button', 'btn sm ghost', allOn ? 'لغو انتخاب گروه' : `انتخاب همه (${fa.format(pickable.length)})`); toggle.disabled = !pickable.length;
    toggle.onclick = () => { pickable.forEach((i) => (allOn ? cpSel.delete(i.uid) : cpSel.add(i.uid))); renderCalls(); };
    const gh = el('div', 'cp-gh ' + k); const gi = el('span', 'cp-gi'); gi.append(icon(ic));
    const gt = el('div', 'cp-gt'); gt.append(el('b', null, title), el('small', null, `${fa.format(list.length)} تماس · ${fa.format(Math.round(list.reduce((a, i) => a + i.talk, 0) / 60))} دقیقه`));
    gh.append(gi, gt, toggle); v.append(gh);
    const stack = el('div', 'fstack');
    list.forEach((it) => {
      const k2 = st(it.uid), on = cpSel.has(it.uid), dis = !canPick(it);
      const c = el('button', 'cc ' + k + (on ? ' on' : '') + (dis ? ' dis' : ''), null, { type: 'button', role: 'checkbox', 'aria-checked': String(on), ...(dis ? { disabled: '' } : {}) });
      const box = el('span', 'cc-box'); box.append(icon('check'));
      const av = el('span', 'cc-av'); av.append(icon(ic));
      const body = el('div', 'cc-body'); const top = el('div', 'cc-top'); top.append(el('b', 'ltr cc-num', it.num || '—'));
      const meta = el('div', 'cc-meta'); const chip = (i2, t, cls) => { const m = el('span', 'mc' + (cls ? ' ' + cls : '')); m.append(icon(i2), document.createTextNode(t)); return m; };
      if (k2) meta.append(el('span', 'q-pill ' + { done: 'ok', live: 'live', err: 'err' }[k2], { done: 'تحلیل شد', live: 'در صف', err: 'ناموفق' }[k2]));
      meta.append(chip('user', nm(it.ext)), chip('clock', (multi ? C.dayShort(it.day) + ' · ' : '') + C.clock(it.ts)));
      const dirB = chip('arrow', it.row.direction === 'in' ? 'ورودی' : 'خروجی', it.row.direction === 'in' ? 'in' : 'out'); top.insertBefore(dirB, top.firstChild.nextSibling);
      body.append(top, meta);
      const du = el('div', 'cc-du'); du.append(el('b', null, mmss(it.talk)), el('small', null, 'دقیقه'));
      du.style.setProperty('--p', Math.min(100, Math.max(6, Math.round(it.talk / 6))) + '%');
      c.append(box, av, body, du);
      if (k2 === 'done') { c.disabled = false; c.classList.add('dis'); c.onclick = () => { chrome.storage.local.set({ focusUid: it.uid }).then(() => setTab('analysis')); }; c.removeAttribute('role'); }
      else if (!dis) c.onclick = () => { on ? cpSel.delete(it.uid) : cpSel.add(it.uid); c.classList.toggle('on', !on); c.setAttribute('aria-checked', String(!on)); upBar(); };
      stack.append(c);
    });
    v.append(stack);
  });
  if (!any && !cpSearching && cpSearched[cpKey()]) v.append(empty('pick', 'تماسی برای نمایش نیست', cpExt ? 'برای این کارشناس در این بازه تماس پاسخ‌داده‌شده‌ی بالای یک دقیقه پیدا نشد. «همه» را بزنید یا روز دیگری را انتخاب کنید.' : 'در این بازه تماس پاسخ‌داده‌شده‌ی بالای یک دقیقه‌ای پیدا نشد.'));
  v.append(bar); upBar();
  v.append(el('p', 'cp-note', 'با انتخاب بازه، افزونه خودش آن را در صفحه‌ی «ضبط مکالمات» پنل تلفنی جستجو می‌کند (یک تب پنل باز می‌شود). فقط تماس‌های پاسخ‌داده‌شده‌ی بالای یک دقیقه و غیرداخلی نمایش داده می‌شوند.'));
}

const TABS = [['analysis', 'تحلیل', 'analysis'], ['queue', 'صف', 'queue'], ['history', 'تاریخچه', 'history'], ['attention', 'توجه', 'alert'], ['compare', 'مقایسه', 'compare'], ['calls', 'انتخاب', 'pick']];
function buildNav() {
  const nav = $('nav.tabs');
  TABS.forEach(([k, t, ic]) => { const b = el('button', null, null, { role: 'tab', id: 'tab-' + k, 'data-tab': k, 'aria-selected': k === 'analysis' }); const p = el('span', 'pill'); p.append(icon(ic)); b.append(p, el('span', null, t)); if (k === 'queue') { const bd = el('span', 'badge'); bd.hidden = true; b.append(bd); } b.onclick = () => setTab(k); nav.append(b); });
}
function setTab(t) {
  tab = t; clearTimeout(timer); LiveView.stop(); stopWatch(); document.querySelector('.player')?.remove(); chrome.storage.local.set({ lastTab: t }); window.scrollTo(0, 0);
  document.querySelectorAll('nav.tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === t));
  ({ analysis: async () => { const { focusUid, backendUrl, token } = await chrome.storage.local.get(['focusUid', 'backendUrl', 'token']); if (!backendUrl || !token) { $('#view').replaceChildren(empty('settings', 'اول اتصال را تنظیم کنید', 'آدرس سرور تحلیل و توکن دسترسی را در تنظیمات وارد کنید. بعد از آن، تماس‌ها را در صفحه‌ی پنل انتخاب و تحلیل کنید.', { label: 'باز کردن تنظیمات', fn: () => chrome.runtime.openOptionsPage() })); return; } focusUid ? load(focusUid) : (viewKind = 'empty', $('#view').replaceChildren(empty('analysis', 'هنوز تماسی انتخاب نشده', 'در صفحه‌ی پنل روی امتیاز یک تماس بزنید، یا از تاریخچه یکی را باز کنید.', { label: 'رفتن به تاریخچه', fn: () => setTab('history') }))); }, queue: renderQueue, history: renderHistory, attention: renderAttention, compare: renderCompare, calls: renderCalls }[t])();
}

/** اگر پنل «خالی» است و کاری وارد پردازش شد، خودکار نمای زنده‌اش را باز کن (بدون ربودن گزارشی که کاربر می‌خواند). */
function followNewJob(jobs) {
  if (tab !== 'analysis' || viewKind !== 'empty') return;
  const j = Object.entries(jobs).filter(([, x]) => ['downloading', 'uploading', 'processing'].includes(x.state)).sort((a, b) => b[1].updatedAt - a[1].updatedAt)[0];
  if (j) chrome.storage.local.set({ focusUid: j[0] });
}

/* ---------- راه‌اندازی ---------- */
$('#logo').append(icon('logo', 'fill'));
$('#settings').append(icon('settings')); $('#theme').append(icon('theme'));
$('#refresh').append(icon('refresh')); $('#refresh').onclick = () => { const k = tab; if (k === 'analysis') { chrome.storage.local.get('focusUid').then(({ focusUid }) => focusUid && load(focusUid)); } else setTab(k); toast('به‌روزرسانی شد'); };
$('#settings').onclick = () => chrome.runtime.openOptionsPage();
const THEME_FA = { auto: 'خودکار', light: 'روشن', dark: 'تیره' };
$('#theme').onclick = async () => { const { theme = 'auto' } = await chrome.storage.local.get('theme'); const n = { auto: 'light', light: 'dark', dark: 'auto' }[theme] || 'auto'; applyTheme(n); await chrome.storage.local.set({ theme: n }); toast('تم: ' + THEME_FA[n]); };
chrome.storage.local.get(['theme', 'sellersText']).then((s) => { applyTheme(s.theme || 'auto'); SELLERS = CASettings.parseSellers(s.sellersText); });
chrome.storage.onChanged.addListener((ch) => {
  if (tab === 'calls' && ch.panelProg && ch.panelProg.newValue) { const pt = document.querySelector('.cp-pt'), p = ch.panelProg.newValue; if (pt) pt.textContent = (p.cdr ? `ریز مکالمات: صفحه‌ی ${fa.format(p.page)} از ${fa.format(p.pages)}` : `صفحه‌ی ${fa.format(p.page)} از ${fa.format(p.pages)} · ${fa.format(p.rows)} ضبط خوانده شد`) + (p.qs > 1 ? ` (جستجو ${fa.format(p.q)} از ${fa.format(p.qs)})` : ''); }
  if (tab === 'calls' && !cpSearching && (ch.calls || ch.cdr || ch.jobs)) { clearTimeout(cpT); cpT = setTimeout(renderCalls, 500); }
  if (ch.theme) applyTheme(ch.theme.newValue); if (ch.sellersText) SELLERS = CASettings.parseSellers(ch.sellersText.newValue);
  if (ch.focusUid && tab === 'analysis') load(ch.focusUid.newValue); if (ch.jobs) { followNewJob(ch.jobs.newValue || {}); if (tab === 'queue') renderQueue(); else updateBadge(Object.values(ch.jobs.newValue || {}).filter((j) => ['queued', 'downloading', 'uploading', 'processing'].includes(j.state)).length); }
});
const money = (x) => '$' + new Intl.NumberFormat('fa-IR', { minimumFractionDigits: x < 1 ? 3 : 2, maximumFractionDigits: x < 1 ? 3 : 2 }).format(x);
let walletOpen = false, lastCredit = null;
chrome.storage.local.get('walletOpen').then((x) => { walletOpen = !!x.walletOpen; if (lastCredit) drawWallet(lastCredit); });
function ring(pct, tone) {
  const NS = 'http://www.w3.org/2000/svg', R = 20, C = 2 * Math.PI * R;
  const sv = document.createElementNS(NS, 'svg'); sv.setAttribute('viewBox', '0 0 50 50'); sv.setAttribute('class', 'wl-ring'); sv.setAttribute('aria-hidden', 'true');
  const mk = (cls, extra) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', 25); c.setAttribute('cy', 25); c.setAttribute('r', R); c.setAttribute('class', cls); for (const [k, v] of Object.entries(extra || {})) c.setAttribute(k, v); sv.append(c); return c; };
  mk('rt'); const f = mk('rf ' + tone, { 'stroke-dasharray': C, 'stroke-dashoffset': C });
  requestAnimationFrame(() => requestAnimationFrame(() => f.setAttribute('stroke-dashoffset', C * (1 - Math.min(1, Math.max(0.02, pct))))));
  return sv;
}
function ltr(t, cls) { return el('span', 'ltr ' + (cls || ''), t); }
function drawWallet(d) {
  const box = $('#wallet'); lastCredit = d;
  const w = d && d.wallet, rem = w ? w.balance_usd : d && d.estimated_remaining;
  if (!d || (rem == null && !d.blocked)) { box.hidden = true; return; }
  const unl = !!(w && w.limit_usd >= 1e6); // (اگر بک‌اند از شارژ ثبت‌شده حساب کرده باشد، limit_usd همان شارژ است و unl نادرست می‌ماند) // کلید بدون سقف: عدد موجودی بی‌معناست
  const tone = d.blocked ? 'bad' : !unl && rem < 0.5 ? 'warn' : 'ok';
  box.hidden = false; box.className = 'wallet ' + tone + (walletOpen ? ' open' : '');
  const money2 = (x) => '$' + fa.format(Math.round(x * 100) / 100);
  const pct = w && w.limit_usd && !unl ? Math.max(0, rem) / w.limit_usd : 1;
  const head = el('div', 'wl-head', null, { role: 'button', tabindex: '0', 'aria-expanded': String(walletOpen), 'aria-controls': 'wl-body' });
  const gauge = el('span', 'wl-gauge'); gauge.append(ring(pct, tone)); const gi = el('span', 'gi'); gi.append(icon('wallet')); gauge.append(gi);
  const tx = el('span', 'wl-tx'); tx.append(el('small', null, 'حساب API'), unl ? el('b', 'wl-amt wl-unl', 'نامحدود') : ltr(money(Math.max(0, rem == null ? 0 : rem)), 'wl-amt'));
  const side = el('span', 'wl-side'); side.append(el('span', 'wl-pill', d.blocked ? 'تمام شد' : tone === 'warn' ? 'رو به اتمام' : unl ? 'بدون سقف' : 'کافی'), el('span', 'wl-more', walletOpen ? 'بستن جزئیات' : 'جزئیات'));
  const rf = el('button', 'wl-refresh', null, { type: 'button', title: 'دریافت دوباره‌ی موجودی', 'aria-label': 'به‌روزرسانی موجودی' }); rf.append(icon('refresh'));
  rf.onclick = async (e) => { e.stopPropagation(); rf.classList.add('spin'); rf.disabled = true; const cr = await api('/api/v1/credit?fresh=1'); if (cr.error) { rf.classList.remove('spin'); rf.disabled = false; toast(cr.error); return; } drawWallet(cr.data || null); toast('موجودی به‌روز شد'); };
  head.append(gauge, tx, side, rf, icon('chevron', 'chev'));
  const body = el('div', 'wl-body', null, { id: 'wl-body' });
  if (w && w.limit_usd && !unl) {
    const used = Math.min(100, Math.max(0, w.used_usd / w.limit_usd * 100));
    const bar = el('div', 'wl-bar'), fill = el('i'); fill.style.width = used + '%'; bar.append(fill);
    const cap = el('div', 'wl-cap'); const l = el('span'); l.append(document.createTextNode(fa.format(Math.round(used)) + '٪ مصرف‌شده'));
    const r2 = el('span'); r2.append(document.createTextNode(w.derived ? 'شارژ ' : 'سقف '), ltr(money2(w.limit_usd))); cap.append(l, r2); body.append(bar, cap);
  }
  const grid = el('div', 'wl-grid');
  const stat = (ic, k, v, cls) => { const c = el('div', 'wl-st ' + (cls || '')); const i = el('span', 'si'); i.append(icon(ic)); const t = el('span', 'st'); t.append(el('small', null, k), ltr(v)); c.append(i, t); grid.append(c); };
  if (w) stat('analysis', 'کل مصرف‌شده', money(w.used_usd));
  stat('calendar', 'مصرف امروز', money(d.spent_today)); stat('history', '۳۰ روز اخیر', money(d.spent_30d));
  const rc = d.real_cost_per_call, per = rc ? rc.avg : 0.01;
  if (rc) stat('trend', 'هر تماس', money(rc.avg));
  if (rem != null && !d.blocked && !unl) stat('phone', 'حدود تماس باقی‌مانده', '≈ ' + fa.format(Math.floor(rem / per)), 'hl');
  body.append(grid);
  const note = el('div', 'wl-note'); note.append(icon(d.blocked ? 'alert' : unl ? 'wallet' : 'bulb'), el('span', null, unl ? 'این کلید سقف جدا ندارد و هزینه‌ها از کیف پول کسر می‌شود؛ موجودی دقیق کیف پول از اینجا دیده نمی‌شود. برای نمایش «شارژ منهای مصرف»، مبلغ شارژ را در تنظیمات سرور (CREDIT_TOPUP_USD) بنویسید.' : d.blocked ? 'اعتبار تمام شده است. حساب را شارژ کنید، سپس روی تحلیل‌های ناموفق «تحلیل مجدد» بزنید.' : (rc ? 'هزینه‌ی هر تماس از افت واقعی موجودی (میانگین ' + fa.format(rc.n) + ' تماس) حساب شده است.' : 'هنوز هزینه‌ی واقعی اندازه‌گیری نشده؛ تعداد تماس با فرض یک سنت حساب شده است. بعد از چند تحلیل، عدد واقعی می‌آید.'))); body.append(note);
  const sysb = el('button', 'btn sm wl-sys'); sysb.append(icon('settings'), document.createTextNode('مدیریت سیستم (پشتیبان، هشدار، کلید)')); sysb.onclick = (e) => { e.stopPropagation(); openSystem(); }; body.append(sysb);
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); head.click(); } };
  head.onclick = () => { walletOpen = !walletOpen; box.classList.toggle('open', walletOpen); head.setAttribute('aria-expanded', String(walletOpen)); head.querySelector('.wl-more').textContent = walletOpen ? 'بستن جزئیات' : 'جزئیات'; chrome.storage.local.set({ walletOpen }); };
  box.replaceChildren(head, body);
}
async function refreshConn() {
  const r = await api('/health'); const c = $('#conn');
  if (r.error) { c.className = 'conn bad'; c.replaceChildren(el('i'), el('span', null, r.code === 'no_config' ? 'تنظیم نشده' : r.code === 'auth' ? 'توکن نادرست' : 'قطع')); c.title = r.error + ' (برای باز کردن تنظیمات بزنید)'; c.style.cursor = 'pointer'; c.onclick = () => chrome.runtime.openOptionsPage(); drawWallet(null); return; }
  c.className = 'conn ok'; c.replaceChildren(el('i'), el('span', null, 'متصل')); c.title = 'برای به‌روزرسانی بزنید'; c.style.cursor = 'pointer'; c.onclick = () => { refreshConn(); toast('به‌روز شد'); };
  const cr = await api('/api/v1/credit'); drawWallet(cr.data || null);
}
refreshConn(); setInterval(() => { if (!document.hidden) refreshConn(); }, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshConn(); });
buildNav();
addEventListener('keydown', (e) => {
  if (e.altKey && /^[1-5]$/.test(e.key)) { e.preventDefault(); setTab(TABS[+e.key - 1][0]); }
  else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName)) { const i = document.querySelector('.field input'); if (i) { e.preventDefault(); i.focus(); } }
});
chrome.storage.local.get('lastTab').then(({ lastTab }) => setTab(TABS.some((x) => x[0] === lastTab) ? lastTab : 'analysis'));
