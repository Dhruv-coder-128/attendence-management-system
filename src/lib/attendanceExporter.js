/**
 * SMS — Student Management System — Attendance Export Engine
 * Generates formatted Excel (.xlsx) and CSV reports for Daily & Monthly Registers
 */

/**
 * Formats a date into a clean Indian standard date string
 */
function formatDateIndian(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

import { saveFileWithPicker } from './fileSaveHelper.js';

/** The app's own name is never written as if it were the school's name. */
const schoolTitle = (name) => (/^SMS\s*[—-]\s*Student Management System/i.test(String(name || '').trim()) ? '' : String(name || '').toUpperCase());

/**
 * Triggers native or browser download of a CSV file using a Blob
 */
async function downloadCSV(csvContent, filename) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  return await saveFileWithPicker(blob, filename);
}

async function saveWorkbook(workbook, filename, xlsxModule) {
  const XLSX = xlsxModule || (await import('xlsx'));
  const wbout = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  return await saveFileWithPicker(blob, filename);
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT = { Present: 'P', Absent: 'A', Late: 'L', Excused: 'E' };

/**
 * One month of one class, worked out once and used by the screen, the PDF, Excel and CSV,
 * so all four always show the same numbers.
 * Days held = days with any attendance saved for this class, except school holidays.
 */
export function buildMonthlyRegister({ year, monthIndex, students = [], monthlyAttendanceMap = {}, sessionDates = [], holidays = [], threshold = 75 }) {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const holidayByDate = Object.fromEntries(holidays.map((h) => [h.date, h.name]));
  const days = Array.from({ length: daysInMonth }, (_, i) => {
    const dateKey = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
    const weekday = new Date(year, monthIndex, i + 1).getDay();
    return { day: i + 1, dateKey, weekday: WEEKDAYS[weekday], isSunday: weekday === 0, holiday: holidayByDate[dateKey] || null, held: false };
  });
  const heldSet = new Set(sessionDates.filter((d) => !holidayByDate[d]));
  days.forEach((d) => { d.held = heldSet.has(d.dateKey); });
  const held = heldSet.size;

  const rows = students.map((student) => {
    const marks = monthlyAttendanceMap[student.id] || {};
    const count = { Present: 0, Late: 0, Absent: 0, Excused: 0 };
    const cells = days.map((d) => {
      if (d.holiday) return 'H';
      const status = d.held ? marks[d.dateKey] : null;
      if (status && count[status] !== undefined) count[status]++;
      return status ? SHORT[status] || '' : d.held ? '-' : '';
    });
    const attended = count.Present + count.Late;
    const pct = held > 0 ? Math.round((attended / held) * 100) : null;
    return { student, cells, present: count.Present, late: count.Late, absent: count.Absent, excused: count.Excused, attended, pct, low: pct !== null && pct < threshold };
  });

  const presentPerDay = days.map((d, i) => (d.held ? rows.filter((r) => r.cells[i] === 'P' || r.cells[i] === 'L').length : ''));
  return { days, held, rows, presentPerDay, holidaysInMonth: days.filter((d) => d.holiday) };
}

const registerFileName = (batch, monthName, year, ext) =>
  `Attendance_${(batch?.name || batch?.code || 'Class').replace(/[^a-zA-Z0-9-_]+/g, '_')}_${monthName}_${year}.${ext}`;

const resultText = (r, threshold) => (r.pct === null ? '' : r.low ? `Below ${threshold}%` : 'OK');

/**
 * Monthly register as an Excel file: real dates as column headings (1 to 31 with the weekday under it),
 * H on holidays, one row per student and the totals at the end.
 */
export async function exportMonthlyRegisterToExcel({ batch, year, monthIndex, monthName, students, monthlyAttendanceMap, sessionDates, holidays = [], threshold = 75, academyName = '' }) {
  const XLSX = await import('xlsx');
  const reg = buildMonthlyRegister({ year, monthIndex, students, monthlyAttendanceMap, sessionDates, holidays, threshold });
  const lead = ['Sr.', 'Roll No', 'Admission No', 'Student Name'];
  const tail = ['Days Held', 'Present', 'Late', 'Absent', 'Attendance %', 'Result'];
  const width = lead.length + reg.days.length + tail.length;
  const pad = (row) => [...row, ...Array(Math.max(0, width - row.length)).fill('')];
  const details = [batch?.timing && `Timing: ${batch.timing}`, batch?.classroom && `Room: ${batch.classroom}`, `Students: ${students.length}`, `Days held: ${reg.held}`, `Minimum attendance: ${threshold}%`];

  const aoa = [
    pad([schoolTitle(academyName)]),
    pad([`Monthly Attendance Register: ${batch?.name || ''}${batch?.code ? ` (${batch.code})` : ''}, ${monthName} ${year}`]),
    pad([details.filter(Boolean).join('    ')]),
    pad([]),
    pad([...lead, ...reg.days.map((d) => d.day), ...tail]),
    pad(['', '', '', '', ...reg.days.map((d) => d.weekday.slice(0, 2))]),
    ...reg.rows.map((r, i) =>
      pad([i + 1, r.student.roll_no ?? '', r.student.admission_no || '', r.student.full_name || '', ...r.cells, reg.held, r.present, r.late, r.absent, r.pct === null ? '' : `${r.pct}%`, resultText(r, threshold)])
    ),
    pad([]),
    pad(['', '', '', 'Present that day', ...reg.presentPerDay]),
    pad([]),
    pad(['P = Present    L = Late    A = Absent    E = Excused    H = Holiday    - = not marked    empty = no class that day']),
    ...reg.holidaysInMonth.map((d) => pad([`Holiday: ${d.day} ${monthName} (${d.weekday}): ${d.holiday}`])),
  ];

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  const lastCol = width - 1;
  const full = (r) => ({ s: { r, c: 0 }, e: { r, c: lastCol } });
  const notesFrom = 6 + reg.rows.length + 3;
  const tailStart = lead.length + reg.days.length;
  sheet['!merges'] = [
    full(0), full(1), full(2),
    // titles left and right of the dates span both heading rows
    ...[0, 1, 2, 3].map((c) => ({ s: { r: 4, c }, e: { r: 5, c } })),
    ...tail.map((_, k) => ({ s: { r: 4, c: tailStart + k }, e: { r: 5, c: tailStart + k } })),
    ...Array.from({ length: 1 + reg.holidaysInMonth.length }, (_, k) => full(notesFrom + k)),
  ];
  sheet['!cols'] = [
    { wch: 5 }, { wch: 8 }, { wch: 14 },
    { wch: Math.min(32, Math.max(16, ...students.map((s) => String(s.full_name || '').length + 2))) },
    ...reg.days.map(() => ({ wch: 4 })),
    { wch: 10 }, { wch: 8 }, { wch: 6 }, { wch: 8 }, { wch: 12 }, { wch: 12 },
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, `${monthName} ${year}`.slice(0, 31));
  await saveWorkbook(workbook, registerFileName(batch, monthName, year, 'xlsx'), XLSX);
}

/** Same register as CSV (opens in Excel; Gujarati names stay readable). */
export function exportMonthlyRegisterToCSV({ batch, year, monthIndex, monthName, students, monthlyAttendanceMap, sessionDates, holidays = [], threshold = 75 }) {
  const reg = buildMonthlyRegister({ year, monthIndex, students, monthlyAttendanceMap, sessionDates, holidays, threshold });
  const cell = (v) => {
    const t = String(v ?? '');
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const lines = [
    ['Sr.', 'Roll No', 'Admission No', 'Student Name', ...reg.days.map((d) => `${d.day} ${d.weekday}`), 'Days Held', 'Present', 'Late', 'Absent', 'Attendance %', 'Result'],
    ...reg.rows.map((r, i) => [i + 1, r.student.roll_no ?? '', r.student.admission_no || '', r.student.full_name || '', ...r.cells, reg.held, r.present, r.late, r.absent, r.pct === null ? '' : `${r.pct}%`, resultText(r, threshold)]),
  ];
  return downloadCSV('﻿' + lines.map((l) => l.map(cell).join(',')).join('\n'), registerFileName(batch, monthName, year, 'csv'));
}

/**
 * Exports Daily Roll Call Register to Excel (.xlsx)
 */
export async function exportDailyRegisterToExcel({
  batch,
  date,
  students = [],
  attendanceMap = {},
  academyName = 'SMS — Student Management System',
}) {
  const XLSX = await import('xlsx');

  const rows = [];
  rows.push([schoolTitle(academyName)]);
  rows.push([`DAILY ATTENDANCE — ${batch?.name || 'Class'} (${batch?.code || 'N/A'})`]);
  rows.push([
    `Roll Call Date: ${formatDateIndian(date)}`,
    `Shift: ${batch?.shift || 'Morning'}`,
    `Timing: ${batch?.timing || 'Regular Schedule'}`,
    `Classroom: ${batch?.classroom || 'Main Study Wing'}`,
  ]);
  rows.push([
    `Generated On: ${new Date().toLocaleString('en-IN')}`,
    `Total Enrolled: ${students.length} Students`,
  ]);
  rows.push([]);

  // Column Headers
  rows.push([
    'Sr.',
    'Admission No',
    'Student Name',
    'Roll No',
    'Attendance Status',
    'Time In',
    'Remarks',
    'Guardian Contact',
    'Telegram Linked',
    'Telegram Alert Dispatched',
  ]);

  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let excusedCount = 0;

  students.forEach((student, index) => {
    const record = attendanceMap[student.id];
    const status = record?.status || 'Unmarked';
    const parent = student.parent_students?.[0]?.parents;

    if (status === 'Present') presentCount++;
    else if (status === 'Absent') absentCount++;
    else if (status === 'Late') lateCount++;
    else if (status === 'Excused') excusedCount++;

    rows.push([
      index + 1,
      student.admission_no,
      student.full_name,
      student.roll_no || '—',
      status,
      record?.time_in || '—',
      record?.remarks || '—',
      parent?.phone || '—',
      parent?.is_verified && parent?.telegram_chat_id ? 'Linked' : 'Not Linked',
      record?.telegram_notified ? `Sent at ${record.telegram_notified_at || 'Today'}` : 'Not Dispatched',
    ]);
  });

  // Summary at bottom
  rows.push([]);
  rows.push(['METRICS SUMMARY']);
  rows.push(['Total Enrolled', students.length]);
  rows.push(['Present', presentCount]);
  rows.push(['Absent', absentCount]);
  rows.push(['Late', lateCount]);
  rows.push(['Excused', excusedCount]);
  const rate = students.length > 0 ? Math.round(((presentCount + lateCount) / students.length) * 100) : 0;
  rows.push(['Attendance Rate', `${rate}%`]);

  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 6 },  // Sr
    { wch: 16 }, // Admission No
    { wch: 28 }, // Student Name
    { wch: 10 }, // Roll No
    { wch: 16 }, // Status
    { wch: 12 }, // Time In
    { wch: 24 }, // Remarks
    { wch: 16 }, // Guardian Contact
    { wch: 16 }, // Telegram Linked
    { wch: 24 }, // Alert Dispatched
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Daily Roll Call');

  const cleanBatch = (batch?.code || 'Batch').replace(/[^a-zA-Z0-9-_]/g, '_');
  const filename = `Attendance_Daily_${cleanBatch}_${date}.xlsx`;
  await saveWorkbook(workbook, filename, XLSX);
}

/**
 * One layout for every table export: school name, report title, details line, a blank row, then the table.
 * Used by Reports and the student list so all Excel files look the same.
 */
export async function exportTableToExcel({ schoolName, title, meta = '', columns, rows, filename, sheetName = 'Report' }) {
  const XLSX = await import('xlsx');
  const sheet = XLSX.utils.aoa_to_sheet([[schoolTitle(schoolName)], [title], [meta], [], columns, ...rows]);
  sheet['!cols'] = columns.map((c, i) => ({
    wch: Math.min(40, Math.max(String(c).length, ...rows.map((r) => String(r[i] ?? '').length)) + 2),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  return saveWorkbook(workbook, filename, XLSX);
}

/** CSV with proper quoting (names with commas) and a BOM so Excel shows Gujarati/Hindi correctly. */
export async function exportTableToCSV({ columns, rows, filename }) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return downloadCSV('\uFEFF' + [columns, ...rows].map((r) => r.map(cell).join(',')).join('\n'), filename);
}
