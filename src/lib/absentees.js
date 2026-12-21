// Today's absent students of the whole school, and the message their parents get.
import { parentOf, indianDate } from './officeTools.js';

/** One entry per absent student (newest mark wins), with the verified Telegram chats of the family. */
export function absentees(students, attendance, date) {
  const latest = new Map();
  for (const a of attendance) {
    if (a.date !== date || !a.status || a.status === 'Pending') continue;
    const old = latest.get(a.student_id);
    if (!old || String(a.updated_at || '') >= String(old.updated_at || '')) latest.set(a.student_id, a);
  }
  return students
    .filter((s) => latest.get(s.id)?.status === 'Absent' && String(s.status || '').toLowerCase() !== 'inactive')
    .map((s) => ({
      student: s,
      chats: [...new Set((s.parent_students || []).map((l) => l.parents)
        .filter((p) => p?.telegram_chat_id && p.is_verified).map((p) => String(p.telegram_chat_id)))],
      phone: parentOf(s).phone,
    }));
}

export function absentText({ name, className, date, school }) {
  return [`Dear parent, ${name}${className ? ` (${className})` : ''} was absent on ${indianDate(date)}.`, 'If this is not correct, please contact us.', school ? `- ${school}` : ''].filter(Boolean).join('\n');
}
