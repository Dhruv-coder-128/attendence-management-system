import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { FileSpreadsheet, Download, Search, RefreshCw, AlertTriangle, Users, Printer, CalendarOff } from 'lucide-react';
import Button from '../common/Button';
import Badge from '../common/Badge';
import Modal from '../common/Modal';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { buildMonthlyRegister, exportMonthlyRegisterToExcel, exportMonthlyRegisterToCSV } from '../../lib/attendanceExporter';
import { getHolidays, setHoliday, formatDay, HOLIDAYS_EVENT } from '../../lib/holidays';
import { printDocument } from '../../lib/printDocument';
import { useAcademySettings } from '../../lib/academySettings';
import { DocumentHeader, DocumentFooter } from '../print/DocumentHeader';
import { useCan } from '../../lib/permissions';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CELL_STYLE = {
  P: { background: 'var(--status-present-bg)', color: 'var(--status-present)' },
  A: { background: 'var(--status-absent-bg)', color: 'var(--status-absent)' },
  L: { background: 'var(--status-late-bg)', color: 'var(--status-late)' },
  E: { background: 'var(--status-excused-bg)', color: 'var(--status-excused)' },
  H: { background: '#fef3c7', color: '#92400e' },
};
const CELL_WORD = { P: 'Present', A: 'Absent', L: 'Late', E: 'Excused', '-': 'Not marked' };

export default function MonthlyAttendanceRegister({ batches = [], selectedBatchId, onSelectBatch }) {
  const can = useCan();
  const branding = useAcademySettings();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());

  const [students, setStudents] = useState([]);
  const [marksMap, setMarksMap] = useState({}); // { studentId: { 'YYYY-MM-DD': status } }
  const [sessionDates, setSessionDates] = useState([]);
  const [holidays, setHolidays] = useState(getHolidays);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | low | high
  const [viewing, setViewing] = useState(null);
  const [holidayDay, setHolidayDay] = useState(null); // day object being edited
  const [holidayName, setHolidayName] = useState('');
  const [pdfOpen, setPdfOpen] = useState(false);
  const [notice, setNotice] = useState('');

  const threshold = Number(branding.min_attendance_threshold) || 75;
  const monthName = MONTH_NAMES[monthIndex];
  const activeBatch = useMemo(() => batches.find((b) => b.id === selectedBatchId) || batches[0], [batches, selectedBatchId]);

  useEffect(() => {
    const reload = () => setHolidays(getHolidays());
    window.addEventListener(HOLIDAYS_EVENT, reload);
    window.addEventListener('storage', reload);
    return () => {
      window.removeEventListener(HOLIDAYS_EVENT, reload);
      window.removeEventListener('storage', reload);
    };
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const fetchMonth = useCallback(async () => {
    if (!selectedBatchId || !supabase || !isSupabaseConfigured) return;
    setLoading(true);
    setError(null);
    const m = String(monthIndex + 1).padStart(2, '0');
    const last = String(new Date(year, monthIndex + 1, 0).getDate()).padStart(2, '0');
    try {
      const { data: studentRows, error: sErr } = await supabase
        .from('students')
        .select('id, admission_no, full_name, roll_no, status, parent_students ( relationship, parents:parent_id ( full_name, phone, telegram_chat_id, is_verified ) )')
        .eq('batch_id', selectedBatchId)
        .order('roll_no', { ascending: true });
      if (sErr) throw sErr;
      const { data: att, error: aErr } = await supabase
        .from('attendance')
        .select('student_id, date, status, created_at, updated_at')
        .eq('batch_id', selectedBatchId)
        .gte('date', `${year}-${m}-01`)
        .lte('date', `${year}-${m}-${last}`);
      if (aErr) throw aErr;

      // Newest record wins when the same student was marked twice on one day
      const map = {};
      const newest = {};
      const dates = new Set();
      (att || []).forEach((r) => {
        const key = `${r.student_id}_${r.date}`;
        const t = new Date(r.updated_at || r.created_at || 0).getTime();
        if (t >= (newest[key] ?? -1)) {
          newest[key] = t;
          (map[r.student_id] ||= {})[r.date] = r.status;
        }
        dates.add(r.date);
      });
      setStudents((studentRows || []).slice().sort((a, b) => Number(a.roll_no || 0) - Number(b.roll_no || 0)));
      setMarksMap(map);
      setSessionDates([...dates].sort());
    } catch (err) {
      setError(err.message || 'Could not load this month.');
    } finally {
      setLoading(false);
    }
  }, [selectedBatchId, year, monthIndex]);

  useEffect(() => {
    fetchMonth();
  }, [fetchMonth]);

  const reg = useMemo(
    () => buildMonthlyRegister({ year, monthIndex, students, monthlyAttendanceMap: marksMap, sessionDates, holidays, threshold }),
    [year, monthIndex, students, marksMap, sessionDates, holidays, threshold]
  );

  const shownRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reg.rows.filter((r) => {
      if (q && ![r.student.full_name, r.student.admission_no, r.student.roll_no].some((v) => v != null && String(v).toLowerCase().includes(q))) return false;
      if (filter === 'low') return r.low;
      if (filter === 'high') return r.pct !== null && r.pct >= 90;
      return true;
    });
  }, [reg.rows, search, filter]);

  const withPct = reg.rows.filter((r) => r.pct !== null);
  const average = withPct.length ? Math.round(withPct.reduce((sum, r) => sum + r.pct, 0) / withPct.length) : null;
  const lowCount = reg.rows.filter((r) => r.low).length;

  const exportArgs = { batch: activeBatch, year, monthIndex, monthName, students, monthlyAttendanceMap: marksMap, sessionDates, holidays, threshold, academyName: branding.academy_name };
  const runExport = async (fn) => {
    setBusy(true);
    try {
      await fn(exportArgs);
    } catch (err) {
      alert('Could not make the file: ' + err.message);
    } finally {
      setBusy(false);
    }
  };

  const openHoliday = (d) => {
    if (!can('mark_attendance')) {
      if (d.holiday) setNotice(`${formatDay(d.dateKey)} is a holiday: ${d.holiday}`);
      return;
    }
    setHolidayDay(d);
    setHolidayName(d.holiday || '');
  };

  const saveHoliday = (remove) => {
    setHoliday(holidayDay.dateKey, remove ? null : holidayName);
    setNotice(remove ? `${formatDay(holidayDay.dateKey)} is a normal day again.` : `${formatDay(holidayDay.dateKey)} is now a holiday. Attendance cannot be taken on this day.`);
    setHolidayDay(null);
  };

  const printPdf = (orientation) => {
    setPdfOpen(false);
    // let the dialog close first so it never appears on the paper
    setTimeout(() => printDocument('printable-monthly-register', { orientation, fileName: `Attendance ${activeBatch?.name || ''} ${monthName} ${year}` }), 50);
  };

  const yearOptions = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const markedOnHoliday = holidayDay && !holidayDay.holiday && sessionDates.includes(holidayDay.dateKey);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Choose class and month, and download */}
      <div className="erp-card" style={{ padding: '16px 20px', display: 'flex', gap: '16px', alignItems: 'flex-end', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', flex: '1 1 420px' }}>
          <div style={{ minWidth: '220px' }}>
            <label className="form-label">Class</label>
            <select value={selectedBatchId} onChange={(e) => onSelectBatch(e.target.value)} className="form-select">
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.code ? ` (${b.code})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div style={{ minWidth: '140px' }}>
            <label className="form-label">Month</label>
            <select value={monthIndex} onChange={(e) => setMonthIndex(Number(e.target.value))} className="form-select">
              {MONTH_NAMES.map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
          </div>
          <div style={{ width: '100px' }}>
            <label className="form-label">Year</label>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="form-select">
              {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <Button variant="outline" size="sm" icon={RefreshCw} onClick={fetchMonth} disabled={loading}>
            {loading ? 'Loading...' : 'Refresh'}
          </Button>
          {can('export_data') && (
            <>
              <Button variant="outline" size="sm" icon={Download} onClick={() => runExport(exportMonthlyRegisterToCSV)} disabled={loading || busy || !students.length}>CSV</Button>
              <Button variant="outline" size="sm" icon={FileSpreadsheet} onClick={() => runExport(exportMonthlyRegisterToExcel)} disabled={loading || busy || !students.length}>Excel</Button>
              <Button variant="primary" size="sm" icon={Printer} onClick={() => setPdfOpen(true)} disabled={loading || !students.length}>PDF / Print</Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="reg-banner reg-banner-error">
          <AlertTriangle size={18} /> <span>Could not load: {error}</span>
        </div>
      )}
      {notice && (
        <div className="reg-banner reg-banner-info">
          <CalendarOff size={18} /> <span>{notice}</span>
        </div>
      )}

      {/* Month summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
        {[
          ['Students', students.length, activeBatch?.timing || ''],
          ['Days held', reg.held, `${monthName} ${year}${reg.holidaysInMonth.length ? `, ${reg.holidaysInMonth.length} holiday${reg.holidaysInMonth.length > 1 ? 's' : ''}` : ''}`],
          ['Average attendance', average === null ? '—' : `${average}%`, 'All students of this class'],
          [`Below ${threshold}%`, lowCount, lowCount ? 'Need attention' : 'Nobody'],
        ].map(([label, value, sub], i) => (
          <div key={label} className="reg-stat" style={i === 3 && lowCount ? { borderTopColor: 'var(--status-absent)', background: 'var(--status-absent-bg)' } : undefined}>
            <div className="reg-stat-label">{label}</div>
            <div className="reg-stat-value">{value}</div>
            <div className="reg-stat-sub">{sub}</div>
          </div>
        ))}
      </div>

      {/* Search and filter */}
      <div className="erp-card" style={{ padding: '12px 18px', display: 'flex', gap: '14px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: '280px', maxWidth: '100%' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input type="text" placeholder="Search name or roll no..." value={search} onChange={(e) => setSearch(e.target.value)} className="form-input" style={{ paddingLeft: '32px', height: '34px', fontSize: '13px' }} />
        </div>
        <div className="reg-filter">
          {[['all', `All (${reg.rows.length})`], ['low', `Below ${threshold}% (${lowCount})`], ['high', '90% and above']].map(([key, label]) => (
            <button key={key} type="button" className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label}</button>
          ))}
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-muted)', width: '100%' }}>
          {can('mark_attendance') ? 'Click a date to make it a holiday (or remove one). ' : ''}
          P = Present, L = Late, A = Absent, E = Excused, H = Holiday, - = not marked. Click a student to see details.
        </div>
      </div>

      {/* The register */}
      <div className="table-container">
        <div className="erp-table-scroll" style={{ maxHeight: '680px' }}>
          <table className="erp-table reg-table">
            <thead>
              <tr>
                <th className="reg-sticky" style={{ left: 0, width: '44px' }}>Roll</th>
                <th className="reg-sticky" style={{ left: '44px', minWidth: '170px' }}>Student</th>
                {reg.days.map((d) => (
                  <th
                    key={d.day}
                    className={`reg-day${d.holiday ? ' is-holiday' : d.isSunday ? ' is-sunday' : d.held ? ' is-held' : ''}`}
                    title={d.holiday ? `Holiday: ${d.holiday}` : `${formatDay(d.dateKey)}${d.held ? ' (attendance taken)' : ''}`}
                    onClick={() => openHoliday(d)}
                  >
                    <div className="reg-day-num">{d.day}</div>
                    <div className="reg-day-week">{d.holiday ? 'Hol' : d.weekday.slice(0, 2)}</div>
                  </th>
                ))}
                <th style={{ textAlign: 'center' }}>Held</th>
                <th style={{ textAlign: 'center', color: 'var(--status-present)' }}>P</th>
                <th style={{ textAlign: 'center', color: 'var(--status-late)' }}>L</th>
                <th style={{ textAlign: 'center', color: 'var(--status-absent)' }}>A</th>
                <th style={{ textAlign: 'center' }}>%</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={reg.days.length + 7} style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>Loading {monthName} {year}...</td></tr>
              ) : shownRows.length === 0 ? (
                <tr>
                  <td colSpan={reg.days.length + 7} style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--text-muted)' }}>
                    <Users size={28} style={{ marginBottom: '8px' }} />
                    <div>{students.length ? 'No student matches this search.' : 'This class has no students yet.'}</div>
                  </td>
                </tr>
              ) : (
                shownRows.map((r) => (
                  <tr key={r.student.id} className={r.low ? 'reg-low' : ''} style={{ cursor: 'pointer' }} onClick={() => setViewing(r)}>
                    <td className="reg-sticky" style={{ left: 0, fontWeight: 600 }}>{r.student.roll_no ?? '—'}</td>
                    <td className="reg-sticky" style={{ left: '44px' }}>
                      <div style={{ fontWeight: 600, color: 'var(--navy-950)' }}>{r.student.full_name}</div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{r.student.admission_no}</div>
                    </td>
                    {r.cells.map((c, i) => {
                      const d = reg.days[i];
                      return (
                        <td
                          key={d.day}
                          className={`reg-cell${d.isSunday && !c ? ' is-sunday' : ''}`}
                          title={c === 'H' ? `Holiday: ${d.holiday}` : c ? `${r.student.full_name}: ${CELL_WORD[c]} on ${formatDay(d.dateKey)}` : undefined}
                          onClick={c === 'H' ? (e) => { e.stopPropagation(); setNotice(`${formatDay(d.dateKey)} was a holiday: ${d.holiday}`); } : undefined}
                        >
                          {c && c !== '-' ? <span className="reg-mark" style={CELL_STYLE[c]}>{c}</span> : <span className="reg-empty">{c}</span>}
                        </td>
                      );
                    })}
                    <td style={{ textAlign: 'center' }}>{reg.held}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700, color: 'var(--status-present)' }}>{r.present}</td>
                    <td style={{ textAlign: 'center', color: 'var(--status-late)' }}>{r.late}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700, color: r.absent ? 'var(--status-absent)' : 'var(--text-muted)' }}>{r.absent}</td>
                    <td style={{ textAlign: 'center', fontWeight: 700, color: r.low ? 'var(--status-absent)' : 'var(--navy-900)' }}>{r.pct === null ? '—' : `${r.pct}%`}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printed / PDF register (hidden on screen) */}
      <div id="printable-monthly-register" className="print-only reg-print">
        <DocumentHeader
          branding={branding}
          title="Monthly Attendance Register"
          meta={[['Class', activeBatch ? `${activeBatch.name}${activeBatch.code ? ` (${activeBatch.code})` : ''}` : ''], ['Month', `${monthName} ${year}`], ['Students', students.length], ['Days held', reg.held], ['Minimum', `${threshold}%`]]}
        />
        <table>
          <thead>
            <tr>
              <th>Roll</th>
              <th className="reg-print-name">Student</th>
              {reg.days.map((d) => (
                <th key={d.day} className={d.holiday ? 'h' : d.isSunday ? 's' : ''}>
                  {d.day}
                  <br />
                  {d.weekday.slice(0, 2)}
                </th>
              ))}
              <th>P</th>
              <th>L</th>
              <th>A</th>
              <th>%</th>
            </tr>
          </thead>
          <tbody>
            {reg.rows.map((r) => (
              <tr key={r.student.id}>
                <td>{r.student.roll_no ?? ''}</td>
                <td className="reg-print-name">{r.student.full_name}</td>
                {r.cells.map((c, i) => <td key={i} className={c === 'H' ? 'h' : c === 'A' ? 'a' : reg.days[i].isSunday ? 's' : ''}>{c}</td>)}
                <td>{r.present}</td>
                <td>{r.late}</td>
                <td>{r.absent}</td>
                <td className={r.low ? 'a' : ''}>{r.pct === null ? '' : `${r.pct}%`}</td>
              </tr>
            ))}
            <tr className="reg-print-total">
              <td />
              <td className="reg-print-name">Present that day</td>
              {reg.presentPerDay.map((n, i) => <td key={i}>{n}</td>)}
              <td colSpan={4} />
            </tr>
          </tbody>
        </table>
        <div className="reg-print-legend">
          P = Present &nbsp; L = Late &nbsp; A = Absent &nbsp; E = Excused &nbsp; H = Holiday &nbsp; - = not marked &nbsp; empty = no class that day
          {reg.holidaysInMonth.length > 0 && (
            <div>Holidays: {reg.holidaysInMonth.map((d) => `${d.day} ${monthName} (${d.holiday})`).join(', ')}</div>
          )}
        </div>
        <DocumentFooter signatures={['Class Teacher', 'Principal']} />
      </div>

      {/* Choose paper direction */}
      <Modal isOpen={pdfOpen} onClose={() => setPdfOpen(false)} title="Print or save as PDF" size="sm">
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '14px' }}>
          The whole month of {activeBatch?.name} on one A4 page. The PDF is saved in your Downloads folder and opens, ready to print or send.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <button type="button" className="reg-paper" onClick={() => printPdf('landscape')}>
            <span className="reg-paper-shape" style={{ width: '64px', height: '46px' }} />
            <strong>Landscape</strong>
            <span>Wide page, easier to read (recommended)</span>
          </button>
          <button type="button" className="reg-paper" onClick={() => printPdf('portrait')}>
            <span className="reg-paper-shape" style={{ width: '46px', height: '64px' }} />
            <strong>Portrait</strong>
            <span>Tall page, smaller letters</span>
          </button>
        </div>
      </Modal>

      {/* Holiday on/off for one date */}
      <Modal isOpen={Boolean(holidayDay)} onClose={() => setHolidayDay(null)} title={holidayDay ? formatDay(holidayDay.dateKey) : ''} size="sm">
        {holidayDay && (holidayDay.holiday ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <p style={{ fontSize: '13px' }}>This day is a holiday: <strong>{holidayDay.holiday}</strong>. No attendance can be taken on it.</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <Button variant="outline" size="sm" onClick={() => setHolidayDay(null)}>Close</Button>
              <Button variant="danger" size="sm" onClick={() => saveHoliday(true)}>Remove holiday</Button>
            </div>
          </div>
        ) : markedOnHoliday ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <p style={{ fontSize: '13px' }}>
              Attendance is already saved for {activeBatch?.name} on this day, so it cannot become a holiday. If the attendance was a mistake, correct it on the Daily Attendance tab first.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="outline" size="sm" onClick={() => setHolidayDay(null)}>OK</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); saveHoliday(false); }} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              Make this day a holiday for the whole school. Teachers will not be able to take attendance on it, on the PC or on their phones.
            </p>
            <div>
              <label className="form-label">Holiday name</label>
              <input className="form-input" value={holidayName} onChange={(e) => setHolidayName(e.target.value)} placeholder="e.g. Diwali" maxLength={60} autoFocus />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <Button variant="outline" size="sm" type="button" onClick={() => setHolidayDay(null)}>Cancel</Button>
              <Button variant="primary" size="sm" type="submit">Make holiday</Button>
            </div>
          </form>
        ))}
      </Modal>

      {/* One student's month */}
      {viewing && (
        <Modal
          isOpen
          onClose={() => setViewing(null)}
          title={viewing.student.full_name}
          subtitle={`Roll ${viewing.student.roll_no ?? '—'} • Admission ${viewing.student.admission_no || '—'} • ${monthName} ${year}`}
          size="md"
          footer={<div style={{ display: 'flex', justifyContent: 'flex-end', width: '100%' }}><Button variant="outline" size="sm" onClick={() => setViewing(null)}>Close</Button></div>}
        >
          {(() => {
            const parent = viewing.student.parent_students?.[0]?.parents;
            const missed = reg.days.map((d, i) => ({ d, c: viewing.cells[i] })).filter(({ c }) => c === 'A' || c === 'L' || c === 'E');
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', textAlign: 'center' }}>
                  {[['Present', viewing.present, 'var(--status-present)'], ['Late', viewing.late, 'var(--status-late)'], ['Absent', viewing.absent, 'var(--status-absent)'], ['Attendance', viewing.pct === null ? '—' : `${viewing.pct}%`, viewing.low ? 'var(--status-absent)' : 'var(--navy-950)']].map(([label, value, color]) => (
                    <div key={label} className="reg-stat" style={{ borderTopColor: color }}>
                      <div className="reg-stat-label">{label}</div>
                      <div className="reg-stat-value" style={{ color }}>{value}</div>
                    </div>
                  ))}
                </div>
                {viewing.low && (
                  <div className="reg-banner reg-banner-error">
                    <AlertTriangle size={16} /> <span>Attendance is {viewing.pct}%, below the minimum of {threshold}%.</span>
                  </div>
                )}
                <div style={{ fontSize: '13px' }}>
                  Parent: <strong>{parent?.full_name || 'Not added'}</strong>
                  {parent?.phone ? ` • ${parent.phone}` : ''}
                  {parent ? (parent.is_verified && parent.telegram_chat_id ? ' • Telegram connected' : ' • Telegram not connected') : ''}
                </div>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>Days absent, late or excused ({missed.length})</div>
                  {missed.length === 0 ? (
                    <div className="reg-banner reg-banner-ok">Came every day this month.</div>
                  ) : (
                    <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '6px' }}>
                      {missed.map(({ d, c }) => (
                        <div key={d.day} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', borderBottom: '1px solid var(--border-subtle)', fontSize: '12px' }}>
                          <span>{formatDay(d.dateKey)}</span>
                          <Badge status={CELL_WORD[c]} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}
