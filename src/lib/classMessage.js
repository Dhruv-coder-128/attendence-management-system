// A message to the parents of one class (homework, class notice).
import { parentOf } from './officeTools.js';

export function homeworkText({ school, className, subject, date, text }) {
  return [`Homework - ${className}`, `${subject ? `Subject: ${subject} | ` : ''}Date: ${date}`, '', text.trim(), school ? `\n- ${school}` : ''].join('\n').trim();
}

/**
 * Who gets it: every verified Telegram chat linked to a student of the class (once, even with two
 * children there). Students with no connected parent are listed so they can be sent by WhatsApp.
 */
export function classRecipients(students, classId) {
  const chats = new Set();
  const others = [];
  for (const s of students.filter((x) => x.batch_id === classId && String(x.status || '').toLowerCase() !== 'inactive')) {
    const linked = (s.parent_students || []).map((l) => l.parents).filter((p) => p?.telegram_chat_id && p.is_verified);
    if (linked.length) linked.forEach((p) => chats.add(String(p.telegram_chat_id)));
    else others.push({ id: s.id, name: s.full_name, phone: parentOf(s).phone });
  }
  return { chats: [...chats], others };
}
