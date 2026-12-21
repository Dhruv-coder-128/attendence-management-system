// Money rules in one place: concession, late fine, UPI link and the day's collection.
const KEY = 'sms_fee_settings';
export const DEFAULT_FEE_SETTINGS = { upiId: '', upiName: '', finePerDay: 0, fineGraceDays: 0, fineMax: 0 };

export function getFeeSettings() {
  try { return { ...DEFAULT_FEE_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULT_FEE_SETTINGS; }
}
export function saveFeeSettings(settings) {
  localStorage.setItem(KEY, JSON.stringify(settings));
}

export const isUpiId = (value) => /^[\w.-]{2,}@[a-zA-Z][\w.-]{1,}$/.test(String(value || '').trim());

/** Standard UPI payment link: any UPI app opens it with the school and amount filled in. */
export function upiLink({ upiId, upiName }, amount, note) {
  if (!isUpiId(upiId) || !(amount > 0)) return '';
  const q = (v) => encodeURIComponent(String(v || '').slice(0, 60));
  return `upi://pay?pa=${upiId.trim()}&pn=${q(upiName || 'School')}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${q(note)}`;
}

/** Fine for paying after the due date. 0 when the school has not set one. Dates are YYYY-MM-DD. */
export function lateFine(settings, pending, dueDate, today) {
  const perDay = Number(settings.finePerDay) || 0;
  if (!(perDay > 0) || !(pending > 0) || !dueDate || !today) return { days: 0, amount: 0 };
  const days = Math.round((Date.parse(today) - Date.parse(dueDate)) / 86400000);
  if (!(days > (Number(settings.fineGraceDays) || 0))) return { days: 0, amount: 0 };
  const max = Number(settings.fineMax) || 0;
  const amount = Math.round(days * perDay);
  return { days, amount: max > 0 ? Math.min(amount, max) : amount };
}

/** All money received on one day, from the payment list kept on each fee record. */
export function collectionOn(feeRecords, students, date) {
  const byId = new Map(students.map((s) => [s.id, s]));
  const rows = [];
  for (const rec of feeRecords) {
    for (const p of rec.payments || []) {
      if (p.date === date) rows.push({ ...p, student: byId.get(rec.student_id) || null });
    }
  }
  rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const byMethod = {};
  let fees = 0;
  let fines = 0;
  for (const r of rows) {
    const amount = Number(r.amount) || 0;
    const fine = Number(r.fine) || 0;
    fees += amount;
    fines += fine;
    byMethod[r.method] = (byMethod[r.method] || 0) + amount + fine;
  }
  return { rows, byMethod, fees, fines, total: fees + fines };
}
