// The register (screen, PDF, Excel, CSV) counts holidays and missing marks correctly.
import test from 'node:test';
import assert from 'node:assert/strict';
const { buildMonthlyRegister } = await import('../src/lib/attendanceExporter.js');

test('holidays are H and never count as days held', () => {
  const reg = buildMonthlyRegister({
    year: 2026, monthIndex: 10, // November: 30 days
    students: [{ id: 's1', full_name: 'A' }, { id: 's2', full_name: 'B' }],
    monthlyAttendanceMap: { s1: { '2026-11-02': 'Present', '2026-11-03': 'Late', '2026-11-14': 'Present' }, s2: { '2026-11-02': 'Absent' } },
    sessionDates: ['2026-11-02', '2026-11-03', '2026-11-14'],
    holidays: [{ date: '2026-11-14', name: 'Diwali' }],
    threshold: 75,
  });
  assert.equal(reg.days.length, 30);
  assert.equal(reg.held, 2); // the 14th was made a holiday
  assert.equal(reg.days[13].holiday, 'Diwali');
  assert.deepEqual(reg.rows[0].cells.slice(0, 4), ['', 'P', 'L', '']);
  assert.equal(reg.rows[0].cells[13], 'H');
  assert.equal(reg.rows[0].pct, 100);
  assert.deepEqual(reg.rows[1].cells.slice(1, 3), ['A', '-']); // not marked on a day the class was held
  assert.equal(reg.rows[1].pct, 0);
  assert.equal(reg.rows[1].low, true);
  assert.equal(reg.presentPerDay[1], 1);
  assert.equal(reg.days[0].weekday, 'Sun');
});
