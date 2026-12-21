// Small rules for office work: who still owes fees, who moves to the next class, what a certificate says.

/** Students who have a fee set and have not paid all of it. A fee of 0 means "not set", never "owes". */
export function feeDueList(students) {
  return students
    .map((student) => {
      const total = Number(student.tuition_fee) || 0;
      const paid = Number(student.fee_paid) || 0;
      return { student, total, paid, pending: total - paid };
    })
    .filter((row) => row.total > 0 && row.pending > 0 && String(row.student.status || '').toLowerCase() !== 'inactive');
}

/** Ids that move to the new class: everyone in the old class except those staying back. */
export function promotionIds(students, fromBatchId, stayingIds) {
  if (!fromBatchId) return [];
  return students.filter((s) => s.batch_id === fromBatchId && !stayingIds.has(s.id)).map((s) => s.id);
}

/** 2026-04-05 -> 05-04-2026 (the way Indian schools write it). */
export function indianDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

/** Father first, otherwise the first parent on record. */
export function parentOf(student) {
  const links = (student.parent_students || []).filter((l) => l.parents);
  const best = links.find((l) => /father/i.test(l.relationship || '')) || links[0];
  return { name: best?.parents?.full_name || '', phone: best?.parents?.phone || '' };
}
