// Service Worker: صف دانلود/آپلود. حالت در chrome.storage.local می‌ماند چون MV3 هر لحظه می‌تواند بخوابد.
import './lib/queue.js';
import './lib/transfer.js';
import './lib/updater.js';
const Q = self.CAQueue;
const T = self.CATransfer;
const U = self.CAUpdater;
const DEFAULTS = { backendUrl: '', token: '', minSeconds: 20, concurrency: 2, pollSeconds: 3 };
const MAX_UPLOAD_MB = 25;
const controllers = new Map(); // uid ← AbortController (کارهای زنده‌ی همین نمونه‌ی service worker)
let running = false;

const getSettings = async () => ({ ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) });
const getJobs = async () => (await chrome.storage.local.get('jobs')).jobs || {};

/* همه‌ی تغییرات صف پشت یک زنجیره‌ی سریالی انجام می‌شود تا دو دانلود هم‌زمان به‌روزرسانی هم را بازنویسی نکنند. */
let chain = Promise.resolve();
function mutateJobs(fn) {
  const p = chain.then(async () => {
    const jobs = await getJobs();
    const out = await fn(jobs);
    const next = out.jobs || jobs;
    await chrome.storage.local.set({ jobs: next });
    updateBadge(next);
    return out.result;
  });
  chain = p.catch(() => {});
  return p;
}
const patchJob = (uid, patch) => mutateJobs((jobs) => {
  if (!jobs[uid]) return { jobs };
  jobs[uid] = { ...jobs[uid], ...patch, updatedAt: Date.now() };
  return { jobs, result: jobs[uid] };
});
let creditFlag = null; // null | 'low' | 'empty' (از آخرین بررسی اعتبار)
function updateBadge() { // نشان روی آیکون افزونه عمداً غیرفعال است
  try { chrome.action.setBadgeText({ text: '' }); } catch (_) {}
}
/* هشدار اعتبار: هر ۵ دقیقه موجودی را می‌خواند؛ زیر ۰٫۵ دلار «$» زرد، تمام‌شده «!» قرمز روی آیکون افزونه (بدون نیاز به مجوز تازه) */
async function checkCredit() {
  try {
    const d = await api('/api/v1/credit'); const w = d.wallet, rem = w ? w.balance_usd : d.estimated_remaining;
    creditFlag = d.blocked ? 'empty' : rem != null && rem < 0.5 ? 'low' : null;
    await chrome.storage.local.set({ creditFlag }); updateBadge(await getJobs());
  } catch (_) { /* سرور در دسترس نیست */ }
}

function userError(message, code) { const e = new Error(message); e.userMessage = message; e.code = code; return e; }

async function api(path, opts = {}) {
  const s = await getSettings();
  if (!s.backendUrl || !s.token) throw userError('اتصال تنظیم نشده است. آدرس سرور و توکن را در تنظیمات وارد کنید.', 'no_config');
  let res;
  try {
    res = await fetch(s.backendUrl.replace(/\/$/, '') + path, { ...opts, headers: { Authorization: 'Bearer ' + s.token, ...(opts.headers || {}) } });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw userError('اتصال به سرور تحلیل برقرار نشد.', 'network');
  }
  if (res.status === 401) throw userError('توکن نامعتبر است.', 'auth');
  if (res.status === 404) throw userError('مورد یافت نشد.', 'not_found');
  if (!res.ok) {
    let msg = 'خطای سرور';
    try { const j = await res.json(); if (typeof j.detail === 'string') msg = j.detail; } catch (_) {}
    throw userError(msg, res.status === 429 ? 'rate_limit' : res.status >= 500 ? 'server_5xx' : 'server_4xx');
  }
  return res.json();
}

/* دانلود صوت: اول از طریق تب باز پنل (content script؛ گواهی و کوکی صفحه را دارد)، و فقط اگر تبی نبود مستقیم از service worker. */
async function findPanelTabs(url) {
  try { return await chrome.tabs.query({ url: new URL(url).origin + '/*' }); } catch (_) { return []; }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function tabComplete(tabId, maxMs = 25000) {
  await sleep(500); const t0 = Date.now();
  while (Date.now() - t0 < maxMs) { try { const t = await chrome.tabs.get(tabId); if (t.status === 'complete') return true; } catch (_) { return false; } await sleep(300); }
  return false;
}
/** پنل کناری از ما می‌خواهد روز مشخصی را در «ضبط مکالمات» پنل جستجو کنیم؛ نتیجه را content script در storage می‌نویسد. */
async function panelSearch(from, to) {
  const s = await chrome.storage.local.get('panelOrigin');
  let origin; try { origin = new URL(s.panelOrigin || 'https://192.168.139.15').origin; } catch (_) { origin = 'https://192.168.139.15'; }
  const url = origin + '/index.php?menu=monitoring';
  let tabs = []; try { tabs = await chrome.tabs.query({ url: origin + '/*' }); } catch (_) { /* */ }
  let tab = tabs.find((t) => /[?&]menu=monitoring/.test(t.url || '')) || tabs[0], created = false;
  try {
    if (!tab) { tab = await chrome.tabs.create({ url, active: false }); created = true; await tabComplete(tab.id); }
    else if (!/[?&]menu=monitoring/.test(tab.url || '')) { await chrome.tabs.update(tab.id, { url }); await tabComplete(tab.id); }
  } catch (e) { return { ok: false, error: 'open_failed', detail: String(e && e.message || e) }; }
  await sleep(1500);
  const send = () => chrome.tabs.sendMessage(tab.id, { type: 'CA_SEARCH', from, to }).catch((e) => ({ ok: false, error: /port closed|message channel closed/i.test(String(e && e.message)) ? 'navigated' : 'no_content', detail: String(e && e.message || e) }));
  let r = await send();
  if (r.error === 'no_content') { try { await chrome.tabs.reload(tab.id); await tabComplete(tab.id); await sleep(1500); r = await send(); } catch (_) { /* */ } }
  if (r.error === 'navigated') { await tabComplete(tab.id); await sleep(3500); r = { ok: true, navigated: true }; }
  return { ...r, tabId: tab.id, created };
}

async function downloadViaTabs(url, uid, signal) {
  const tabs = await findPanelTabs(url);
  for (const tab of tabs) {
    try {
      const buf = await T.pullWav((m) => chrome.tabs.sendMessage(tab.id, m), { url, id: uid + ':' + Date.now(), maxBytes: MAX_UPLOAD_MB << 20, signal });
      return new Blob([buf], { type: 'audio/wav' });
    } catch (e) {
      if (e.name === 'AbortError' || e.code) throw e; // خطای واقعی پنل
      /* تب content script ندارد (مثلاً قبل از نصب افزونه باز شده) → تب بعدی */
    }
  }
  return { tabs: tabs.length };
}

async function downloadDirect(url, signal, tabCount) {
  const hint = tabCount
    ? 'تب پنل پاسخ نمی‌دهد. صفحه‌ی پنل را یک‌بار رفرش کنید و دوباره تلاش کنید.'
    : 'تب پنل باز نیست. پنل را در یک تب باز کنید (و گواهی را بپذیرید) و دوباره تلاش کنید.';
  let res;
  try { res = await fetch(url, { credentials: 'include', signal }); }
  catch (e) {
    if (e.name === 'AbortError') throw e;
    throw userError(hint, 'panel_network');
  }
  if (!res.ok) throw userError('پنل پاسخ نامعتبر داد (' + res.status + ').', 'panel_http');
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_UPLOAD_MB << 20) throw userError(`حجم فایل بیش از ${MAX_UPLOAD_MB} مگابایت است.`, 'too_large');
  const buf = await res.arrayBuffer();
  if (!T.isWav(new Uint8Array(buf))) throw userError('نشست پنل منقضی شده. یک‌بار وارد پنل شوید و دوباره تلاش کنید.', 'session_expired');
  if (buf.byteLength > MAX_UPLOAD_MB << 20) throw userError(`حجم فایل بیش از ${MAX_UPLOAD_MB} مگابایت است.`, 'too_large');
  return new Blob([buf], { type: 'audio/wav' });
}

async function downloadWav(url, uid, signal) {
  const r = await downloadViaTabs(url, uid, signal);
  return r instanceof Blob ? r : downloadDirect(url, signal, r.tabs);
}

/** پس از claim شدن توسط pump، state برابر downloading است. */
async function runJob(uid) {
  const ctl = new AbortController(); controllers.set(uid, ctl);
  const alive = async () => { const j = (await getJobs())[uid]; return j && !j.cancelled ? j : null; };
  try {
    let job = await alive(); if (!job) return;
    const m = job.meta;
    if (!job.force) {
      try {
        const ex = await api('/api/v1/analyses/by-unique-id/' + encodeURIComponent(uid), { signal: ctl.signal });
        if (ex && ex.status === 'done') { await patchJob(uid, { state: 'done', analysisId: ex.id, score: ex.overall_score, grade: ex.grade }); return; }
      } catch (e) { if (e.code !== 'not_found') throw e; }
    }
    const blob = await downloadWav(m.downloadUrl, uid, ctl.signal);
    job = await alive(); if (!job) return;
    await patchJob(uid, { state: 'uploading' });
    const fd = new FormData();
    fd.append('file', blob, m.namefile || uid + '.wav');
    Object.entries({ unique_id: uid, namefile: m.namefile || '', call_date: m.date, call_time: m.time, src: m.src, dst: m.dst,
      panel_duration: m.durationText, talk_seconds: m.talkSec ?? '', seller_ext: m.extension || '', direction: m.direction || 'out', force: job.force ? 'true' : 'false' })
      .forEach(([k, v]) => fd.append(k, v ?? ''));
    const r = await api('/api/v1/analyses', { method: 'POST', body: fd, signal: ctl.signal });
    await patchJob(uid, { state: 'processing', analysisId: r.id, serverStatus: r.status, processingSince: Date.now(), error: null });
  } catch (e) {
    if (e.name === 'AbortError') return; // لغو شده؛ state را CANCEL تنظیم کرده است
    const job = (await getJobs())[uid];
    if (job && !job.cancelled) await patchJob(uid, Q.onFailure(job, e, Date.now()));
  } finally { controllers.delete(uid); }
}

/** وضعیت همه‌ی کارهای در حال پردازش با یک درخواست */
async function pollProcessing() {
  const jobs = await getJobs();
  const pend = Object.entries(jobs).filter(([, j]) => j.state === 'processing');
  if (!pend.length) return 0;
  const now = Date.now();
  const live = [];
  for (const [uid, j] of pend) {
    if (Q.processingTimedOut(j, now)) await patchJob(uid, { state: 'error', error: 'پردازش بیش از ۱۵ دقیقه طول کشید.', errorCode: 'timeout' });
    else live.push(uid);
  }
  if (!live.length) return 0;
  try {
    const st = await api('/api/v1/analyses/batch-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ unique_ids: live }) });
    for (const uid of live) {
      const a = st[uid];
      if (!a) await patchJob(uid, { state: 'error', error: 'این تحلیل روی سرور پیدا نشد.', errorCode: 'not_found' });
      else if (a.status === 'done') await patchJob(uid, { state: 'done', score: a.overall_score, grade: a.grade, serverStatus: 'done' });
      else if (a.status === 'failed') await patchJob(uid, { state: 'error', error: a.error_message || 'تحلیل ناموفق بود', errorCode: 'analysis_failed' });
      else await patchJob(uid, { serverStatus: a.status });
    }
  } catch (e) {
    if (e.code === 'auth' || e.code === 'no_config') for (const uid of live) await patchJob(uid, { state: 'error', error: e.userMessage, errorCode: e.code });
  }
  return live.length;
}

async function pump() {
  if (running) return; running = true;
  try {
    // کارهای یتیم (مثلاً service worker وسط دانلود خوابیده) به صف برمی‌گردند؛ قدیمی‌ها پاک می‌شوند
    await mutateJobs((jobs) => {
      const patches = Q.recoverOrphans(jobs, (u) => controllers.has(u));
      for (const [u, p] of Object.entries(patches)) jobs[u] = { ...jobs[u], ...p };
      return { jobs: Q.prune(jobs, Date.now()) };
    });
    for (;;) {
      const s = await getSettings();
      const claimed = await mutateJobs((jobs) => {
        const active = Object.values(jobs).filter((j) => Q.RUNNING.includes(j.state)).length;
        const uids = Q.pickRunnable(jobs, Date.now(), s.concurrency - active);
        uids.forEach((u) => { jobs[u] = { ...jobs[u], state: 'downloading', updatedAt: Date.now() }; });
        return { jobs, result: uids };
      });
      claimed.forEach((u) => { runJob(u); });
      const processing = await pollProcessing();
      const jobs = await getJobs();
      const busy = Object.values(jobs).some((j) => Q.RUNNING.includes(j.state) || (j.state === 'queued' && !j.cancelled));
      if (!busy && !processing) break;
      await new Promise((r) => setTimeout(r, Math.max(2, s.pollSeconds) * 1000));
    }
  } finally { running = false; }
}

chrome.alarms.create('pump', { periodInMinutes: 0.5 });
chrome.alarms.create('selfupdate', { periodInMinutes: 1 });
chrome.alarms.create('credit', { periodInMinutes: 5 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'pump') pump(); else if (a.name === 'selfupdate') selfUpdate(); else if (a.name === 'credit') checkCredit(); });

/* به‌روزرسانی خودکار: همگام‌ساز ویندوز فایل‌ها را روی دیسک عوض می‌کند؛ این‌جا فقط نسخه‌ی manifest روی دیسک با نسخه‌ی در حال اجرا
   مقایسه می‌شود و در صورت تفاوت (و نبودن کار فعال) اکستنشن خودش را reload می‌کند. جزئیات: lib/updater.js و docs/auto-update.md */
async function selfUpdate() {
  try {
    await U.check({
      running: chrome.runtime.getManifest().version,
      readDiskVersion: async () => (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version,
      isBusy: async () => Object.values(await getJobs()).some((j) => Q.RUNNING.includes(j.state)),
      reload: () => chrome.runtime.reload(),
      load: async () => (await chrome.storage.local.get('updater')).updater,
      save: (st) => chrome.storage.local.set({ updater: st }),
      fetchServerVersion: async () => (await api('/api/v1/ext/manifest')).version,
    });
  } catch (_) { /* بعداً دوباره تلاش می‌شود */ }
}

/* بعد از نصب/reload، تب‌های بازِ پنل content script جدید را ندارند (و نمونه‌ی قدیمی مرده است)؛ دوباره تزریق می‌کنیم تا نیازی به F5 نباشد. */
async function reinjectContentScripts() {
  try {
    const defs = [...(chrome.runtime.getManifest().content_scripts || [])];
    try { defs.push(...(await chrome.scripting.getRegisteredContentScripts())); } catch (_) {}
    for (const d of defs) {
      const files = d.js || []; if (!d.matches?.length || !files.length) continue;
      for (const tab of await chrome.tabs.query({ url: d.matches })) {
        try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files }); } catch (_) { /* تب ممنوع یا بسته شد */ }
      }
    }
  } catch (_) {}
}
/* مقداردهی اولیه از src/preset.json (آدرس سرور و توکن) تا کاربر چیزی وارد نکند؛ فقط اگر هنوز تنظیم نشده باشد */
async function seedPreset() {
  try {
    const cur = await chrome.storage.local.get(['backendUrl', 'token']);
    if (cur.backendUrl && cur.token) return;
    const p = await (await fetch(chrome.runtime.getURL('src/preset.json'))).json();
    if (p.backendUrl && p.token) await chrome.storage.local.set({ backendUrl: p.backendUrl, token: p.token });
  } catch (_) { /* preset وجود ندارد */ }
}
chrome.runtime.onStartup.addListener(() => seedPreset().then(pump).then(selfUpdate).then(checkCredit));
chrome.runtime.onInstalled.addListener((d) => seedPreset().then(pump).then(() => (['install', 'update'].includes(d && d.reason) ? reinjectContentScripts() : null)));

chrome.runtime.onMessage.addListener((msg, sender, send) => {
  (async () => {
    switch (msg.type) {
      case 'ENQUEUE': {
        const r = await mutateJobs((jobs) => { const o = Q.addJobs(jobs, msg.rows, { force: !!msg.force }); return { jobs: o.jobs, result: { added: o.added, skipped: o.skipped } }; });
        pump(); return { ok: true, ...r };
      }
      case 'CANCEL': {
        controllers.get(msg.uniqueId)?.abort();
        await patchJob(msg.uniqueId, { cancelled: true, state: 'cancelled' }); return { ok: true };
      }
      case 'RETRY': await patchJob(msg.uniqueId, { state: 'queued', error: null, errorCode: null, cancelled: false, attempts: 0, nextAttemptAt: 0 }); pump(); return { ok: true };
      case 'RETRY_ALL': {
        const n = await mutateJobs((jobs) => { let c = 0; for (const [u, j] of Object.entries(jobs)) if (j.state === 'error') { jobs[u] = { ...j, state: 'queued', error: null, errorCode: null, attempts: 0, nextAttemptAt: 0, updatedAt: Date.now() }; c++; } return { jobs, result: c }; });
        pump(); return { ok: true, retried: n };
      }
      case 'CLEAR_FINISHED': {
        const n = await mutateJobs((jobs) => { let c = 0; for (const [u, j] of Object.entries(jobs)) if (j.state === 'done' || j.state === 'cancelled') { delete jobs[u]; c++; } return { jobs, result: c }; });
        return { ok: true, cleared: n };
      }
      case 'GET_JOBS': return { jobs: await getJobs() };
      case 'UPDATE_STATUS': { const m = chrome.runtime.getManifest(); return { version: m.version, versionName: m.version_name || m.version, ...((await chrome.storage.local.get('updater')).updater || {}) }; }
      case 'BATCH_STATUS': {
        try { return { data: await api('/api/v1/analyses/batch-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ unique_ids: msg.uniqueIds }) }) }; }
        catch (e) { return { error: e.userMessage, code: e.code }; }
      }
      case 'API': try { return { data: await api(msg.path, msg.init) }; } catch (e) { return { error: e.userMessage, code: e.code }; }
      case 'PANEL_SEARCH': return panelSearch(String(msg.from || ''), String(msg.to || ''));
      case 'OPEN_PANEL': await chrome.sidePanel.open({ tabId: sender.tab.id }); return { ok: true };
      default: return { error: 'unknown' };
    }
  })().then(send);
  return true;
});
chrome.sidePanel.setPanelBehavior?.({ openPanelOnActionClick: true });
getJobs().then(updateBadge); checkCredit();
