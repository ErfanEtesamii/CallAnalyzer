/* شبیه‌ساز chrome.* برای پیش‌نمایش پنل بدون نصب اکستنشن. فقط برای توسعه؛ در زیپ نهایی نیست. */
(() => {
  const q = new URLSearchParams(location.search);
  const T = (s) => s; const seg = (a, b, sp, text) => ({ start: a, end: b, speaker: sp, text });
  const segments = [
    seg(0, 6, 'S1', 'سلام وقت بخیر، من از مجموعه‌ی فراز هنر تماس می‌گیرم. با آقای رضایی صحبت می‌کنم؟'),
    seg(6, 8, 'S2', 'بله بفرمایید'),
    seg(8, 22, 'S1', 'ما هدیه‌های سازمانی از جنس صنایع‌دستی ایرانی تولید می‌کنیم. برای مناسبت‌های پایان سال هدیه‌ای برای همکاران در نظر دارید؟'),
    seg(22, 30, 'S2', 'آره، هر سال برای عید یه چیزی می‌دیم ولی هنوز تصمیم نگرفتیم'),
    seg(30, 44, 'S1', 'عالیه. معمولاً چه تعداد هدیه نیاز دارید و بودجه‌ی تقریبی برای هر نفر چقدره؟'),
    seg(44, 55, 'S2', 'حدود دویست نفر، شاید دو میلیون برای هر نفر. قیمت‌ها چطوره؟'),
    seg(55, 72, 'S1', 'قیمت بستگی به طرح داره. می‌تونم کاتالوگ رو بفرستم و طرح‌های ترمه و خاتم رو نشونتون بدم'),
    seg(72, 80, 'S2', 'کمی گرونه به نظر میاد، پارسال از یه جای دیگه گرفتیم'),
    seg(80, 100, 'S1', 'حتماً. مشکل کجا بود؟ از تأمین‌کننده‌ی قبلی راضی بودید؟ ما امکان چاپ نام روی بسته‌بندی هم داریم'),
    seg(100, 112, 'S2', 'کیفیت بسته‌بندیش خوب نبود. کاتالوگ رو بفرستید ببینم'),
    seg(112, 125, 'S1', 'چشم، همین امروز می‌فرستم. فردا ساعت ده زنگ بزنم نظرتون رو بپرسم؟'),
    seg(125, 135, 'S2', 'فردا بعدازظهر بهتره'),
    seg(135, 149, 'S1', 'باشه، فردا ساعت چهار. ممنون از وقتتون، روز خوبی داشته باشید'),
  ];
  const ev = (t, qt) => ({ timestamp: t, speaker: 'S1', quote: qt });
  const C = (id, name, score, extra = {}) => ({ id, name, score, applicable: score != null, confidence: .8, reasoning: extra.r || 'نمونه‌ی توضیح مدل درباره‌ی این معیار بر اساس شواهد مکالمه.', evidence: extra.e || [], improvement: extra.i || '', better_phrase_example: extra.b || '', max_score: 10 });
  const analysis = {
    id: 1, unique_id: 'demo.1', status: q.get('fail') ? 'failed' : 'done', error_code: 'llm_http', error_message: 'خطای مدل زبانی (403): pre-consume quota failed, remaining user quota: $0.003146, required pre-consume quota: $0.005078 (request id: 2026120422355)', seller_ext: '14', seller_name: null, call_datetime: '2026-11-17T13:34:14', dst_masked: '0912***4302', real_duration: 149, percentile: 68,
    transcript: { provider: 'mock', segments }, has_audio: false, cost_usd: 0.012, notes: [{ text: 'مشتری جدی است؛ پیگیری هفته‌ی آینده.', created_at: 1764900000 }],
    quality: { level: q.get('q') || 'warn', reasons: ['چند بخش نامفهوم است.'], unclear: 2 },
    result: {
      call_validity: { is_analyzable: true, call_type: 'cold_new' }, summary: 'تماس سرد با مدیر منابع انسانی؛ علاقه‌ی اولیه و درخواست کاتالوگ.',
      participants: { seller_speaker: 'S1', customer_speaker: 'S2' },
      computed_metrics: { available: true, negative_word_count: 4, name_usage_count: 3, customer_name_used: 'استادی', name_usage_times: [3, 41, 95], negative_words_found: [{ word: 'نه', label: 'پاسخ منفی/رد', category: 'negative_answer', count: 2, times: [52, 110] }, { word: 'فکر می‌کنم', label: 'عبارت تردیدآمیز', category: 'hedging', count: 1, times: [75] }, { word: 'در واقع', label: 'عبارت پُرکننده', category: 'filler', count: 1, times: [88] }] },
      overall: { score: 72, grade: 'B', rank_label: 'خوب', confidence: .82, headline: 'شروع حرفه‌ای و کشف نیاز خوب؛ اعتراض قیمت بدون پرسش عمیق رد شد.' },
      warnings: ['تفکیک گوینده‌ها با اطمینان متوسط انجام شده است.'],
      talk_share: { available: true, basis: 'seconds', customer_pct: 47, seller_pct: 53, disc_type: 'D', disc_name: 'غالب', target_pct: 15, range: [10, 20], pos: 1, verdict: 'above', mismatch: true, low_confidence: true, note: 'سهم صحبت مشتری با تیپ تشخیص‌داده‌شده همخوان نیست؛ تشخیص تیپ کم‌اعتبار است.', disc_confidence: 0.3 },
      customer_status: { stage: 'warm_followup', interest_level: 7, disc: { type: 'I', confidence: 0.7, adaptation_scored: { type: 'I', flow: 'ایجاد حس خوب ← حفظ انرژی ← حرکت آرام به سمت تصمیم', ok: 5, total: 8, dos: [{ item: 'انرژی', ok: true, evidence: 'ادامه‌ی گپ دوستانه' }, { item: 'تعریف به‌جا', ok: false, evidence: '' }], donts: [{ item: 'عدد و جزئیات زیاد', ok: false, evidence: 'پرسش پیاپی ابعاد' }, { item: 'لحن خشک', ok: true, evidence: '' }] }, reasoning: 'جمله‌های بلند و پرانرژی، داستان‌گویی درباره‌ی مناسبت‌های سازمان' },
        buying_signals: [{ timestamp: '00:44', quote: 'قیمت‌ها چطوره؟' }, { timestamp: '01:40', quote: 'کاتالوگ رو بفرستید ببینم' }],
        objections: [{ timestamp: '01:12', type: 'price', quote: 'کمی گرونه به نظر میاد', handled: false }] },
      next_best_action: { recommendation: 'ارسال کاتالوگ طرح‌های ترمه و خاتم تا پایان امروز', suggested_followup: 'پیگیری تلفنی فردا ساعت ۱۶', talking_points: ['مشکل بسته‌بندی تأمین‌کننده‌ی قبلی را بپرسید', 'نمونه‌ی چاپ نام روی بسته‌بندی را نشان دهید', 'ارزش را به‌جای قیمت هر عدد، روی مجموعه‌ی ۲۰۰ نفره بگویید'] },
      criteria: [
        C('opening_intro', 'شروع و معرفی', 8.5, { e: [ev('00:00', 'سلام وقت بخیر، من از مجموعه‌ی فراز هنر تماس می‌گیرم')], r: 'معرفی کوتاه و محترمانه با نام مجموعه انجام شد.' }),
        C('rapport_trust', 'ایجاد اعتماد و ارتباط', 7.5),
        C('needs_discovery', 'کشف نیاز', 8, { e: [ev('00:30', 'چه تعداد هدیه نیاز دارید و بودجه‌ی تقریبی برای هر نفر چقدره؟')] }),
        C('active_listening', 'گوش دادن فعال', 6.5, { i: 'پس از «حدود دویست نفر» یک جمله‌ی بازتابی بگویید تا مشتری حس شنیده‌شدن کند.' }),
        C('questioning_technique', 'تکنیک پرسشگری', 7),
        C('value_presentation', 'ارائه‌ی ارزش', 6, { e: [ev('00:55', 'قیمت بستگی به طرح داره')], i: 'قبل از اعلام قیمت، ارزش و تمایز را بگویید.', b: 'برای ۲۰۰ نفر معمولاً مجموعه‌ی ترمه را پیشنهاد می‌دهیم؛ هم اصیل است و هم نام شرکت روی بسته چاپ می‌شود.' }),
        C('objection_handling', 'مدیریت اعتراض', 4.5, { r: 'اعتراض قیمت با «حتماً» پذیرفته شد و پرسشی برای کشف ریشه‌ی آن مطرح نشد.', e: [ev('01:12', 'کمی گرونه به نظر میاد'), { timestamp: '01:30', speaker: 'S1', quote: 'جمله‌ای که در ترنسکریپت نیست', verified: false }], i: 'قبل از پاسخ، بپرسید «گران‌تر نسبت به چه؟».', b: 'گرون‌تر نسبت به چی؟ اگه بدونم مقایسه با کدوم طرحه، بهتر می‌تونم کمک کنم.' }),
        C('closing_next_step', 'گرفتن قدم بعدی', 9, { e: [ev('02:05', 'فردا ساعت ده زنگ بزنم نظرتون رو بپرسم؟')] }),
        C('followup_quality', 'کیفیت پیگیری', null),
        C('professionalism_ethics', 'حرفه‌ای‌گری و اخلاق', 9),
        C('call_control_structure', 'کنترل و ساختار تماس', 7.5),
        C('product_market_knowledge', 'دانش محصول و بازار', 5.5),
      ],
      seller_performance: { techniques_used: ['سؤال باز', 'ساندویچ قیمت', 'بازتاب'], strengths: ['قدم بعدی دقیق و زمان‌دار گرفته شد', 'پرسش درباره‌ی تعداد و بودجه در زمان مناسب مطرح شد'], weaknesses: ['اعتراض قیمت بدون کاوش پذیرفته شد', 'ارزش محصول پیش از قیمت توضیح داده نشد'], compliance_flags: [{ type: 'تعهد بدون بررسی', severity: 'low', quote: 'همین امروز می‌فرستم' }] },
      coaching: { top_3_improvements: [{ criterion: 'needs_discovery', issue: 'فقط یک سؤال درباره‌ی مناسبت‌ها پرسیده شد.', evidence: '[00:52] «حالا من خیلی دوست دارم بدونم که شما چه مناسبت‌هایی بیشتر خرید می‌کنید؟»', action: 'پس از پاسخ منفی، دو سؤال کلیدی درباره‌ی مخاطب هدیه و تصمیم‌گیر بپرسید.', example: 'آقای محمدی، برای پرسنل هدیه می‌خواید یا مشتریان مهم؟' }, 'اعتراض قیمت را با پرسش «گران‌تر نسبت به چه؟» بشکافید.', 'پیش از قیمت، ۲ تمایز اصلی را بگویید (اصالت و چاپ نام).', 'پس از دریافت عدد تعداد، آن را بازگو کنید.'] },
      lead_info: { contact_name: 'آقای رضایی', contact_title: null, 'occasion(s)': ['عید', 'پایان سال'], budget_range: 'حدود ۲ میلیون برای هر نفر', volume: 'حدود ۲۰۰ نفر', previous_supplier: 'یک مجموعه‌ی دیگر (نامشخص)', timeline: null, main_challenges: 'کیفیت بسته‌بندی', decision_criteria: null, agreed_next_step: 'ارسال کاتالوگ و تماس فردا ساعت ۱۶', followup_datetime: null },
    },
  };
  const mk = (i, grade, score, ext, stage) => ({ id: i + 10, unique_id: 'h.' + i, status: 'done', seller_ext: ext, call_datetime: `2026-11-${10 + i}T1${i % 9}:20:00`, dst_masked: `0912***${4300 + i * 7}`, grade, overall_score: score, customer_stage: stage });
  const history = [mk(7, 'A', 91, '33', 'hot_ready'), mk(6, 'B', 72, '14', 'warm_followup'), mk(5, 'C', 61, '14', 'nurturing'), mk(4, 'D', 44, '14', 'not_now'), mk(3, 'F', 28, '33', 'lost_competitor'), mk(2, null, null, '14', 'no_conversation')];
  /* تماس‌های نمونه برای تب «انتخاب»: امروز و دیروز، چند داخلی، شخصی/ثابت */
  const mkCalls = (() => {
    const now = Math.floor(Date.now() / 1000), o = {}, nums = ['09121234567', '02188776655', '09351112233', '03132223344', '09100001111', '02122334455', '09371234000', '1234567'];
    const exts = ['13', '33', '25', '44', '14', '18'];
    for (let i = 0; i < 26; i++) {
      const ts = now - 60 * (20 + i * 17) - (i > 17 ? 86400 : 0), uid = ts + '.' + (100 + i), out = i % 4 !== 3, n = nums[i % nums.length], ext = exts[i % exts.length];
      o[uid] = { uniqueId: uid, namefile: 'x.wav', downloadUrl: 'https://p/x' + i, date: '', time: '', src: out ? ext : n, dst: out ? n : ext, durationSec: 65 + ((i * 53) % 400), durationText: '', type: '', extension: ext, direction: out ? 'out' : 'in' };
    }
    return o;
  })();
  const store = { calls: mkCalls, theme: q.get('theme') || 'auto', sellersText: '14=سارا محمدی\n33=علی کریمی', focusUid: 'demo.1', backendUrl: 'https://x.local', token: 't',
    jobs: { a: { state: 'processing', serverStatus: 'transcribing', updatedAt: 3, meta: { dst: '09120264302' } }, b: { state: 'downloading', updatedAt: 2, meta: { dst: '09355370600' } }, c: { state: 'done', updatedAt: 1, meta: { dst: '09122592580' } }, d: { state: 'error', error: 'نشست پنل منقضی شده؛ یک‌بار وارد پنل شوید.', updatedAt: 0, meta: { dst: '09127025479' } } } };
  if (q.get('setup')) { delete store.backendUrl; delete store.token; delete store.focusUid; }
  window.chrome = {
    permissions: { request: async () => true }, scripting: { unregisterContentScripts: async () => {}, registerContentScripts: async () => {} },
    storage: { local: { get: async (k) => { const o = {}; (Array.isArray(k) ? k : [k]).forEach((x) => { if (x in store) o[x] = store[x]; }); return o; }, set: async (o) => Object.assign(store, o), remove: async () => {} }, onChanged: { addListener() {} } },
    runtime: { openOptionsPage() {}, getManifest: () => ({ version: 'dev' }), sendMessage: async (m) => {
      if (m.type === 'PANEL_SEARCH') { window.__posts = (window.__posts || []).concat([['PANEL_SEARCH', m.from, m.to, m.ext]]); return q.get('searchfail') ? { ok: false, error: 'no_table' } : { ok: true, n: 3 }; }
      if (m.type === 'ENQUEUE') { window.__posts = (window.__posts || []).concat([['ENQUEUE', JSON.stringify(m.rows.map((r) => r.uniqueId))]]); return { ok: true, added: m.rows.length, skipped: 0 }; }
      if (m.type === 'GET_JOBS') return { jobs: store.jobs };
      if (m.type !== 'API') return { ok: true };
      const p = m.path;
      if (q.get('setup')) return { error: 'آدرس سرور و توکن را در تنظیمات وارد کنید.', code: 'no_config' };
      if (p === '/health') return { data: { ok: true } };
      if (p.startsWith('/api/v1/credit')) return { data: { spent_today: 0.05, spent_30d: 1.2, blocked: q.get('blocked') === '1', estimated_remaining: null, real_cost_per_call: { avg: 0.0087, n: 6 }, wallet: q.get('unl') ? { balance_usd: 99999999.8, limit_usd: 100000000, used_usd: 0.2 } : { balance_usd: q.get('blocked') === '1' ? 0.003146 : q.get('low') ? 0.3 : 6.42, limit_usd: 10, used_usd: 3.58 }, remaining_usd: 0.003 } };
      if (p === '/api/v1/version') return { data: { backend: '1.9.0', rubric: '2.3' } };
      if (p === '/api/v1/system') return { data: { version: 'dev', config: { daily_budget_usd: 10, retention_audio_days: 3, llm_stream: false, sellers: { 14: 'خانم حیدریان', 18: 'خانم حیدری' } }, backup: { last: { name: 'a.db', size: 4404019, at: Date.now() / 1000 - 7200 }, count: 5, keep: 14, auto: 'روزانه', items: [4, 3, 2].map((i) => ({ name: 'x' + i, size: 4000000 + i * 1e5, at: Date.now() / 1000 - i * 86400 })) }, alert: { enabled: false, chat_id: '', threshold: 1, token_hint: '', last: null }, key: { hint: '…8f2a', from_panel: false, provider: 'deepseek' } } };
      if (p.startsWith('/api/v1/system/')) { window.__posts = (window.__posts || []).concat([[p, (m.init || {}).body || '']]); return { data: { ok: true, config: { daily_budget_usd: 10, retention_audio_days: 3, llm_stream: false, sellers: { 14: 'خانم حیدریان' } }, alert: { enabled: false, chat_id: '', threshold: 1, token_hint: '' }, key: { hint: 'sk-…ab12', from_panel: true }, backup: { last: { name: 'b.db', size: 4500000, at: Date.now() / 1000 }, count: 6, keep: 14, items: [] }, alert: { token_hint: '…abcd' }, key: { hint: '…new1' } } }; }
      if (p.startsWith('/api/v1/followups?') && p.includes('done=1')) return { data: { followups: [{ id: 3, kind: 'followup', seller_name: 'خانم حیدری', what: 'ارسال نمونه' }], objections: [] } };
      if (p.startsWith('/api/v1/followups') && !(m.init || {}).method) return { data: { followups: [{ id: 6, kind: 'followup', unique_id: 'demo.6', seller_ext: '14', seller_name: 'خانم حیدریان', dst_masked: '0912***4302', age_days: 3.2, when: 'فردا ساعت ۱۶', what: 'ارسال کاتالوگ و پیگیری قیمت' }], objections: [{ id: 5, kind: 'obj0', unique_id: 'demo.5', seller_ext: '14', seller_name: 'خانم حیدریان', dst_masked: '0935***0600', age_days: 0.4, type: 'قیمت', quote: 'قیمتتون از رقیب بالاتره', timestamp: '01:12' }] } };
      if (p.startsWith('/api/v1/report/weekly') ) return { data: { days: 7, calls: 18, avg: 66.4, prev_avg: 61.2, generated_at: '2026-12-05 10:00', sellers: [{ ext: '14', name: 'خانم حیدریان', calls: 11, avg: 71, prev_avg: 64, delta: 7, best: 92, worst: 40, weakest: [['کشف نیاز', 4.2], ['کلوزینگ', 5.1]], strongest: [['ایجاد اعتماد', 8.6]], repeated_weak: [['کشف نیاز', 6]], coaching: [{ t: 'کشف نیاز', d: 'فقط یک سؤال مناسب پرسیده شد؛ با سؤال‌های باز، مخاطب هدیه و بودجه را کشف کنید.' }, { t: 'قدم بعدی', d: 'زمان دقیق پیگیری مشخص نشد؛ در پایان تماس قرار بعدی را قطعی کنید.' }] }, { ext: '18', name: 'خانم حیدری', calls: 7, avg: 58, prev_avg: 60, delta: -2, best: 80, worst: 31, weakest: [['اعتراض‌گیری', 3.9]], strongest: [], repeated_weak: [], coaching: [] }] } };
      if (p.includes('status=failed')) return { data: { items: [{ id: 11, unique_id: 'demo.11', status: 'failed', seller_ext: '14', seller_name: 'خانم حیدریان', dst_masked: '0905***0865', call_datetime: '2026-11-30T13:10:00', error_code: 'llm_http', error_message: 'HTTP 403 pre-consume quota failed, remaining user quota: $0.003146' }, { id: 12, unique_id: 'demo.12', status: 'failed', seller_ext: '12', dst_masked: '0910***1102', call_datetime: '2026-11-30T12:51:00', error_code: 'timeout', error_message: 'LLM_TIMEOUT' }] } };
      if (q.get('empty') && p.startsWith('/api/v1/sellers')) return { data: [] };
      if (p.startsWith('/api/v1/analyses/by-unique-id') || p === '/api/v1/analyses/1') return { data: analysis };
      if (p.startsWith('/api/v1/analyses?')) return { data: { items: q.get('empty') ? [] : history } };
      if (p === '/api/v1/sellers/stats') return { data: [{ seller_ext: '33', calls: 12, avg_score: 81 }, { seller_ext: '14', calls: 20, avg_score: 66 }, { seller_ext: '15', calls: 5, avg_score: 49 }] };
      if ((m.init || {}).method === 'DELETE') { window.__posts = (window.__posts || []).concat([['DELETE ' + p, '']]); return { data: { ok: true } }; }
      if ((m.init || {}).method === 'POST') { window.__posts = (window.__posts || []).concat([[p, (m.init || {}).body || '']]); return { data: { ok: true } }; }
      return { data: {} };
    } },
  };
  window.__tab = q.get('tab');
})();
