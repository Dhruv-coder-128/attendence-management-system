import React, { useRef, useState } from 'react';
import { Send, MessageCircle } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { sendVerifiedFeeReminder } from '../../lib/telegramClient';
import { openExternalLink } from '../../lib/externalOpener';
import { parentOf } from '../../lib/officeTools';

/** Reminds every family with a pending fee: Telegram first, WhatsApp by hand for the rest. */
export default function BulkReminderModal({ rows, onClose }) {
  const [sent, setSent] = useState(0);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState([]);
  const [state, setState] = useState('ready'); // ready | sending | finished
  const stop = useRef(false);
  const total = rows.reduce((n, r) => n + r.pending, 0);

  const start = async () => {
    setState('sending');
    stop.current = false;
    for (const row of rows) {
      if (stop.current) break;
      const res = await sendVerifiedFeeReminder(row.student.id, {
        total_amount: row.total,
        paid_amount: row.paid,
        pending_amount: row.pending,
        next_due_date: row.student.fee_due_date,
      });
      if (res.ok) setSent((n) => n + 1);
      else setFailed((list) => [...list, { ...row, error: res.error }]);
      setDone((n) => n + 1);
    }
    setState('finished');
  };

  const whatsapp = (row) => {
    const digits = parentOf(row.student).phone.replace(/\D/g, '');
    const text = `Dear parent, fee of Rs ${row.pending.toLocaleString('en-IN')} for ${row.student.full_name} is pending. Please pay soon.`;
    openExternalLink(`https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${encodeURIComponent(text)}`);
  };

  return (
    <Modal isOpen onClose={() => { stop.current = true; onClose(); }} title="Fee reminder to all">
      <p style={{ fontSize: '14px', marginTop: 0 }}>
        <strong>{rows.length}</strong> student{rows.length === 1 ? '' : 's'} with pending fee, total <strong>₹{total.toLocaleString('en-IN')}</strong>.
        Parents connected on Telegram get the message automatically.
      </p>
      {state !== 'ready' && (
        <p style={{ fontSize: '14px' }} aria-live="polite">
          {state === 'sending' ? `Sending… ${done} of ${rows.length}` : `Finished. ${sent} sent on Telegram, ${failed.length} not sent.`}
        </p>
      )}
      {state === 'finished' && failed.length > 0 && (
        <div style={{ maxHeight: '240px', overflowY: 'auto', borderTop: '1px solid var(--border-subtle)' }}>
          {failed.map((row) => (
            <div key={row.student.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '8px 0', borderBottom: '1px solid var(--border-subtle)', alignItems: 'center' }}>
              <div style={{ fontSize: '13px' }}>
                <strong>{row.student.full_name}</strong> · ₹{row.pending.toLocaleString('en-IN')}
                <div style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{row.error}</div>
              </div>
              {parentOf(row.student).phone && (
                <Button variant="outline" icon={MessageCircle} onClick={() => whatsapp(row)}>WhatsApp</Button>
              )}
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
        {state === 'sending' && <Button variant="outline" onClick={() => { stop.current = true; }}>Stop</Button>}
        {state !== 'sending' && <Button variant="outline" onClick={onClose}>Close</Button>}
        {state === 'ready' && <Button variant="primary" icon={Send} onClick={start}>Send now</Button>}
      </div>
    </Modal>
  );
}
