const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
/* آیکون‌ها (همان خانواده‌ی پنل کناری) */
const IC = {
  settings: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 5v4', 'M9 15v4'], link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  phone: ['M6 3h4l2 5-2.5 1.5a11 11 0 0 0 5 5L16 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z'], bolt: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  gauge: ['M4 18a8 8 0 1 1 16 0', 'M12 18l4-6'], palette: ['M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3c0-5-4-11-8-11z'],
  server: ['M4 5h16v6H4z', 'M4 13h16v6H4z', 'M8 8h.01', 'M8 16h.01'], db: ['M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z', 'M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6', 'M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6'],
  send: ['M21 3L10 14', 'M21 3l-7 18-4-7-7-4z'], key: ['M14 10a4 4 0 1 0-4 4', 'M10 14L3 21', 'M6 18l2 2'], tool: ['M14 6a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z'],
  info: ['M12 8h.01', 'M11 12h1v5h1', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'], check: ['M5 13l4 4L19 7'], refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 5v6h-6'],
  plus: ['M12 5v14', 'M5 12h14'], x: ['M6 6l12 12', 'M18 6L6 18'], lock: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 0 1 8 0v3'], download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'], upload: ['M12 20V9', 'M7 13l5-5 5 5', 'M5 4h14'],
  monitor: ['M3 5h18v11H3z', 'M8 20h8', 'M12 16v4'], sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2'], moon: ['M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z'],
};
const icon = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.9'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true'); (IC[n] || []).forEach((d) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); }); return s; };
$$('[data-i]').forEach((e) => e.prepend(icon(e.dataset.i)));
const fa = new Intl.NumberFormat('fa-IR');

/* منوی کناری: روشن‌شدن بخش فعلی هنگام اسکرول */
{ const links = $$('#nav a'), secs = links.map((a) => $(a.getAttribute('href')));
  const io = new IntersectionObserver((es) => { es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + e.target.id)); }); }, { rootMargin: '-20% 0px -65% 0px' });
  secs.forEach((s) => s && io.observe(s)); links[0].classList.add('on'); }

/* تم */
const applyTheme = (th) => { if (th === 'light' || th === 'dark') document.documentElement.dataset.theme = th; else delete document.documentElement.dataset.theme; };
const paintSeg = () => { const v = $('#theme').value; $$('#themeSeg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); applyTheme(v); };
$$('#themeSeg button').forEach((b) => { b.onclick = () => { $('#theme').value = b.dataset.v; paintSeg(); markDirty(); }; });

/* نشانگر تغییرات ذخیره‌نشده */
let dirty = false;
function markDirty() { dirty = true; $('#savebar').classList.add('dirty'); $('#msg').textContent = 'تغییرات ذخیره‌نشده'; $('#msg').style.color = ''; }
$('#f').addEventListener('input', (e) => { if (!e.target.closest('#s-server,#s-alert,#s-key')) markDirty(); });
const isLan = (h) => h === 'localhost' || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
const CS = CASettings, KEYS = Object.keys(CS.DEFAULTS);
const BOOL = ['includeInternal', 'autoAnalyze', 'showScoreInPill'];
const say = (el, text, bad) => { el.textContent = text; el.style.color = bad ? 'var(--danger)' : ''; };
{ const m = chrome.runtime.getManifest(); $('#ver').textContent = m.version_name || m.version; }
chrome.runtime.sendMessage({ type: 'UPDATE_STATUS' }).then((u) => {
  if (u && u.syncStale) { const n = $('#syncWarn'); n.hidden = false; }
}).catch(() => {});

function fill(s) {
  for (const k of KEYS) { const e = $('#' + k); if (!e) continue; if (BOOL.includes(k)) e.checked = !!s[k]; else e.value = s[k] ?? ''; }
  paintSeg();
}
function read() {
  const raw = {};
  for (const k of KEYS) { const e = $('#' + k); if (!e) continue; raw[k] = BOOL.includes(k) ? e.checked : e.value; }
  return CS.normalize(raw);
}
async function stats() {
  const { jobs = {}, cdr = {} } = await chrome.storage.local.get(['jobs', 'cdr']);
  $('#stats').textContent = `ریز مکالمات ذخیره‌شده: ${Object.keys(cdr).length.toLocaleString('fa-IR')} تماس · کارهای صف: ${Object.keys(jobs).length.toLocaleString('fa-IR')}`;
}
chrome.storage.local.get(KEYS).then((s) => { fill(CS.normalize(s)); stats(); });

async function permitBackend(url) {
  if (!url) return true;
  const u = new URL(url);
  if (u.protocol !== 'https:' && !isLan(u.hostname)) throw new Error('برای امنیت فقط https مجاز است (به‌جز شبکه‌ی داخلی).');
  return chrome.permissions.request({ origins: [u.origin + '/*'] });
}
async function ping(msgEl) {
  const r = await chrome.runtime.sendMessage({ type: 'API', path: '/api/v1/version' });
  if (r.data) { $('#bver').textContent = r.data.backend; $('#rver').textContent = r.data.rubric; say(msgEl, '✓ اتصال برقرار است'); hstat(true, 'متصل به سرور'); return true; }
  say(msgEl, 'اتصال ناموفق: ' + (r.error || 'نامشخص'), true); hstat(false, 'اتصال برقرار نیست'); return false;
}

const DEFAULT_ORIGIN = CS.DEFAULTS.panelOrigin;
/** اجازه‌ی دسترسی به سرور و پنل در یک درخواست (باید داخل همان کلیک کاربر باشد) و ثبت content script برای آدرس سفارشی پنل */
async function ensureAccess(s) {
  const origins = [];
  if (s.backendUrl) { const u = new URL(s.backendUrl); if (u.protocol !== 'https:' && !isLan(u.hostname)) throw new Error('برای امنیت فقط https مجاز است (به‌جز شبکه‌ی داخلی).'); origins.push(u.origin + '/*'); }
  const custom = s.panelOrigin !== DEFAULT_ORIGIN;
  if (custom) { const u = new URL(s.panelOrigin); if (u.protocol !== 'https:' && !isLan(u.hostname)) throw new Error('آدرس پنل باید https باشد (یا localhost).'); origins.push(u.origin + '/*'); }
  if (origins.length && !(await chrome.permissions.request({ origins }))) throw new Error('دسترسی به آدرس داده نشد.');
  try { await chrome.scripting.unregisterContentScripts({ ids: ['ca-panel'] }); } catch { /* ثبت نبود */ }
  if (custom) await chrome.scripting.registerContentScripts([{ id: 'ca-panel', matches: [s.panelOrigin + '/index.php*'], js: ['src/lib/parser.js', 'src/lib/settings.js', 'src/lib/queue.js', 'src/lib/transfer.js', 'src/content.js'], runAt: 'document_idle', persistAcrossSessions: true }]);
}

$('#f').addEventListener('submit', async (e) => {
  e.preventDefault(); const msg = $('#msg');
  const rawPanel = $('#panelOrigin').value.trim();
  if (rawPanel && !CS.normalizeOrigin(rawPanel)) { say(msg, 'آدرس پنل نامعتبر است.', true); return; }
  const s = read();
  try { await ensureAccess(s); } catch (err) { say(msg, err.message || 'آدرس نامعتبر است.', true); return; }
  await chrome.storage.local.set(s); fill(s); dirty = false; $('#savebar').classList.remove('dirty');
  say(msg, '✓ ذخیره شد'); if (s.backendUrl && s.token) ping(msg).then(loadServer);
});
$('#test').onclick = async () => {
  const s = read(); const out = $('#conn'); say(out, 'در حال آزمایش…');
  try { await permitBackend(s.backendUrl); } catch (err) { say(out, err.message || 'آدرس نامعتبر است.', true); return; }
  await chrome.storage.local.set({ backendUrl: s.backendUrl, token: s.token }); ping(out);
};
$('#showTok').onclick = (e) => { const i = $('#token'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; e.target.textContent = show ? 'پنهان' : 'نمایش'; e.target.setAttribute('aria-pressed', show); };

$('#export').onclick = () => {
  const { token, ...rest } = read();
  const url = URL.createObjectURL(new Blob([JSON.stringify(rest, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = 'call-analyzer-settings.json'; a.click(); URL.revokeObjectURL(url);
};
$('#import').onclick = () => $('#file').click();
$('#file').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); delete j.token;
    const cur = read(); const s = CS.normalize({ ...cur, ...Object.fromEntries(Object.entries(j).filter(([k]) => KEYS.includes(k))) });
    fill(s); say($('#msg'), 'وارد شد؛ برای اعمال «ذخیره» را بزنید.');
  } catch { say($('#msg'), 'فایل معتبر نیست.', true); }
  e.target.value = '';
};
$('#clearCdr').onclick = async () => { await chrome.storage.local.remove('cdr'); stats(); say($('#msg'), '✓ پاک شد'); };
$('#clearJobs').onclick = async () => { await chrome.storage.local.remove('jobs'); stats(); say($('#msg'), '✓ پاک شد'); };
$('#reset').onclick = async () => {
  if (!confirm('همه‌ی تنظیمات (از جمله توکن) به پیش‌فرض برگردد؟')) return;
  await chrome.storage.local.set(CS.normalize({})); fill(CS.normalize({})); say($('#msg'), '✓ بازنشانی شد');
};


/* ---------- وضعیت اتصال در سربرگ ---------- */
function hstat(ok, t) { const h = $('#hst'); h.className = 'st ' + (ok ? 'ok' : 'bad'); $('#hstx').textContent = t; }
const call = (path, init) => chrome.runtime.sendMessage({ type: 'API', path, init });
const JSONH = { 'Content-Type': 'application/json' };
const post = (path, body, method = 'POST') => call(path, { method, headers: JSONH, body: JSON.stringify(body || {}) });

/* ---------- بخش‌های سرور ---------- */
let SYS = null;
const agoTxt = (at) => { const m = (Date.now() / 1000 - at) / 60; return m < 2 ? 'لحظاتی پیش' : m < 60 ? fa.format(Math.floor(m)) + ' دقیقه پیش' : m < 1440 ? fa.format(Math.floor(m / 60)) + ' ساعت پیش' : fa.format(Math.floor(m / 1440)) + ' روز پیش'; };
const mb = (b) => fa.format(Math.round(b / 104857.6) / 10) + ' MB';
function sellerRow(ext = '', name = '') {
  const r = document.createElement('div'); r.className = 'srow';
  const a = document.createElement('input'); a.className = 'in'; a.dir = 'ltr'; a.placeholder = 'داخلی'; a.value = ext; a.inputMode = 'numeric';
  const b = document.createElement('input'); b.className = 'in'; b.placeholder = 'نام نمایشی'; b.value = name;
  const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.title = 'حذف'; x.setAttribute('aria-label', 'حذف'); x.append(icon('x')); x.onclick = () => r.remove();
  r.append(a, b, x); return r;
}
function paintServer(d) {
  SYS = d; const c = d.config;
  $('#cfgBudget').value = c.daily_budget_usd; $('#cfgRetention').value = c.retention_audio_days; $('#cfgStream').checked = !!c.llm_stream;
  const rows = $('#sellerRows'); rows.replaceChildren(); Object.entries(c.sellers).forEach(([k, v]) => rows.append(sellerRow(k, v)));
  const bk = d.backup; $('#bkLast').textContent = bk.last ? agoTxt(bk.last.at) : '—'; $('#bkCount').textContent = fa.format(bk.count) + ' از ' + fa.format(bk.keep); $('#bkSize').textContent = bk.last ? mb(bk.last.size) : '—';
  const al = d.alert; $('#alOn').checked = al.enabled; $('#alChat').value = al.chat_id; $('#alThr').value = al.threshold; $('#alTok').value = ''; $('#alTok').placeholder = al.token_hint ? 'ذخیره‌شده (' + al.token_hint + ') — برای تغییر، توکن تازه بنویسید' : '123456:ABC…';
  $('#keyInfo').textContent = 'کلید فعلی: ' + (d.key.hint || 'ندارد') + (d.key.from_panel ? ' (تنظیم‌شده از اینجا)' : ' (از فایل تنظیمات سرور)');
}
async function loadServer() {
  const s = await chrome.storage.local.get(['backendUrl', 'token']); const ok = !!(s.backendUrl && s.token);
  ['#s-server', '#s-backup', '#s-alert', '#s-key'].forEach((id) => { $(id).querySelectorAll('input,button').forEach((e) => { e.disabled = !ok; }); });
  $('#srvLock').hidden = ok; if (!ok) { hstat(false, 'اتصال تنظیم نشده'); return; }
  const r = await call('/api/v1/system');
  if (r.error || !r.data) { $('#srvLock').hidden = false; $('#srvLock').lastElementChild.textContent = 'دریافت اطلاعات سرور ممکن نشد: ' + (r.error || 'نامشخص') + ' (اگر سرور به‌تازگی به‌روز شده، یک بار سرویس را ریستارت کنید).'; hstat(false, 'سرور پاسخ نمی‌دهد'); return; }
  hstat(true, 'متصل · نسخه‌ی سرور ' + r.data.version); paintServer(r.data);
}
$('#addSeller').onclick = () => $('#sellerRows').append(sellerRow());
$('#saveSrv').onclick = async (e) => {
  const out = $('#srvMsg'), b = e.currentTarget; b.disabled = true; say(out, 'در حال ذخیره…');
  const sellers = {}; $$('#sellerRows .srow').forEach((r) => { const [a, n] = r.querySelectorAll('input'); if (a.value.trim() && n.value.trim()) sellers[a.value.trim()] = n.value.trim(); });
  const bad = Object.keys(sellers).find((k) => !/^\d+$/.test(k)); if (bad) { say(out, 'داخلی باید فقط عدد باشد: ' + bad, true); b.disabled = false; return; }
  const r = await post('/api/v1/system/config', { daily_budget_usd: parseFloat($('#cfgBudget').value), retention_audio_days: parseInt($('#cfgRetention').value, 10), llm_stream: $('#cfgStream').checked, sellers });
  b.disabled = false; if (r.error) { say(out, r.error, true); return; } paintServer(r.data); say(out, '✓ روی سرور ذخیره و اعمال شد');
};
$('#bkNow').onclick = async (e) => { const b = e.currentTarget, o = $('#bkMsg'); b.disabled = true; say(o, 'در حال گرفتن نسخه…'); const r = await post('/api/v1/system/backup'); b.disabled = false; if (r.error) { say(o, r.error, true); return; } paintServer(r.data); say(o, '✓ نسخه‌ی پشتیبان ساخته شد'); };
const saveAlert = async () => { const o = $('#alMsg'); const r = await post('/api/v1/system/alert', { enabled: $('#alOn').checked, token: $('#alTok').value.trim() || null, chat_id: $('#alChat').value.trim(), threshold: parseFloat($('#alThr').value) || 1 }); if (r.error) { say(o, r.error, true); return false; } paintServer(r.data); say(o, '✓ ذخیره شد'); return true; };
$('#alSave').onclick = saveAlert;
$('#alTest').onclick = async () => { const o = $('#alMsg'); if (!(await saveAlert())) return; say(o, 'در حال ارسال…'); const r = await post('/api/v1/system/alert/test'); say(o, r.error ? r.error : '✓ پیام آزمایشی ارسال شد', !!r.error); };
$('#keySave').onclick = async (e) => { const b = e.currentTarget, o = $('#keyMsg'), k = $('#keyNew').value.trim(); if (!k) { say(o, 'کلید را وارد کنید.', true); return; } b.disabled = true; say(o, 'در حال بررسی کلید…'); const r = await post('/api/v1/system/key', { key: k }); b.disabled = false; if (r.error) { say(o, r.error, true); return; } $('#keyNew').value = ''; paintServer(r.data); say(o, '✓ کلید جدید معتبر بود و جایگزین شد'); };

loadServer().then(() => { if (!$("#srvLock").hidden) return; ping(document.createElement("span")); });
