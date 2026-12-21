import React, { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import Button from '../components/common/Button';
import CertificateSheet from '../components/certificates/CertificateSheet';
import { getCertificateSettings } from '../lib/certificates';
import { supabase } from '../lib/supabase';
import { useAcademySettings } from '../lib/academySettings';
import { printDocument } from '../lib/printDocument';
import { indianDate, parentOf } from '../lib/officeTools';
import { todayLocal } from '../lib/dateUtils';

const CARDS_PER_PAGE = 8;

export default function CertificatesPage({ onNavigate }) {
  const [format] = useState(() => getCertificateSettings());
  const tabs = [['id', 'ID cards'], ...format.types.map((t) => [t.id, t.name])];
  const branding = useAcademySettings();
  const [students, setStudents] = useState([]);
  const [batches, setBatches] = useState([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('id');
  const [batchId, setBatchId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [leaving, setLeaving] = useState({ date: todayLocal(), reason: "Parent's request", conduct: 'Good' });
  const [serial, setSerial] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const [b, s] = await Promise.all([
        supabase.from('batches').select('id, name').order('name'),
        supabase
          .from('students')
          .select('id, admission_no, roll_no, full_name, dob, gender, blood_group, address, enrollment_date, status, batch_id, parent_students ( relationship, parents:parent_id ( full_name, phone ) )')
          .order('full_name'),
      ]);
      if (!alive) return;
      if (b.error || s.error) setError((b.error || s.error).message);
      setBatches(b.data || []);
      setStudents(s.data || []);
    })();
    return () => { alive = false; };
  }, []);

  const inClass = useMemo(
    () => students.filter((s) => !batchId || s.batch_id === batchId),
    [students, batchId]
  );
  const student = inClass.find((s) => s.id === studentId) || null;
  const className = (id) => batches.find((b) => b.id === id)?.name || '';
  // The app's own name must never appear as the school on a certificate
  const school = /^SMS\s*[—-]/i.test(branding.academy_name || '') ? '' : (branding.academy_name || '').trim();

  const cards = tab === 'id' ? (student ? [student] : batchId ? inClass : []) : [];
  const pages = [];
  for (let i = 0; i < cards.length; i += CARDS_PER_PAGE) pages.push(cards.slice(i, i + CARDS_PER_PAGE));

  const type = format.types.find((t) => t.id === tab);
  const uses = (key) => Boolean(type?.body.includes(`{${key}}`));
  const ready = school && (tab === 'id' ? cards.length > 0 : Boolean(student && type));
  const fileName = tab === 'id'
    ? `ID cards ${student ? student.full_name : className(batchId)}`
    : `${type?.name || 'Certificate'} ${student?.full_name || ''}`;

  const gender = student?.gender?.toLowerCase();
  const vars = student ? {
    name: student.full_name,
    parent: parentOf(student).name,
    son_daughter: gender === 'female' ? 'daughter' : gender === 'male' ? 'son' : 'ward',
    class: className(student.batch_id),
    roll_no: student.roll_no,
    admission_no: student.admission_no,
    dob: indianDate(student.dob),
    admission_date: indianDate(student.enrollment_date),
    year: branding.academic_year,
    school,
    date: indianDate(todayLocal()),
    leaving_date: indianDate(leaving.date),
    reason: leaving.reason,
    conduct: leaving.conduct,
  } : {};

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Certificates and ID cards</h1>
          <p className="page-subtitle">Pick the class and student, check the preview, then print.</p>
        </div>
        <Button icon={Printer} disabled={!ready} onClick={() => printDocument('printable-certificate', { fileName })}>
          Print / PDF
        </Button>
      </div>

      <div className="page-tabs">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {onNavigate && (
        <p style={{ margin: '0 0 12px', fontSize: 13 }}>
          To change the wording or design: <button type="button" className="btn btn-outline btn-sm" onClick={() => { sessionStorage.setItem('sms_settings_tab', 'certificates'); onNavigate('settings'); }}>Settings → Certificates</button>
        </p>
      )}

      {error && <div className="erp-card" style={{ padding: 12, color: 'var(--status-absent)' }}>{error}</div>}
      {!school && <div className="erp-card" style={{ padding: 16, marginBottom: 16 }}>First write your school name in <strong>Settings → School details</strong>.</div>}

      <div className="erp-card cert-controls">
        <label>Class
          <select className="form-input" value={batchId} onChange={(e) => { setBatchId(e.target.value); setStudentId(''); }}>
            <option value="">All classes</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label>Student
          <select className="form-input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="">{tab === 'id' ? 'Whole class' : 'Choose a student'}</option>
            {inClass.map((s) => <option key={s.id} value={s.id}>{s.full_name}{s.admission_no ? ` (${s.admission_no})` : ''}</option>)}
          </select>
        </label>
        {tab !== 'id' && (
          <label>Certificate no. (optional)
            <input className="form-input" value={serial} maxLength={20} onChange={(e) => setSerial(e.target.value)} />
          </label>
        )}
        {tab !== 'id' && (
          <>
            {uses('leaving_date') && (
              <label>Date of leaving
                <input type="date" className="form-input" value={leaving.date} onChange={(e) => setLeaving({ ...leaving, date: e.target.value })} />
              </label>
            )}
            {uses('reason') && (
              <label>Reason
                <input className="form-input" value={leaving.reason} maxLength={80} onChange={(e) => setLeaving({ ...leaving, reason: e.target.value })} />
              </label>
            )}
            {uses('conduct') && (
              <label>Conduct
                <input className="form-input" value={leaving.conduct} maxLength={40} onChange={(e) => setLeaving({ ...leaving, conduct: e.target.value })} />
              </label>
            )}
          </>
        )}
      </div>

      {!ready && school && (
        <p style={{ color: 'var(--text-muted)' }}>{tab === 'id' ? 'Choose a class or a student to see the ID cards.' : 'Choose a student to see the certificate.'}</p>
      )}

      {ready && (
        <div className="cert-preview">
          <div id="printable-certificate">
            {tab === 'id' && pages.map((page, i) => (
              <div className="id-page" key={i}>
                {page.map((s) => (
                  <div className="id-card" key={s.id}>
                    <div className="id-card-school" style={{ background: format.cardColor }}>{school}</div>
                    <div className="id-card-body">
                      <div className="id-card-photo">Photo</div>
                      <div className="id-card-info">
                        <strong>{s.full_name}</strong>
                        <span>Class: {className(s.batch_id) || '-'}{s.roll_no ? ` · Roll ${s.roll_no}` : ''}</span>
                        <span>Adm. no: {s.admission_no || '-'}</span>
                        {s.dob && <span>DOB: {indianDate(s.dob)}</span>}
                        {s.blood_group && <span>Blood group: {s.blood_group}</span>}
                        {parentOf(s).phone && <span>Parent: {parentOf(s).phone}</span>}
                      </div>
                    </div>
                    <div className="id-card-foot">{[branding.address, branding.phone].filter(Boolean).join(' · ')}</div>
                  </div>
                ))}
              </div>
            ))}

            {type && student && <CertificateSheet settings={format} type={type} vars={vars} branding={branding} serial={serial} />}
          </div>
        </div>
      )}
    </div>
  );
}
