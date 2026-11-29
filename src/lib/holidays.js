/**
 * School holidays: [{ date: 'YYYY-MM-DD', name }]. One list for the whole school.
 * Kept in its own localStorage key, so it goes into every backup and no settings save can overwrite it.
 * No attendance can be taken on a holiday (PC, register and teacher phones).
 */
const KEY = 'sms_holidays';
export const HOLIDAYS_EVENT = 'sms_holidays_updated';

export function getHolidays() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((h) => h && /^\d{4}-\d{2}-\d{2}$/.test(h.date)) : [];
  } catch {
    return [];
  }
}

export const holidayOn = (date) => getHolidays().find((h) => h.date === date) || null;

/** name = null removes the holiday on that date. */
export function setHoliday(date, name) {
  const list = getHolidays().filter((h) => h.date !== date);
  if (name !== null) list.push({ date, name: String(name || '').trim().slice(0, 60) || 'Holiday' });
  list.sort((a, b) => a.date.localeCompare(b.date));
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(HOLIDAYS_EVENT));
}

export const formatDay = (date) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
