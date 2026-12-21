import React, { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import Button from '../components/common/Button';
import { DocumentHeader, DocumentFooter } from '../components/print/DocumentHeader';
import { supabase } from '../lib/supabase';
import { useAcademySettings } from '../lib/academySettings';
import { printDocument } from '../lib/printDocument';
import { indianDate, parentOf } from '../lib/officeTools';
import { todayLocal } from '../lib/dateUtils';

const TABS = [
  ['id', 'ID cards'],
  ['bonafide', 'Bonafide certificate'],
  ['leaving', 'Leaving certificate'],
];
const CARDS_PER_PAGE = 8;

export default function CertificatesPage() {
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

  const ready = school && (tab === 'id' ? cards.length > 0 : Boolean(student));
  const fileName = tab === 'id'
    ? `ID cards ${student ? student.full_name : className(batchId)}`
    : `${tab === 'bonafide' ? 'Bonafide' : 'Leaving certificate'} ${student?.full_name || ''}`;

  const child = student?.gender?.toLowerCase() === 'female' ? 'daughter' : student?.gender?.toLowerCase() === 'male' ? 'son' : 'ward';
  const parent = student ? parentOf(student).name : '';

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
        {TABS.map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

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
        {tab === 'leaving' && (
          <>
            <label>Date of leaving
              <input type="date" className="form-input" value={leaving.date} onChange={(e) => setLeaving({ ...leaving, date: e.target.value })} />
            </label>
            <label>Reason
              <input className="form-input" value={leaving.reason} maxLength={80} onChange={(e) => setLeaving({ ...leaving, reason: e.target.value })} />
            </label>
            <label>Conduct
              <input className="form-input" value={leaving.conduct} maxLength={40} onChange={(e) => setLeaving({ ...leaving, conduct: e.target.value })} />
            </label>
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
                    <div className="id-card-school">{school}</div>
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

            {tab !== 'id' && student && (
              <div className="certificate">
                <DocumentHeader
                  branding={branding}
                  title={tab === 'bonafide' ? 'Bonafide Certificate' : 'Leaving Certificate'}
                  meta={[['Certificate no', serial], ['Date', indianDate(todayLocal())]]}
                />
                {tab === 'bonafide' ? (
                  <p>
                    This is to certify that <strong>{student.full_name}</strong>
                    {parent && <>, {child} of <strong>{parent}</strong>,</>} is a bona fide student of <strong>{school}</strong>
                    {className(student.batch_id) && <>, studying in <strong>{className(student.batch_id)}</strong></>}
                    {branding.academic_year && <> in the academic year <strong>{branding.academic_year}</strong></>}.
                    {student.admission_no && <> Admission number: <strong>{student.admission_no}</strong>.</>}
                    {student.dob && <> Date of birth as per our records: <strong>{indianDate(student.dob)}</strong>.</>}
                  </p>
                ) : (
                  <table className="doc-table cert-table">
                    <tbody>
                      {[
                        ['Name of student', student.full_name],
                        ['Father / parent name', parent],
                        ['Admission number', student.admission_no],
                        ['Date of birth', indianDate(student.dob)],
                        ['Date of admission', indianDate(student.enrollment_date)],
                        ['Class at leaving', className(student.batch_id)],
                        ['Date of leaving', indianDate(leaving.date)],
                        ['Reason for leaving', leaving.reason],
                        ['Conduct', leaving.conduct],
                      ].map(([k, v]) => (
                        <tr key={k}><th>{k}</th><td>{v || '-'}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <DocumentFooter signatures={['Class Teacher', 'Principal / Owner']} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
