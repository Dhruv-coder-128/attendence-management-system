import React, { useEffect, useState } from 'react';
import { Send, MessageCircle } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { supabase } from '../../lib/supabase';
import { getSchoolTelegramSettings, sendDirectTelegramMessage } from '../../lib/telegramClient';
import { classRecipients, homeworkText } from '../../lib/classMessage';
import { getAcademySettings } from '../../lib/academySettings';
import { openExternalLink } from '../../lib/externalOpener';
import { indianDate } from '../../lib/officeTools';
import { todayLocal } from '../../lib/dateUtils';

export default function HomeworkModal({ onClose }) {
  const [classes, setClasses] = useState([]);
  const [students, setStudents] = useState([]);
  const [classId, setClassId] = useState('');
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      supabase.from('batches').select('id, name').order('name'),
      supabase.from('students').select('id, full_name, status, batch_id, parent_students ( relationship, parents:parent_id ( phone, telegram_chat_id, is_verified ) )'),
    ]).then(([b, s]) => {
      if (b.error || s.error) setError((b.error || s.error).message);
      setClasses(b.data || []);
      setStudents(s.data || []);
    });
  }, []);

  const { chats, others } = classRecipients(students, classId);
  const name = String(getAcademySettings().academy_name || '');
  const message = homeworkText({
    school: /^SMS\s*[—-]/i.test(name) ? '' : name,
    className: classes.find((c) => c.id === classId)?.name || '',
    subject: subject.trim(),
    date: indianDate(todayLocal()),
    text,
  });
  const ready = classId && text.trim();

  const send = async () => {
    const token = getSchoolTelegramSettings().botToken;
    if (!token) { setError('First connect your Telegram bot in Settings → Parent messages.'); return; }
    setBusy(true);
    setError('');
    let sent = 0;
    for (const chat of chats) {
      // Sent as plain text, so symbols typed in homework (like 2*3) arrive as typed
      const res = await sendDirectTelegramMessage(token, chat, message, '');
      if (res.ok) sent++;
    }
    setBusy(false);
    setResult({ sent, failed: chats.length - sent });
  };

  const whatsapp = (phone) => {
    const digits = phone.replace(/\D/g, '');
    openExternalLink(`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(message)}`);
  };

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title="Send homework">
      <div className="cert-controls" style={{ padding: 0 }}>
        <label>Class
          <select className="form-input" value={classId} disabled={busy} onChange={(e) => { setClassId(e.target.value); setResult(null); }}>
            <option value="">Choose a class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Subject (optional)
          <input className="form-input" value={subject} maxLength={40} disabled={busy} onChange={(e) => { setSubject(e.target.value); setResult(null); }} />
        </label>
      </div>
      <label style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>Homework
        <textarea className="form-input" rows={5} style={{ height: 'auto', marginTop: 4 }} maxLength={3000} value={text} disabled={busy} onChange={(e) => { setText(e.target.value); setResult(null); }} />
      </label>
      {classId && <p style={{ fontSize: 13 }}>Parents on Telegram: <strong>{chats.length}</strong> · Students without Telegram: <strong>{others.length}</strong></p>}
      {error && <p style={{ color: 'var(--status-absent)', fontSize: 13 }}>{error}</p>}
      {result && <p aria-live="polite" style={{ fontSize: 14, fontWeight: 600 }}>Sent on Telegram: {result.sent}{result.failed ? ` · Failed: ${result.failed}` : ''}</p>}
      {ready && others.some((o) => o.phone) && (
        <div style={{ maxHeight: 180, overflowY: 'auto', borderTop: '1px solid var(--border-subtle)' }}>
          {others.filter((o) => o.phone).map((o) => (
            <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', fontSize: 13 }}>
              <span data-no-i18n>{o.name}</span>
              <Button size="sm" variant="outline" icon={MessageCircle} onClick={() => whatsapp(o.phone)}>WhatsApp</Button>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <Button variant="outline" onClick={onClose} disabled={busy}>Close</Button>
        <Button icon={Send} onClick={send} disabled={busy || !ready || !chats.length || Boolean(result?.sent)}>{busy ? 'Sending…' : 'Send on Telegram'}</Button>
      </div>
    </Modal>
  );
}
