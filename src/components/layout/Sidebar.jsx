import React from 'react';
import {
  LayoutDashboard,
  Users,
  BookOpen,
  CalendarCheck,
  CreditCard,
  Award,
  Bell,
  Settings,
  LogOut,
  ShieldCheck,
  Shield,
  FileSpreadsheet,
  BarChart3,
  IdCard,
} from 'lucide-react';
import { hasPermission } from '../../lib/authService';
import { LANGUAGES, getUiLanguage, setUiLanguage } from '../../lib/i18n';
import { useAcademySettings } from '../../lib/academySettings';

/**
 * Simplified Enterprise Navigation Sidebar
 * Exact labels: Dashboard, Students, Batches, Attendance, Parents, Fees, Exams, Notifications, Settings
 */
export default function Sidebar({
  activePage,
  onNavigate,
  isOpen,
  onClose,
  onLogout,
  counts = {},
  user,
  currentUserProfile,
}) {
  const branding = useAcademySettings();

  const rawStaffName =
    currentUserProfile?.full_name ||
    user?.user_metadata?.full_name ||
    user?.email?.split('@')[0] ||
    branding.owner_name ||
    'Owner';

  const isPersonalDev =
    rawStaffName.toLowerCase().includes('dhruv') ||
    rawStaffName.toLowerCase().includes('dushah') ||
    (user?.email || '').toLowerCase().includes('dushah');

  const staffName = isPersonalDev
    ? (branding.owner_name || 'Owner')
    : rawStaffName;

  const userRole = (currentUserProfile?.role || user?.role || 'owner').toLowerCase();
  const roleDisplay =
    userRole === 'owner' ? 'Owner' : userRole === 'admin' ? 'Admin' : 'Moderator';

  const userInitials = (staffName || 'IA')
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .join('')
    .substring(0, 2)
    .toUpperCase();

  // Exact 9 primary navigation modules
  const allNavItems = [
    {
      id: 'dashboard',
      label: 'Home',
      icon: LayoutDashboard,
      permission: null, // Always accessible
    },
    {
      id: 'students',
      label: 'Students',
      icon: Users,
      badge: counts.students !== undefined ? String(counts.students) : '0',
      permission: 'view_students',
    },
    {
      id: 'batches',
      label: 'Classes',
      icon: BookOpen,
      badge: counts.batches !== undefined ? String(counts.batches) : '0',
      permission: 'manage_batches',
    },
    {
      id: 'attendance',
      label: 'Attendance',
      icon: CalendarCheck,
      badge: 'Live',
      permission: 'view_attendance',
    },
    {
      id: 'fees',
      label: 'Fees',
      icon: CreditCard,
      permission: 'manage_fees',
    },
    {
      id: 'exams',
      label: 'Exams',
      icon: Award,
      permission: 'manage_exams',
    },
    {
      id: 'notifications',
      label: 'Messages',
      icon: Bell,
      badge: counts.notifications > 0 ? String(counts.notifications) : null,
      permission: 'send_notifications',
    },
    {
      id: 'certificates',
      label: 'Certificates',
      icon: IdCard,
      permission: 'view_students',
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: BarChart3,
      permission: 'view_reports',
    },
    {
      id: 'import',
      label: 'Import Data',
      icon: FileSpreadsheet,
      permission: 'import_data',
    },
    {
      id: 'settings',
      label: 'Settings',
      icon: Settings,
      permission: 'manage_settings',
    },
  ];

  const [language, setLanguage] = React.useState(getUiLanguage);

  // Menu in three small groups instead of one long list
  const groups = [
    ['Every day', ['dashboard', 'attendance', 'fees', 'notifications']],
    ['Student work', ['students', 'batches', 'exams', 'certificates']],
    ['Office', ['reports', 'import', 'settings']],
  ];

  const handleNavClick = (id) => {
    onNavigate(id);
    if (onClose) onClose();
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && <div className="sidebar-backdrop" onClick={onClose} />}

      <aside className={`erp-sidebar ${isOpen ? 'open' : ''}`}>
        {/* Brand Header */}
        <div className="sidebar-header">
          <div className="brand-wrapper">
            <div className="brand-crest">
              {branding.logo_url ? (
                <img
                  src={branding.logo_url}
                  alt="Logo"
                  style={{ width: '26px', height: '26px', objectFit: 'contain' }}
                />
              ) : (
                <img src="/logo.svg" alt="SMS" style={{ width: '30px', height: '30px', borderRadius: '8px' }} />
              )}
            </div>
            <div>
              <div className="brand-title">SMS</div>
              <div className="brand-subtitle">Student Management System</div>
            </div>
          </div>

          <div className="sidebar-badge-strip">
            <span>Academic Portal</span>
            <span style={{ fontWeight: 600 }}>
              {counts.students ? `${counts.students} Students` : 'SMS Portal'}
            </span>
          </div>
        </div>


        {/* Navigation Section */}
        <nav className="sidebar-nav">
          {groups.map(([group, ids]) => {
            const items = ids.map((id) => allNavItems.find((item) => item.id === id))
              .filter((item) => item && hasPermission(currentUserProfile, item.permission));
            if (!items.length) return null;
            return (
              <React.Fragment key={group}>
                <div className="nav-section-title">{group}</div>
                {items.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon className="nav-icon" />
                <span>{item.label}</span>
                {item.badge && <span className="nav-badge">{item.badge}</span>}
              </button>
            );
                })}
              </React.Fragment>
            );
          })}
        </nav>

        {/* Sidebar Footer with Logged In User Profile */}
        <div className="sidebar-footer">
          <select
            className="language-pick"
            data-no-i18n
            aria-label="Screen language"
            value={language}
            onChange={(e) => { setLanguage(e.target.value); setUiLanguage(e.target.value); }}
          >
            {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
          <div className="user-snippet">
            <div className="user-avatar" title={user?.email || 'Profile'}>
              {userInitials}
            </div>
            <div className="user-info">
              <div className="user-name" title={staffName}>
                {staffName}
              </div>
              <div
                className="user-role"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  color: userRole === 'owner' ? 'var(--gold-primary)' : '#94a3b8',
                }}
              >
                {userRole === 'owner' ? <ShieldCheck size={12} /> : <Shield size={12} />}
                <span>{roleDisplay}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="btn btn-sm btn-outline"
              style={{
                padding: '6px',
                borderColor: 'var(--border-navy)',
                background: 'transparent',
                color: '#94a3b8',
              }}
              title="Sign Out"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
