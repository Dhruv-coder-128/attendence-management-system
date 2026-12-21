import test from 'node:test';
import assert from 'node:assert/strict';
import { translate } from '../src/lib/i18n.js';
import { WORDS } from '../src/lib/i18nWords.js';

test('every listed text has both translations and is listed once', () => {
  const lines = WORDS.trim().split('\n').map((l) => l.split('|'));
  for (const l of lines) assert.ok(l.length === 3 && l.every((p) => p.trim()), l.join('|'));
  const english = lines.map((l) => l[0]);
  assert.equal(new Set(english).size, english.length);
});

test('only whole known texts are translated', () => {
  assert.equal(translate('Fees', 'gu'), 'ફી');
  assert.equal(translate(' Fees ', 'hi'), ' फीस ');
  assert.equal(translate('Fees Patel', 'gu'), 'Fees Patel');
  assert.equal(translate('Fees', 'en'), 'Fees');
});
