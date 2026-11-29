// Exam results must reach parents: Telegram for connected parents, a WhatsApp link for the rest.
import test from 'node:test';
import assert from 'node:assert/strict';

const stores = new Map();
const request = (result) => {
  const req = {};
  queueMicrotask(() => { req.result = result; req.onsuccess?.({ target: req }); });
  return req;
};
const db = {
  objectStoreNames: { contains: () => true },
  transaction: (name) => {
    const store = stores.get(name) || stores.set(name, new Map()).get(name);
    const tx = {
      objectStore: () => ({
        getAll: () => request([...store.values()].map((r) => ({ ...r }))),
        put: (r) => { store.set(r.id, { ...r }); return request(r.id); },
        delete: (id) => { store.delete(id); return request(); },
      }),
    };
    setTimeout(() => tx.oncomplete?.(), 0);
    return tx;
  },
};
const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: () => null, length: 0 };
globalThis.window = { indexedDB: { open: () => request(db) }, dispatchEvent: () => true, localStorage: globalThis.localStorage, addEventListener() {}, removeEventListener() {} };
const sent = [];
globalThis.fetch = async (url, opts) => {
  if (String(url).includes('api.telegram.org')) {
    sent.push(JSON.parse(opts.body).chat_id);
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ ok: true, result: {} }) };
  }
  throw new Error('offline');
};

const { createLocalTableQueryBuilder: from } = await import('../src/lib/databaseAdapter.js');
const { sendExamResultsTelegram, saveSchoolTelegramSettings } = await import('../src/lib/telegramClient.js');

test('results go to every Telegram parent and the others get a WhatsApp link', async () => {
  await from('parents').insert([
    { id: 'p1', full_name: 'Mother A', phone: '9876543210', telegram_chat_id: '111', is_verified: true },
    { id: 'p2', full_name: 'Father B', phone: '98765 43211' },
  ]);
  await from('parent_students').insert([
    { id: 'l1', parent_id: 'p1', student_id: 's1' },
    { id: 'l2', parent_id: 'p2', student_id: 's2' },
  ]);
  saveSchoolTelegramSettings({ botToken: '123:abc', botUsername: 'TestBot' });
  const marks = [
    { student_id: 's1', full_name: 'A', roll_no: 1, marks_obtained: 80, is_absent: false },
    { student_id: 's2', full_name: 'B', roll_no: 2, marks_obtained: 20, is_absent: false },
    { student_id: 's3', full_name: 'C', roll_no: 3, marks_obtained: '', is_absent: false }, // no marks: not sent
  ];
  const res = await sendExamResultsTelegram({ examId: 'e1', examData: { id: 'e1', name: 'Unit Test', total_marks: 100, passing_marks: 35 }, marksData: marks });
  assert.equal(res.ok, true, res.error);
  assert.equal(res.sentCount, 1);
  assert.deepEqual(sent.map(String), ['111']);
  assert.equal(res.results.length, 2);
  const b = res.results.find((r) => r.student_id === 's2');
  assert.equal(b.telegram, 'not_connected');
  assert.match(b.whatsappUrl, /^https:\/\/wa\.me\/919876543211\?text=/);
  assert.match(decodeURIComponent(b.whatsappUrl), /Fail/);
});

test('nothing saved yet gives a clear message', async () => {
  const res = await sendExamResultsTelegram({ examId: 'e2', examData: { id: 'e2', name: 'X' }, marksData: [{ student_id: 's1', marks_obtained: '' }] });
  assert.equal(res.ok, false);
  assert.match(res.error, /No marks are saved/);
});
