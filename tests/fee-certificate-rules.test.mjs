import test from 'node:test';
import assert from 'node:assert/strict';
import { lateFine, upiLink, isUpiId, collectionOn } from '../src/lib/feeRules.js';
import { layoutCertificate, DEFAULT_SETTINGS } from '../src/lib/certificates.js';

test('late fine only when set, past the grace days, and never above the limit', () => {
  const s = { finePerDay: 10, fineGraceDays: 3, fineMax: 50 };
  assert.deepEqual(lateFine(s, 100, '2026-12-01', '2026-12-04'), { days: 0, amount: 0 });
  assert.deepEqual(lateFine(s, 100, '2026-12-01', '2026-12-05'), { days: 4, amount: 40 });
  assert.equal(lateFine(s, 100, '2026-12-01', '2026-12-31').amount, 50);
  assert.equal(lateFine(s, 0, '2026-12-01', '2026-12-31').amount, 0);
  assert.equal(lateFine({}, 100, '2026-12-01', '2026-12-31').amount, 0);
});

test('UPI link needs a real UPI id and a positive amount', () => {
  assert.equal(isUpiId('school@okaxis'), true);
  assert.equal(isUpiId('9876500000'), false);
  assert.equal(upiLink({ upiId: 'school@okaxis', upiName: 'Sun School' }, 500, 'Fee A1'), 'upi://pay?pa=school@okaxis&pn=Sun%20School&am=500.00&cu=INR&tn=Fee%20A1');
  assert.equal(upiLink({ upiId: 'school@okaxis' }, 0), '');
  assert.equal(upiLink({ upiId: '' }, 5), '');
});

test('day collection adds fees and fines by payment mode', () => {
  const records = [
    { student_id: 's1', payments: [{ date: '2026-12-21', at: '2', amount: 100, fine: 10, method: 'Cash' }, { date: '2026-12-20', amount: 999, method: 'Cash' }] },
    { student_id: 's2', payments: [{ date: '2026-12-21', at: '1', amount: 50, method: 'UPI' }] },
    { student_id: 's3' },
  ];
  const c = collectionOn(records, [{ id: 's1', full_name: 'A' }], '2026-12-21');
  assert.deepEqual([c.total, c.fees, c.fines, c.rows.length], [160, 150, 10, 2]);
  assert.deepEqual(c.byMethod, { UPI: 50, Cash: 110 });
});

test("certificate wording: school's text, table rows, missing values", () => {
  const blocks = layoutCertificate('Hello {name}, {dob} {unknown}\n\nA | {name}\nB | {conduct}', { name: 'Asha', dob: '', conduct: 'Good' });
  assert.deepEqual(blocks[0].pieces, [{ text: 'Hello ' }, { value: 'Asha' }, { text: ', ' }, { value: '-' }, { text: ' ' }, { text: '{unknown}' }]);
  assert.equal(blocks[1].rows.length, 2);
  assert.equal(DEFAULT_SETTINGS.types.length, 3);
});
