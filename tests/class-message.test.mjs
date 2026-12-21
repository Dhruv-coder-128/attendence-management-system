import test from 'node:test';
import assert from 'node:assert/strict';
import { classRecipients, homeworkText } from '../src/lib/classMessage.js';

const parent = (chat, verified = true) => ({ parents: { telegram_chat_id: chat, is_verified: verified, phone: '98' } });

test('homework goes only to that class, once per family', () => {
  const r = classRecipients([
    { id: 1, batch_id: 'a', parent_students: [parent('5')] },
    { id: 2, batch_id: 'a', parent_students: [parent('5')] },
    { id: 3, batch_id: 'a', full_name: 'N', parent_students: [parent('7', false)] },
    { id: 4, batch_id: 'b', parent_students: [parent('9')] },
  ], 'a');
  assert.deepEqual(r.chats, ['5']);
  assert.deepEqual(r.others, [{ id: 3, name: 'N', phone: '98' }]);
});

test('homework wording', () => {
  assert.equal(homeworkText({ school: 'S', className: '8 A', subject: 'Maths', date: '01-01-2027', text: ' Page 4 ' }), 'Homework - 8 A\nSubject: Maths | Date: 01-01-2027\n\nPage 4\n\n- S');
});
