import test from 'node:test';
import assert from 'node:assert/strict';
import { savedMarks } from '../src/lib/savedMarks.js';

test('a class opened away from school shows the marks already taken', () => {
  const students = [{ id: 's1', admission_no: 'A1' }, { id: 's2', admission_no: 'A2' }, { id: 's3' }];
  const day = [{ student_id: 's1', status: 'Present', date: '2026-12-21' }, { admission_no: 'a2', status: 'Late' }, { student_id: 's3', status: 'Absent', date: '2026-12-20' }, { student_id: 'other', status: 'Present' }];
  const queue = [
    { batch_id: 'b', date: '2026-12-21', records: [{ student_id: 's1', status: 'Absent' }] },
    { batch_id: 'x', date: '2026-12-21', records: [{ student_id: 's2', status: 'Absent' }] },
  ];
  assert.deepEqual(savedMarks(students, 'b', '2026-12-21', day, queue), { s1: 'Absent', s2: 'Late' });
});
