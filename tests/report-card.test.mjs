import test from 'node:test';
import assert from 'node:assert/strict';
import { parseScale, gradeFor, SCALES } from '../src/lib/reportCard.js';

test('school grade scale', () => {
  assert.equal(gradeFor(91, SCALES.board).grade, 'A1');
  assert.equal(gradeFor(90.5, SCALES.board).grade, 'A2');
  assert.equal(gradeFor(0, SCALES.board).grade, 'E');
  assert.equal(gradeFor(95, SCALES.percent).grade, 'A+');
  assert.equal(parseScale('50 A'), null);
  assert.equal(parseScale('abc\n0 F'), null);
  assert.equal(gradeFor(10, 'broken').grade, 'F');
});
