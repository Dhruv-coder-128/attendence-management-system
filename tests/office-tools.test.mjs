import test from 'node:test';
import assert from 'node:assert/strict';
import { feeDueList, promotionIds, indianDate, parentOf } from '../src/lib/officeTools.js';

test('only students who really owe money are reminded', () => {
  const list = feeDueList([
    { id: 1, tuition_fee: 1000, fee_paid: 400 },
    { id: 2, tuition_fee: 1000, fee_paid: 1000 },
    { id: 3, tuition_fee: 0, fee_paid: 0 },
    { id: 4 },
    { id: 5, tuition_fee: 500, fee_paid: 0, status: 'Inactive' },
  ]);
  assert.deepEqual(list.map((r) => [r.student.id, r.pending]), [[1, 600]]);
});

test('promotion moves one class only and leaves repeaters behind', () => {
  const students = [{ id: 'a', batch_id: 'x' }, { id: 'b', batch_id: 'x' }, { id: 'c', batch_id: 'y' }];
  assert.deepEqual(promotionIds(students, 'x', new Set(['b'])), ['a']);
  assert.deepEqual(promotionIds(students, '', new Set()), []);
});

test('dates and parent name on certificates', () => {
  assert.equal(indianDate('2010-04-05'), '05-04-2010');
  assert.equal(indianDate(''), '');
  const s = { parent_students: [{ relationship: 'Mother', parents: { full_name: 'M' } }, { relationship: 'Father', parents: { full_name: 'F', phone: '9' } }] };
  assert.deepEqual(parentOf(s), { name: 'F', phone: '9' });
  assert.deepEqual(parentOf({}), { name: '', phone: '' });
});
