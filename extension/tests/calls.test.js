const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../src/lib/calls.js');

test('classify: شخصی/ثابت/سایر', () => {
  for (const n of ['09121234567', '+989121234567', '00989121234567', '989121234567', '9121234567', '۰۹۱۲۱۲۳۴۵۶۷']) assert.equal(C.classify(n), 'mobile', n);
  for (const n of ['02188776655', '+982188776655', '03132223344', '88776655', '۰۲۱۸۸۷۷۶۶۵۵']) assert.equal(C.classify(n), 'landline', n);
  for (const n of ['', '1234', '0912', '123456789012345', 'abc']) assert.equal(C.classify(n), 'other', n);
});
test('otherParty بر اساس جهت', () => {
  assert.equal(C.otherParty({ direction: 'out', src: '14', dst: '09121234567' }), '09121234567');
  assert.equal(C.otherParty({ direction: 'in', src: '02188776655', dst: '14' }), '02188776655');
  assert.equal(C.otherParty({ src: '02188776655', dst: '14' }), '02188776655');
});
test('روز تهران: ۲۳:۳۰ تهران همان روز است نه روز بعد UTC', () => {
  const ts = Date.UTC(2026, 11, 5, 20, 0, 0) / 1000; // 23:30 تهران
  assert.equal(C.dayKey(ts), '2026-12-05');
  assert.equal(C.dayKey(ts + 3600), '2026-12-06'); // 00:30 تهران
  assert.equal(C.shiftDay('2026-12-05', -1), '2026-12-04');
  assert.equal(C.shiftDay('2026-12-31', 1), '2027-01-01');
});
const T = Date.UTC(2026, 11, 5, 6, 0, 0) / 1000; // ۰۹:۳۰ تهران ۱۴ آذر
const mk = (i, o) => ({ uniqueId: `${T + i * 60}.${i}`, downloadUrl: 'http://p/x' + i, durationSec: 90, direction: 'out', src: '14', dst: '09121234567', extension: '14', ...o });
test('build: فیلتر مدت/ضبط/داخلی/پاسخ‌نشده و ترتیب شخصی ← ثابت ← سایر', () => {
  const calls = {}; const add = (c) => { calls[c.uniqueId] = c; return c; };
  const m1 = add(mk(1, { durationSec: 70 })), m2 = add(mk(2, { durationSec: 200 }));
  const l1 = add(mk(3, { dst: '02188776655', durationSec: 150 }));
  const o1 = add(mk(4, { dst: '1234', direction: 'in', src: '5555555' }));
  add(mk(5, { durationSec: 59 }));                        // کوتاه
  add(mk(6, { downloadUrl: null }));                      // بدون ضبط
  const noans = add(mk(7)); const internal = add(mk(8));
  const cdr = { [noans.uniqueId]: { disposition: 'no_answer', talkSec: 0 }, [internal.uniqueId]: { internal: true, disposition: 'answered', talkSec: 100 } };
  const r = C.build(calls, cdr, { minSec: 60 });
  assert.equal(r.day, '2026-12-05');
  assert.deepEqual(r.groups.mobile.map((i) => i.uid), [m2.uniqueId, m1.uniqueId]); // مدت بیشتر اول
  assert.deepEqual(r.groups.landline.map((i) => i.uid), [l1.uniqueId]);
  assert.equal(r.groups.other.length, 0 + (C.otherParty(o1) === '5555555' ? 1 : 0));
  assert.equal(r.exts['14'], r.total);
});
test('build: فیلتر داخلی و روز، و cdr بر مدت/داخلی اولویت دارد', () => {
  const a = mk(1, { extension: null }), b = mk(2, { extension: '13' }), c = mk(3, { uniqueId: `${T - 86400}.9`, extension: '13' });
  const calls = { [a.uniqueId]: a, [b.uniqueId]: b, [c.uniqueId]: c };
  const cdr = { [a.uniqueId]: { extension: '33', talkSec: 300, disposition: 'answered' } };
  const all = C.build(calls, cdr, { day: '2026-12-05' });
  assert.deepEqual(all.exts, { 33: 1, 13: 1 });
  assert.equal(C.build(calls, cdr, { day: '2026-12-05', ext: '33' }).groups.mobile[0].talk, 300);
  assert.equal(C.build(calls, cdr, { day: '2026-12-05', ext: '13' }).total, 1);
  assert.deepEqual(all.days.map((d) => d.day), ['2026-12-05', '2026-12-04']);
});
test('extName اولویت‌ها', () => {
  assert.equal(C.extName('13'), 'آقای سورانی');
  assert.equal(C.extName('13', { 13: 'محلی' }, { 13: 'سرور' }), 'محلی');
  assert.equal(C.extName('99'), 'داخلی 99');
  assert.equal(C.extName('—'), 'نامشخص');
});
test('jalaliStr: فرمت ستون تاریخ پنل', () => {
  assert.equal(C.jalaliStr('2026-12-05'), '1405/09/14');
  assert.equal(C.jalaliStr('2026-03-21'), '1405/01/01');
  assert.equal(C.jalaliStr('2026-11-17'), '1405/08/26');
});
test('j2g / jparts رفت‌وبرگشت و طول ماه', () => {
  assert.equal(C.j2g(1405, 9, 14), '2026-12-05');
  assert.equal(C.j2g(1405, 1, 1), '2026-03-21');
  for (let m = 1; m <= 12; m++) { const k = C.j2g(1405, m, 1); assert.deepEqual(C.jparts(k), { y: 1405, m, d: 1 }); }
  assert.equal(C.jMonthLen(1405, 1), 31); assert.equal(C.jMonthLen(1405, 8), 30); assert.equal(C.jMonthLen(1405, 12), 29); assert.equal(C.jMonthLen(1403, 12), 30);
  assert.equal(C.jFirstDow(1405, 9), 1);
});
test('build: بازه‌ی چندروزه', () => {
  const mk = (uid, n) => [uid, { uniqueId: uid, downloadUrl: 'x', direction: 'out', dst: n, src: '13', extension: '13', durationSec: 120 }];
  const calls = Object.fromEntries([mk('1796000000.1', '09121234567'), mk('1796100000.2', '09121234568'), mk('1797000000.3', '09121234569')]);
  const a = C.build(calls, {}, { from: C.dayKey(1796000000), to: C.dayKey(1796100000) });
  assert.equal(a.total, 2);
});
