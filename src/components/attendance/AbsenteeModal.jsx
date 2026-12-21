import React, { useEffect, useState } from 'react';
import { Send, MessageCircle } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { supabase } from '../../lib/supabase';
import { getSchoolTelegramSettings, sendDirectTelegramMessage } from '../../lib/telegramClient';
import { absentees, absentText } from '../../lib/absentees';
import { getAcademySettings } from '../../lib/academySettings';
import { openExternalLink } from '../../lib/externalOpener';
import { indianDate } from '../../lib/officeTools';

const sentKey = (date) => `sms_absent_sent_${date}`;
const readSent = (date) => { try { return new Set(JSON.parse(localStorage.getItem(sentKey(date)) || '[]')); } catch { return new Set(); } };

export default function AbsenteeModal({ date, onClose }) {
  const [rows, setRows] = useState(null);
  const [classes, setClasses] = useState([]);
  const [sent, setSent] = useState(() => readSent(date));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('batches').select('id, name'),
      supabase.from('students').select('id, full_name, status, batch_id, parent_students ( relationship, parents:parent_id ( phone, telegram_chat_id, is_verified ) )').order('full_name'),
      supabase.from('attendance').select('*').eq('date', date),
    ]).then(([b, s, a]) => {
      const bad = b.error || s.error || a.error;
      if (bad) setError(bad.message);
      setClasses(b.data || []);
      setRows(absentees(s.data || [], a.data || [], date));
    });
  }, [date]);

  const name = String(getAcademySettings().academy_name || '');
  const text = (row) => absentText({
    name: row.student.full_name,
    className: classes.find((c) => c.id === row.student.batch_id)?.name,
    date,
    school: /^SMS\s*[—-]/i.test(name) ? '' : name,
  });
  const markSent = (id) => setSent((old) => {
    const next = new Set(old).add(id);
    localStorage.setItem(sentKey(date), JSON.stringify([...next]));
    return next;
  });
  const waiting = (rows || []).filter((r) => r.chats.length && !sent.has(r.student.id));

  const send = async () => {
    const token = getSchoolTelegramSettings().botToken;
    if (!token) { setError('First connect your Telegram bot in Settings → Parent messages.'); return; }
    setBusy(true);
    setError('');
    let failed = 0;
    for (const row of waiting) {
      let ok = false;
      for (const chat of row.chats) ok = (await sendDirectTelegramMessage(token, chat, text(row), '')).ok || ok;
      if (ok) markSent(row.student.id); else failed++;
    }
    if (failed) setError(`Not sent: ${failed}. Check the internet and press Send again.`);
    setBusy(false);
  };

  const whatsapp = (row) => {
    const digits = row.phone.replace(/\D/g, '');
    openExternalLink(`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text(row))}`);
    markSent(row.student.id);
  };

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={`Absent on ${indianDate(date)}`}>
      {rows === null ? <p>Loading…</p> : rows.length === 0 ? <p>No student is marked absent on this day.</p> : (
        <div style={{ maxHeight: 320, overflowY: 'auto' }}>
          <table className="simple-table">
            <tbody>
              {rows.map((row) => (
                <tr key={row.student.id}>
                  <td data-no-i18n><strong>{row.student.full_name}</strong><div>{classes.find((c) => c.id === row.student.batch_id)?.name}</div></td>
                  <td>
                    {sent.has(row.student.id) ? 'Sent ✓' : row.chats.length ? 'Telegram' : row.phone
                      ? <Button size="sm" variant="outline" icon={MessageCircle} onClick={() => whatsapp(row)}>WhatsApp</Button>
                      : 'No mobile number'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p style={{ color: 'var(--status-absent)', fontSize: 13 }}>{error}</p>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
        <Button variant="outline" onClick={onClose} disabled={busy}>Close</Button>
        <Button icon={Send} onClick={send} disabled={busy || !waiting.length}>{busy ? 'Sending…' : `Send on Telegram (${waiting.length})`}</Button>
      </div>
    </Modal>
  );
}
