import { createContext, useContext } from 'react';
import { hasPermission } from './authService.js';

/** The signed-in person's profile, so any screen can hide what that person may not do. */
export const ProfileContext = createContext(null);

/** const can = useCan(); can('delete_students') */
export function useCan() {
  const profile = useContext(ProfileContext);
  return (key) => hasPermission(profile, key);
}

/** Which permission opens each page. Pages not listed are open to everyone signed in. */
export const PAGE_PERMISSION = {
  students: 'view_students',
  batches: 'manage_batches',
  attendance: 'view_attendance',
  parents: 'manage_parents',
  fees: 'manage_fees',
  exams: 'manage_exams',
  notifications: 'send_notifications',
  reports: 'view_reports',
  certificates: 'view_students',
  import: 'import_data',
  settings: 'manage_settings',
};
