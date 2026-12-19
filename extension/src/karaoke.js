/* کاراُکه‌ی ترنسکریپت: همزمان با پخش ویس، متن جلو می‌رود و کلمه‌ی در حال پخش با گرادیان رنگی می‌شود.
   مستقل از sidepanel.js است و فقط از DOM می‌خواند: audio داخل .tr-wrap و حباب‌های .bubbles > .b
   (زمان شروع هر حباب از برچسب «m:ss»ی همان حباب؛ اگر data-t0 / data-t1 داشته باشد دقیق‌تر می‌شود).
   زمان هر کلمه در درون بخش به نسبت طول کلمه تخمین زده می‌شود (STT زمان کلمه نمی‌دهد). */
(function () {
  'use strict';
  const CSS = `
.kw{border-radius:3px;transition:opacity .15s}
.kw.done{background:linear-gradient(to left,#ffd166,#ff7a59);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
.kw.cur{--p:0;background:linear-gradient(to left,#ffd166,#ff5f6d calc(var(--p)*100%),currentColor calc(var(--p)*100% + .01%));-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;font-weight:700}
.b.kplay{box-shadow:0 0 0 2px #ffd166,0 4px 16px rgba(255,122,89,.25)}
/* ظاهر تلگرامی: فروشنده راست با یک رنگ، مشتری چپ با رنگ دیگر؛ بدون برچسب نقش روی حباب */
.bubbles .b{max-width:84%;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.bubbles .b.s{justify-self:start;background:linear-gradient(135deg,#2f9e8f,#1f7a8c);color:#fff;border:0;border-radius:18px;border-bottom-right-radius:5px}
.bubbles .b.c{justify-self:end;background:color-mix(in srgb,#5b7cfa 18%,var(--surface,#fff));color:var(--text,#111);border:1px solid color-mix(in srgb,#5b7cfa 30%,transparent);border-radius:18px;border-bottom-left-radius:5px}
.bubbles .b small{display:block;text-align:end;font-size:10.5px;opacity:.7;margin-bottom:1px}
.bubbles .b.c .kw.done{background-image:linear-gradient(to left,#e8890c,#d9363e)}
.bubbles .b.c .kw.cur{background-image:linear-gradient(to left,#e8890c,#d9363e calc(var(--p)*100%),currentColor calc(var(--p)*100% + .01%))}
/* حلقه‌ی سهم صحبت در کارت هیرو: دو بخش؛ مشتری (رنگ وضعیت) و کارشناس (سبزآبی هم‌رنگ حباب فروشنده) */
.ts-ring.two{background:conic-gradient(var(--col) calc(var(--p)*1%),#2f9e8f 0)!important}
.ts-lg{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
.ts-lg span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.ts-lg i{width:9px;height:9px;border-radius:50%;display:inline-block}
.ts-lg .cu i{background:var(--lgc,#5b7cfa)}.ts-lg .se i{background:#2f9e8f}
@media (forced-colors:active){.kw.done,.kw.cur{background:none;-webkit-text-fill-color:currentColor;color:Highlight}}`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
  const toEn = (s) => String(s).replace(/[۰-۹]/g, (d) => FA.indexOf(d)).replace(/[٠-٩]/g, (d) => AR.indexOf(d));
  const CPS = 13; // سرعت تقریبی گفتار فارسی (نویسه در ثانیه) برای حدّ بالای پایان بخش
  const attached = new WeakSet();

  function parseStart(b) {
    if (b.dataset && b.dataset.t0 != null && b.dataset.t0 !== '') return parseFloat(b.dataset.t0);
    const sm = b.querySelector('small'); if (!sm) return null;
    const m = toEn(sm.textContent).match(/(\d+):(\d{1,2})(?::(\d{1,2}))?/); if (!m) return null;
    return m[3] != null ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 60 + (+m[2]);
  }

  function wrapWords(b) {
    let tn = null;
    for (let n = b.lastChild; n; n = n.previousSibling) { if (n.nodeType === 3 && n.nodeValue.trim()) { tn = n; break; } }
    if (!tn) return [];
    const parts = tn.nodeValue.split(/(\s+)/), frag = document.createDocumentFragment(), words = [];
    parts.forEach((p) => {
      if (!p) return;
      if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(p)); return; }
      const sp = document.createElement('span'); sp.className = 'kw'; sp.textContent = p; frag.appendChild(sp); words.push(sp);
    });
    tn.replaceWith(frag);
    return words;
  }

  function attach(audio, wrap) {
    if (attached.has(audio)) return; attached.add(audio);
    const bs = [...wrap.querySelectorAll('.bubbles > .b')];
    const segs = [];
    bs.forEach((b) => {
      const t0 = parseStart(b); if (t0 == null) return;
      const words = wrapWords(b); if (!words.length) return;
      segs.push({ b, t0, t1: b.dataset && b.dataset.t1 ? parseFloat(b.dataset.t1) : null, words, w: [] });
    });
    if (!segs.length) return;
    segs.sort((a, c) => a.t0 - c.t0);
    segs.forEach((s, i) => {
      const next = segs[i + 1] ? segs[i + 1].t0 : Infinity;
      const chars = s.words.reduce((n, e) => n + e.textContent.length + 1, 0);
      let end = s.t1 != null ? s.t1 : Math.min(next, s.t0 + Math.max(1, chars / CPS));
      if (!(end > s.t0)) end = s.t0 + 1;
      s.end = end;
      let acc = 0; s.cum = s.words.map((e) => (acc += e.textContent.length + 1)); s.tot = acc;
    });
    const seg = (t) => { // آخرین بخشی که t0 <= t
      let lo = 0, hi = segs.length - 1, r = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (segs[m].t0 <= t) { r = m; lo = m + 1; } else hi = m - 1; }
      return r;
    };
    let ci = -2, cw = -2, lastUser = 0;
    const view = document.getElementById('view') || window;
    ['wheel', 'touchmove', 'pointerdown'].forEach((ev) => view.addEventListener(ev, () => { lastUser = performance.now(); }, { passive: true }));

    const setCls = (e, c) => { if (e.dataset.k !== c) { e.dataset.k = c; e.classList.toggle('done', c === 'd'); e.classList.toggle('cur', c === 'c'); if (c !== 'c') e.style.removeProperty('--p'); } };
    function full(i, w) {
      segs.forEach((s, k) => s.words.forEach((e, j) => setCls(e, k < i || (k === i && j < w) ? 'd' : (k === i && j === w ? 'c' : ''))));
      segs.forEach((s, k) => s.b.classList.toggle('kplay', k === i));
    }
    function render() {
      const t = audio.currentTime;
      const i = seg(t);
      if (i < 0 || t > segs[i].end + 1.5) { // بین بخش‌ها یا بعد از پایان: همه‌ی قبلی‌ها طی‌شده
        if (ci !== i || cw !== -1) { full(i < 0 ? -1 : (t > segs[i].end ? i + 1 : i), -1); ci = i; cw = -1; }
        return;
      }
      const s = segs[i], f = Math.max(0, Math.min(0.9999, (t - s.t0) / (s.end - s.t0)));
      const pos = f * s.tot; let w = 0; while (w < s.words.length - 1 && s.cum[w] <= pos) w++;
      const w0 = w ? s.cum[w - 1] : 0, p = Math.max(0, Math.min(1, (pos - w0) / (s.cum[w] - w0)));
      if (i !== ci || w !== cw) {
        if (i === ci && w === cw + 1) { setCls(s.words[w - 1], 'd'); setCls(s.words[w], 'c'); }
        else full(i, w);
        ci = i; cw = w; follow();
      }
      s.words[w].style.setProperty('--p', p.toFixed(3));
    }
    /* دنبال‌کردن بسیار نرم: کلمه‌ی فعلی آرام‌آرام به حدود ۴۰٪ ارتفاع صفحه می‌رود (هموارسازی نمایی، بدون پرش) */
    const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
    const scroller = (el) => { for (let n = el.parentElement; n; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n; } return document.scrollingElement || document.documentElement; };
    let fr = 0;
    function follow() { if (!fr) fr = requestAnimationFrame(step); }
    function step() {
      fr = 0;
      const sg = segs[ci]; if (!sg || performance.now() - lastUser < 3500) { if (sg) follow(); return; }
      const el = (cw >= 0 && sg.words[cw]) || sg.b, r = el.getBoundingClientRect(), sc = scroller(el);
      const top = sc === document.scrollingElement || sc === document.documentElement ? 0 : sc.getBoundingClientRect().top;
      const h = sc === document.scrollingElement || sc === document.documentElement ? window.innerHeight : sc.clientHeight;
      const d = (r.top + r.height / 2) - (top + h * 0.4);
      if (Math.abs(d) < 28) { if (!audio.paused) follow(); return; } // ناحیه‌ی بی‌حرکت: لرزش نداشته باشد
      const k = reduce ? 1 : 0.035;                                     // ضریب کوچک = بسیار آرام
      const mv = Math.max(-3, Math.min(3, d * k));                      // سقف سرعت: حداکثر ۳ پیکسل در هر فریم
      if (sc === document.scrollingElement || sc === document.documentElement) window.scrollBy(0, mv); else sc.scrollTop += mv;
      follow();
    }
    let raf = 0;
    const loop = () => { render(); raf = audio.paused || audio.ended ? 0 : requestAnimationFrame(loop); };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    audio.addEventListener('play', () => {
      // اگر ترنسکریپت بسته است، با اولین پخش باز شود تا متن دیده شود
      if (wrap.hidden) { const tg = [...document.querySelectorAll('button.link')].find((x) => /نمایش ترنسکریپت/.test(x.textContent)); if (tg) tg.click(); }
      kick();
    });
    ['seeked', 'timeupdate', 'pause', 'ended'].forEach((ev) => audio.addEventListener(ev, () => { if (audio.paused || ev === 'seeked') render(); }));
    render();
  }

  function stripRole(wrap) { // «۰:۰۵ مشتری» ← «۰:۰۵» (رنگ و سمت حباب نقش را نشان می‌دهد)
    wrap.querySelectorAll('.bubbles > .b').forEach((b) => {
      const sm = b.querySelector('small'); if (!sm || sm.dataset.r) return; sm.dataset.r = '1';
      const t = sm.textContent, role = /فروشنده/.test(t) ? 'فروشنده' : /مشتری/.test(t) ? 'مشتری' : '';
      if (role) { sm.textContent = t.replace(/\s*(فروشنده|مشتری)\s*/g, '').trim(); b.title = role; }
    });
  }

  function twoTone() { // حلقه فقط مشتری را پر می‌کرد؛ حالا کارشناس هم دیده می‌شود (بخش دوم + راهنما با درصد هر دو)
    document.querySelectorAll('.ts-wrap').forEach((w) => {
      const ring = w.querySelector('.ts-ring'), line = w.querySelector('.ts-s'); if (!ring || !line || ring.dataset.two) return;
      const m = toEn(line.textContent).match(/(\d+)\D+(\d+)/); if (!m) return;
      ring.dataset.two = '1'; ring.classList.add('two');
      const col = getComputedStyle(ring).getPropertyValue('--col').trim();
      const mk = (cls, label, v) => { const sp = document.createElement('span'); sp.className = cls; const i = document.createElement('i'); if (col && cls === 'cu') i.style.background = col; sp.append(i, document.createTextNode(label + ' ' + String(v).replace(/\d/g, (d) => FA[d]) + '٪')); return sp; };
      line.className = 'ts-s ts-lg'; line.replaceChildren(mk('cu', 'مشتری', m[1]), mk('se', 'کارشناس', m[2]));
    });
  }

  function scan() {
    twoTone();
    document.querySelectorAll('.tr-wrap').forEach((wrap) => {
      stripRole(wrap);
      const a = wrap.querySelector('audio'); if (a) attach(a, wrap);
    });
  }
  let q = 0;
  new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; scan(); }); }).observe(document.body, { childList: true, subtree: true });
  scan();
})();
