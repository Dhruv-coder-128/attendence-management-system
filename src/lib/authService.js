import { supabase, isSupabaseConfigured } from './supabase.js';
import { getStorageMode } from './databaseAdapter.js';
import { getStoredAcademySettings } from './academySettings.js';
import { hashPassword } from './localPassword.js';

/**
 * What each permission allows. The labels are shown to the owner in Settings → Team.
 */
export const MODULE_PERMISSIONS = [
  { key: 'view_students', label: 'See students', module: 'Students', desc: 'Open the student list and student profiles' },
  { key: 'edit_students', label: 'Add and edit students', module: 'Students', desc: 'Add new students and change their details' },
  { key: 'delete_students', label: 'Delete students', module: 'Students', desc: 'Remove students for good' },
  { key: 'manage_parents', label: 'Parents', module: 'Students', desc: 'Add parents, link them to students and send Telegram invites' },
  { key: 'view_attendance', label: 'See attendance', module: 'Attendance', desc: 'Open the daily and monthly attendance' },
  { key: 'mark_attendance', label: 'Take attendance', module: 'Attendance', desc: 'Mark students present, late or absent, and set holidays' },
  { key: 'manage_batches', label: 'Classes', module: 'Classes', desc: 'Create, edit and delete classes' },
  { key: 'manage_fees', label: 'Fees', module: 'Fees', desc: 'Set fees, record payments and print receipts' },
  { key: 'manage_exams', label: 'Exams and marks', module: 'Exams', desc: 'Create exams, enter marks and print report cards' },
  { key: 'send_notifications', label: 'Send messages', module: 'Messages', desc: 'Send notices and results to parents' },
  { key: 'view_reports', label: 'Reports', module: 'Reports', desc: 'Open the reports page' },
  { key: 'import_data', label: 'Import from Excel', module: 'Import', desc: 'Add many students at once from an Excel file' },
  { key: 'export_data', label: 'Download files', module: 'Files', desc: 'Download Excel, CSV and PDF lists' },
  { key: 'manage_settings', label: 'Settings', module: 'Settings', desc: 'Change school details, backup and message settings' },
  { key: 'manage_users', label: 'Team and access', module: 'Settings', desc: 'Add staff logins and change what they can do' },
];

const ALL = (value) => Object.fromEntries(MODULE_PERMISSIONS.map((p) => [p.key, value]));

/**
 * What each role can do until the owner changes it for one person.
 * Owner: everything, always. Admin: everything except managing the team.
 * Moderator: teaching work only (students, attendance, exam marks).
 */
export const ROLE_DEFAULTS = {
  owner: ALL(true),
  admin: { ...ALL(true), manage_users: false },
  moderator: { ...ALL(false), view_students: true, view_attendance: true, mark_attendance: true, manage_exams: true },
};

export const ROLE_INFO = {
  owner: 'Can do everything',
  admin: 'Everything except adding or changing team logins',
  moderator: 'Only students list, attendance and exam marks',
};

/** The permissions a person really has: role defaults, plus the owner's changes for that person. */
export function effectivePermissions(profile) {
  const role = ROLE_DEFAULTS[profile?.role] ? profile.role : 'moderator';
  if (role === 'owner') return ROLE_DEFAULTS.owner;
  return profile?.permissions_custom ? { ...ROLE_DEFAULTS[role], ...profile.permissions } : { ...ROLE_DEFAULTS[role] };
}

/** The first owner login ever made (the person who set up the app). It can never be changed or removed. */
export function findMainOwnerId(users = []) {
  const owners = users.filter((u) => u.role === 'owner' && u.id !== 'owner-session');
  owners.sort((a, b) => String(a.created_at || '9').localeCompare(String(b.created_at || '9')) || String(a.id).localeCompare(String(b.id)));
  return owners[0]?.id || null;
}

/** Refuses changes that would touch the main owner or create a second owner (checked again here, not only on screen). */
async function guardTeamChange(userId, newRole) {
  if (newRole === 'owner') return 'Only the first login is the owner. Choose Admin or Moderator.';
  const { data } = await supabase.from('user_profiles').select('id, role, created_at');
  if (userId === findMainOwnerId(data || [])) return 'The main owner login cannot be changed or removed.';
  return null;
}

export function getActiveOwnerIdentity() {
  const academy = getStoredAcademySettings();
  return {
    email: academy.email || 'admin@institution.edu',
    name: academy.owner_name || 'Institution Administrator',
  };
}

export const OWNER_EMAIL = 'admin@institution.edu';

export const getModeratorPermissions = () => ({ ...ROLE_DEFAULTS.moderator });
export const getAdminPermissions = () => ({ ...ROLE_DEFAULTS.admin });

/**
 * Fallback Owner Profile (Restricted strictly to verified system owner)
 */
export function getFallbackOwnerProfile(user) {
  const allPerms = ALL(true);

  return {
    id: user?.id || 'owner-session',
    email: user?.email || OWNER_EMAIL,
    full_name: user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Institution Owner',
    role: 'owner',
    permissions: allPerms,
    is_active: true,
  };
}

/**
 * Fallback Staff Profile for Moderators and Admins
 */
export function getFallbackStaffProfile(user, role = 'moderator', permissions = null) {
  const cleanRole = ['owner', 'admin', 'moderator'].includes(role) ? role : 'moderator';
  return {
    id: user?.id || 'staff-session',
    email: user?.email || '',
    full_name: user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Staff Member',
    role: cleanRole,
    permissions: permissions || (cleanRole === 'owner' ? getFallbackOwnerProfile(user).permissions : (cleanRole === 'admin' ? getAdminPermissions() : getModeratorPermissions())),
    permissions_custom: Boolean(user?.app_metadata?.permissions_custom),
    is_active: user?.app_metadata?.is_active ?? true,
  };
}

/**
 * Fetches the user profile from public.user_profiles with strict owner verification
 */
export async function fetchUserProfile(user) {
  if (!user || !user.id) {
    return null;
  }

  // Role comes only from app_metadata (server-controlled) or the local session; never from the email text.
  const isExplicitOwner = user.role === 'owner' || user.app_metadata?.role === 'owner';
  const appRole = isExplicitOwner ? 'owner' : (user.app_metadata?.role || 'moderator');
  const appPermissions = user.app_metadata?.permissions;

  if (!supabase || !isSupabaseConfigured) {
    return isExplicitOwner ? getFallbackOwnerProfile(user) : getFallbackStaffProfile(user, appRole, appPermissions);
  }

  try {
    const { data: profile, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    // 1. If database profile exists, use it directly (guaranteeing full permissions for owner)
    if (!error && profile) {
      if (isExplicitOwner) profile.role = 'owner';
      profile.permissions = effectivePermissions(profile);
      return profile;
    }

    // 2. If table is missing, inaccessible, or row doesn't exist
    if (isExplicitOwner) {
      return getFallbackOwnerProfile(user);
    }

    return getFallbackStaffProfile(user, appRole, appPermissions);
  } catch (err) {
    console.warn('Error fetching user profile:', err);
    if (isExplicitOwner) {
      return getFallbackOwnerProfile(user);
    }
    return getFallbackStaffProfile(user, appRole, appPermissions);
  }
}

/**
 * Checks if a profile may do something. No profile yet (still loading) means no.
 */
export function hasPermission(profile, permissionKey) {
  if (!permissionKey) return true;
  if (!profile) return false;
  if (profile.is_active === false) return false;
  return effectivePermissions(profile)[permissionKey] === true;
}

/**
 * Helper role checks
 */
export function isOwner(profile) {
  return profile?.role === 'owner';
}

export function isAdmin(profile) {
  return profile?.role === 'admin' || profile?.role === 'owner';
}

export function isModerator(profile) {
  return profile?.role === 'moderator';
}

/**
 * API Client Helpers for /api/manage-users & Local Database Fallback
 */
export async function fetchUsersList(token) {
  // 1. Try serverless endpoint if online and token provided
  if (getStorageMode() !== 'offline' && token) {
    try {
      const res = await fetch('/api/manage-users?action=list', {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        if (data.ok && Array.isArray(data.users)) {
          return data;
        }
      }
    } catch (err) {
      console.warn('Serverless manage-users unavailable, falling back to local database:', err);
    }
  }

  // 2. Direct database query via unified Supabase / IndexedDB adapter
  try {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Error reading user_profiles table:', error);
    }

    const profiles = Array.isArray(data) ? [...data] : [];
    
    const ownerIdentity = getActiveOwnerIdentity();

    // Ensure the system owner account is represented in the list
    const hasOwner = profiles.some(
      (u) => (u.email || '').toLowerCase() === ownerIdentity.email.toLowerCase() || u.role === 'owner'
    );
    if (!hasOwner) {
      profiles.unshift({
        id: 'owner-session',
        email: ownerIdentity.email,
        full_name: `${ownerIdentity.name} (Owner)`,
        role: 'owner',
        is_active: true,
        permissions: getFallbackOwnerProfile().permissions,
        created_at: new Date().toISOString(),
      });
    }

    return { ok: true, users: profiles };
  } catch (err) {
    const ownerIdentity = getActiveOwnerIdentity();
    return {
      ok: true,
      users: [
        {
          id: 'owner-session',
          email: ownerIdentity.email,
          full_name: `${ownerIdentity.name} (Owner)`,
          role: 'owner',
          is_active: true,
          permissions: getFallbackOwnerProfile().permissions,
          created_at: new Date().toISOString(),
        },
      ],
    };
  }
}

export async function createUserAccount(token, payload) {
  if (getStorageMode() !== 'offline' && token) {
    try {
      const res = await fetch('/api/manage-users', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'create_user', ...payload }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Serverless create user failed, creating in local database:', err);
    }
  }

  // Direct database creation
  try {
    const cleanEmail = (payload.email || '').trim().toLowerCase();
    if (!cleanEmail) return { ok: false, error: 'Enter a username.' };
    const { data: existing } = await supabase.from('user_profiles').select('id, email');
    if ((existing || []).some((u) => (u.email || '').toLowerCase() === cleanEmail)) {
      return { ok: false, error: `The username "${cleanEmail}" is already used. Choose another one.` };
    }
    const newId = 'usr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const role = payload.role === 'admin' ? 'admin' : 'moderator'; // only the first login is the owner
    const permissions = { ...ROLE_DEFAULTS[role] };

    const newUser = {
      id: newId,
      email: cleanEmail,
      full_name: payload.full_name || cleanEmail.split('@')[0],
      role,
      permissions,
      permissions_custom: false,
      is_active: true,
      // Offline accounts are checked locally, so they need a hash. Cloud accounts use Supabase Auth.
      password_hash: getStorageMode() !== 'cloud' && payload.password ? await hashPassword(payload.password) : undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase.from('user_profiles').insert(newUser);
    if (error) {
      return { ok: false, error: error.message || 'Failed to insert user profile.' };
    }
    return { ok: true, message: 'Team member added. They can log in now.', user: newUser };
  } catch (err) {
    return { ok: false, error: err.message || 'Error creating user profile.' };
  }
}

export async function updateUserRole(token, userId, newRole) {
  if (getStorageMode() !== 'offline' && token) {
    try {
      const res = await fetch('/api/manage-users', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'update_role', userId, role: newRole }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Serverless update role failed, saving to database:', err);
    }
  }

  try {
    const refused = await guardTeamChange(userId, newRole);
    if (refused) return { ok: false, error: refused };
    const { error } = await supabase
      .from('user_profiles')
      // A new role starts from that role's normal permissions
      .update({ role: newRole, permissions: { ...(ROLE_DEFAULTS[newRole] || ROLE_DEFAULTS.moderator) }, permissions_custom: false, updated_at: new Date().toISOString() })
      .eq('id', userId);

    if (error) return { ok: false, error: error.message };
    return { ok: true, message: 'User role updated successfully.' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function updateUserPermissions(token, userId, permissions) {
  if (getStorageMode() !== 'offline' && token) {
    try {
      const res = await fetch('/api/manage-users', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'update_permissions', userId, permissions }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Serverless update permissions failed, saving to database:', err);
    }
  }

  try {
    const { error } = await supabase
      .from('user_profiles')
      .update({ permissions, permissions_custom: true, updated_at: new Date().toISOString() })
      .eq('id', userId);

    if (error) return { ok: false, error: error.message };
    return { ok: true, message: 'User permissions updated successfully.' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function toggleUserActive(token, userId, isActive) {
  if (getStorageMode() !== 'offline' && token) {
    try {
      const res = await fetch('/api/manage-users', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'toggle_active', userId, is_active: isActive }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Serverless toggle active failed, saving to database:', err);
    }
  }

  try {
    const refused = await guardTeamChange(userId);
    if (refused) return { ok: false, error: refused };
    const { error } = await supabase
      .from('user_profiles')
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq('id', userId);

    if (error) return { ok: false, error: error.message };
    return { ok: true, message: `Account status updated to ${isActive ? 'Active' : 'Inactive'}.` };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function deleteUserAccount(token, userId) {
  if (getStorageMode() !== 'offline' && token) {
    try {
      const res = await fetch('/api/manage-users', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'delete_user', userId }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        return await res.json();
      }
    } catch (err) {
      console.warn('Serverless delete user failed, deleting from database:', err);
    }
  }

  try {
    const refused = await guardTeamChange(userId);
    if (refused) return { ok: false, error: refused };
    const { error } = await supabase.from('user_profiles').delete().eq('id', userId);
    if (error) return { ok: false, error: error.message };
    return { ok: true, message: 'Staff account removed successfully.' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

