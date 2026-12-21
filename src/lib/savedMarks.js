// What the phone already knows about a class on a date, without asking the School PC.

/**
 * Marks to show when a roll call opens. Order: the last copy seen from the PC, then what is still
 * waiting on this phone (the teacher's own newer taps win).
 */
export function savedMarks(students, batchId, date, dayRecords, queue) {
  const byAdmission = new Map(students.filter((s) => s.admission_no).map((s) => [String(s.admission_no).trim().toUpperCase(), s.id]));
  const ids = new Set(students.map((s) => s.id));
  const idOf = (r) => (ids.has(r.student_id) ? r.student_id : byAdmission.get(String(r.admission_no || r.student_id || '').trim().toUpperCase()));
  const waiting = (queue || []).filter((q) => q.batch_id === batchId && q.date === date).flatMap((q) => q.records || []);
  const marks = {};
  for (const r of [...(dayRecords || []).filter((x) => !x.date || x.date === date), ...waiting]) {
    const id = idOf(r);
    if (id && r.status && r.status !== 'Pending') marks[id] = r.status;
  }
  return marks;
}
