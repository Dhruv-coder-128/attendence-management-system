import React, { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import Modal from '../common/Modal';
import Button from '../common/Button';
import { DocumentHeader } from '../print/DocumentHeader';
import { supabase } from '../../lib/supabase';
import { useAcademySettings } from '../../lib/academySettings';
import { collectionOn } from '../../lib/feeRules';
import { printDocument } from '../../lib/printDocument';
import { indianDate } from '../../lib/officeTools';
import { todayLocal } from '../../lib/dateUtils';

const rupees = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;

export default function DayCollectionModal({ students, onClose }) {
  const branding = useAcademySettings();
  const [date, setDate] = useState(todayLocal());
  const [records, setRecords] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.from('student_fees').select('*').then(({ data, error: err }) => {
      if (err) setError(err.message);
      setRecords(data || []);
    });
  }, []);

  const day = collectionOn(records, students, date);

  return (
    <Modal isOpen onClose={onClose} title="Daily collection" size="lg">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <input type="date" className="form-input" style={{ width: 'auto' }} value={date} max={todayLocal()} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
        <Button icon={Printer} disabled={!day.rows.length} onClick={() => printDocument('printable-collection', { fileName: `Collection ${date}` })}>Print / PDF</Button>
      </div>
      {error && <p style={{ color: 'var(--status-absent)' }}>{error}</p>}
      <div id="printable-collection" style={{ color: '#0f172a', background: '#fff' }}>
        <DocumentHeader branding={branding} title="Daily Fee Collection" meta={[['Date', indianDate(date)]]} />
        {day.rows.length === 0 ? (
          <p style={{ textAlign: 'center' }}>No payment recorded on this day.</p>
        ) : (
          <>
            <table className="doc-table">
              <thead><tr><th>Student</th><th>Admission no</th><th>Mode</th><th>Reference</th><th>Fee</th><th>Fine</th></tr></thead>
              <tbody>
                {day.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.student?.full_name || 'Removed student'}</td>
                    <td>{r.student?.admission_no || '-'}</td>
                    <td>{r.method}</td>
                    <td>{r.reference || '-'}</td>
                    <td>{rupees(r.amount)}</td>
                    <td>{r.fine ? rupees(r.fine) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ marginTop: 14 }}>
              {Object.entries(day.byMethod).map(([mode, amount]) => <span key={mode} style={{ marginRight: 18 }}>{mode}: <strong>{rupees(amount)}</strong></span>)}
            </p>
            <p style={{ fontSize: 16 }}>Total received: <strong>{rupees(day.total)}</strong>{day.fines > 0 && ` (includes fine ${rupees(day.fines)})`}</p>
          </>
        )}
      </div>
    </Modal>
  );
}
