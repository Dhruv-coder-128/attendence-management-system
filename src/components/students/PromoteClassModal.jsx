import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { supabase } from '../../lib/supabase';
import { promotionIds } from '../../lib/officeTools';

/** New school year: move a whole class up, leaving out anyone who is repeating. */
export default function PromoteClassModal({ batches, onClose, onDone }) {
  const [students, setStudents] = useState([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [staying, setStaying] = useState(new Set());
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('students').select('id, full_name, roll_no, admission_no, batch_id').order('full_name')
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        setStudents(data || []);
      });
  }, []);

  const inClass = students.filter((s) => s.batch_id === from);
  const ids = promotionIds(students, from, staying);
  const target = batches.find((b) => b.id === to);
  const source = batches.find((b) => b.id === from);

  const move = async () => {
    setBusy(true);
    setError('');
    const change = { batch_id: to };
    if (target?.course_id) change.course_id = target.course_id;
    const { error: err } = await supabase.from('students').update(change).in('id', ids);
    setBusy(false);
    if (err) { setError(err.message); setConfirming(false); return; }
    onDone(`${ids.length} student${ids.length === 1 ? '' : 's'} moved from ${source?.name} to ${target?.name}.`);
  };

  return (
    <Modal isOpen onClose={onClose} title="New year: move a class">
      <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: 0 }}>
        Move the highest class first (for example 10th before 9th), so two classes never get mixed.
        Old attendance, marks and fees stay as they are.
      </p>
      <div className="cert-controls" style={{ padding: 0 }}>
        <label>From class
          <select className="form-input" value={from} onChange={(e) => { setFrom(e.target.value); setStaying(new Set()); setConfirming(false); }}>
            <option value="">Choose</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label>To class
          <select className="form-input" value={to} onChange={(e) => { setTo(e.target.value); setConfirming(false); }}>
            <option value="">Choose</option>
            {batches.filter((b) => b.id !== from).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      </div>

      {from && (
        <>
          <p style={{ fontSize: '13px' }}>Remove the tick for anyone who stays in {source?.name}.</p>
          <div style={{ maxHeight: '260px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
            {inClass.length === 0 && <div style={{ padding: 12, fontSize: 13 }}>This class has no students.</div>}
            {inClass.map((s) => (
              <label key={s.id} style={{ display: 'flex', gap: 10, padding: '8px 12px', fontSize: 13, borderBottom: '1px solid var(--border-subtle)' }}>
                <input
                  type="checkbox"
                  checked={!staying.has(s.id)}
                  onChange={() => {
                    const next = new Set(staying);
                    if (next.has(s.id)) next.delete(s.id); else next.add(s.id);
                    setStaying(next);
                    setConfirming(false);
                  }}
                />
                <span><strong>{s.full_name}</strong> {s.roll_no ? `· Roll ${s.roll_no}` : ''}</span>
              </label>
            ))}
          </div>
        </>
      )}

      {error && <p style={{ color: 'var(--status-absent)', fontSize: 13 }}>{error}</p>}
      {confirming && <p style={{ fontSize: 14, fontWeight: 600 }}>Move {ids.length} students from {source?.name} to {target?.name}? Press the button again.</p>}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button icon={ArrowRight} disabled={busy || !to || !ids.length} onClick={() => (confirming ? move() : setConfirming(true))}>
          {confirming ? 'Yes, move them' : `Move ${ids.length || ''} students`}
        </Button>
      </div>
    </Modal>
  );
}
