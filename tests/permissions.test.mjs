// Roles must really limit people, and extra permissions the owner gives must really work.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
globalThis.window = { localStorage: globalThis.localStorage, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true };
const { hasPermission } = await import('../src/lib/authService.js');

test('moderator: only students, attendance and marks', () => {
  const mod = { role: 'moderator', permissions: { manage_fees: true, manage_settings: true } }; // old saved defaults are ignored
  assert.equal(hasPermission(mod, 'mark_attendance'), true);
  assert.equal(hasPermission(mod, 'manage_exams'), true);
  assert.equal(hasPermission(mod, 'manage_fees'), false);
  assert.equal(hasPermission(mod, 'manage_settings'), false);
  assert.equal(hasPermission(mod, 'delete_students'), false);
  assert.equal(hasPermission(mod, 'export_data'), false);
});

test('extra power given by the owner works, and taking one away works', () => {
  const mod = { role: 'moderator', permissions_custom: true, permissions: { manage_fees: true, mark_attendance: false } };
  assert.equal(hasPermission(mod, 'manage_fees'), true);
  assert.equal(hasPermission(mod, 'mark_attendance'), false);
  const admin = { role: 'admin', permissions_custom: true, permissions: { delete_students: false } };
  assert.equal(hasPermission(admin, 'delete_students'), false);
  assert.equal(hasPermission(admin, 'manage_users'), false);
  assert.equal(hasPermission({ role: 'admin' }, 'manage_fees'), true);
});

test('owner always, nobody when signed out or switched off', () => {
  assert.equal(hasPermission({ role: 'owner', permissions_custom: true, permissions: { manage_users: false } }, 'manage_users'), true);
  assert.equal(hasPermission(null, 'view_students'), false);
  assert.equal(hasPermission({ role: 'admin', is_active: false }, 'view_students'), false);
});

test('the first owner is the main owner', async () => {
  const { findMainOwnerId } = await import('../src/lib/authService.js');
  const users = [
    { id: 'u3', role: 'owner', created_at: '2026-11-20T10:00:00Z' }, // made owner by mistake later
    { id: 'u1', role: 'owner', created_at: '2026-10-01T09:00:00Z' },
    { id: 'u2', role: 'admin', created_at: '2026-09-01T09:00:00Z' },
  ];
  assert.equal(findMainOwnerId(users), 'u1');
  assert.equal(findMainOwnerId([]), null);
});
