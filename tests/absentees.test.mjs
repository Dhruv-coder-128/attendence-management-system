import test from 'node:test';
import assert from 'node:assert/strict';
import { absentees, absentText } from '../src/lib/absentees.js';

const link = (chat, ok = true) => ({ parents: { telegram_chat_id: chat, is_verified: ok, phone: '9' } });

test('only students absent on that day, using the newest mark', () => {
  const students = [{ id: 1, parent_students: [link('5'), link('6', false)] }, { id: 2 }, { id: 3 }, { id: 4, status: 'Inactive' }];
  const marks = [
    { student_id: 1, date: 'd', status: 'Present', updated_at: '1' }, { student_id: 1, date: 'd', status: 'Absent', updated_at: '2' },
    { student_id: 2, date: 'd', status: 'Absent', updated_at: '1' }, { student_id: 2, date: 'd', status: 'Present', updated_at: '2' },
    { student_id: 3, date: 'other', status: 'Absent' }, { student_id: 4, date: 'd', status: 'Absent' },
  ];
  const list = absentees(students, marks, 'd');
  assert.deepEqual(list.map((r) => [r.student.id, r.chats]), [[1, ['5']]]);
});

test('absent message', () => {
  assert.equal(absentText({ name: 'Asha', className: '8 A', date: '2026-12-21', school: 'S' }), 'Dear parent, Asha (8 A) was absent on 21-12-2026.\nIf this is not correct, please contact us.\n- S');
});
