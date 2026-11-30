/**
 * Frontend Role-Based Access Control (RBAC) Definitions for Hirevoxa Admin
 * Mirrors backend permissions and canonical role hierarchy.
 */

export const ADMIN_ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  OPERATIONS_ADMIN: 'operations_admin',
  RECRUITER: 'recruiter',
  SUPPORT_ADMIN: 'support_admin',
  ANALYST: 'analyst'
});

export const OWNERSHIP_LEVELS = Object.freeze({
  PRIMARY_OWNER: 'primary_owner',
  SUPER_ADMIN: 'super_admin'
});

export const PERMISSIONS = Object.freeze({
  MANAGE_SUPER_ADMINS: 'manage_super_admins',
  TRANSFER_OWNERSHIP: 'transfer_ownership',
  MANAGE_TEAM: 'manage_team',
  INVITE_ADMIN: 'invite_admin',
  REVOKE_ADMIN: 'revoke_admin',
  CHANGE_ADMIN_ROLES: 'change_admin_roles',
  VIEW_EMPLOYERS: 'view_employers',
  MANAGE_EMPLOYERS: 'manage_employers',
  VIEW_CANDIDATES: 'view_candidates',
  MANAGE_CANDIDATES: 'manage_candidates',
  VIEW_JOBS: 'view_jobs',
  MANAGE_JOBS: 'manage_jobs',
  VIEW_APPLICATIONS: 'view_applications',
  MANAGE_APPLICATIONS: 'manage_applications',
  VIEW_INTERVIEWS: 'view_interviews',
  VIEW_OPERATIONAL_ANALYTICS: 'view_operational_analytics',
  VIEW_EMAIL_MONITORING: 'view_email_monitoring',
  VIEW_AUDIT_LOGS: 'view_audit_logs',
  VIEW_SETTINGS: 'view_settings',
  MANAGE_SETTINGS: 'manage_settings',
  VIEW_SUPPORT_TICKETS: 'view_support_tickets',
  HANDLE_SUPPORT_TICKETS: 'handle_support_tickets',
  EXPORT_REPORTS: 'export_reports',
  VIEW_FINANCIALS: 'view_financials',
  MANAGE_FINANCIALS: 'manage_financials'
});

export const ROLE_PERMISSIONS = Object.freeze({
  [ADMIN_ROLES.SUPER_ADMIN]: Object.freeze(Object.values(PERMISSIONS)),

  [ADMIN_ROLES.OPERATIONS_ADMIN]: Object.freeze([
    PERMISSIONS.VIEW_EMPLOYERS,
    PERMISSIONS.MANAGE_EMPLOYERS,
    PERMISSIONS.VIEW_CANDIDATES,
    PERMISSIONS.MANAGE_CANDIDATES,
    PERMISSIONS.VIEW_JOBS,
    PERMISSIONS.MANAGE_JOBS,
    PERMISSIONS.VIEW_APPLICATIONS,
    PERMISSIONS.MANAGE_APPLICATIONS,
    PERMISSIONS.VIEW_INTERVIEWS,
    PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS,
    PERMISSIONS.VIEW_EMAIL_MONITORING,
    PERMISSIONS.VIEW_AUDIT_LOGS,
    PERMISSIONS.VIEW_SETTINGS,
    PERMISSIONS.VIEW_SUPPORT_TICKETS,
    PERMISSIONS.HANDLE_SUPPORT_TICKETS,
    PERMISSIONS.EXPORT_REPORTS,
    PERMISSIONS.VIEW_FINANCIALS
  ]),

  [ADMIN_ROLES.RECRUITER]: Object.freeze([
    PERMISSIONS.VIEW_CANDIDATES,
    PERMISSIONS.VIEW_INTERVIEWS,
    PERMISSIONS.VIEW_JOBS,
    PERMISSIONS.VIEW_APPLICATIONS,
    PERMISSIONS.MANAGE_APPLICATIONS,
    PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS
  ]),

  [ADMIN_ROLES.SUPPORT_ADMIN]: Object.freeze([
    PERMISSIONS.VIEW_SUPPORT_TICKETS,
    PERMISSIONS.HANDLE_SUPPORT_TICKETS,
    PERMISSIONS.VIEW_EMPLOYERS,
    PERMISSIONS.VIEW_CANDIDATES,
    PERMISSIONS.VIEW_INTERVIEWS
  ]),

  [ADMIN_ROLES.ANALYST]: Object.freeze([
    PERMISSIONS.VIEW_CANDIDATES,
    PERMISSIONS.VIEW_INTERVIEWS,
    PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS,
    PERMISSIONS.VIEW_EMAIL_MONITORING,
    PERMISSIONS.EXPORT_REPORTS
  ])
});

export function normalizeAdminRole(role) {
  if (role === null || role === undefined || role === '') {
    return ADMIN_ROLES.SUPER_ADMIN;
  }
  const raw = String(role).trim().toLowerCase();
  switch (raw) {
    case 'super_admin':
    case 'owner':
      return ADMIN_ROLES.SUPER_ADMIN;
    case 'operations_admin':
    case 'ops_admin':
      return ADMIN_ROLES.OPERATIONS_ADMIN;
    case 'recruiter':
      return ADMIN_ROLES.RECRUITER;
    case 'support_admin':
      return ADMIN_ROLES.SUPPORT_ADMIN;
    case 'analyst':
      return ADMIN_ROLES.ANALYST;
    default:
      return null;
  }
}

export function hasPermission(adminRole, permission) {
  const normalizedRole = normalizeAdminRole(adminRole);
  if (!normalizedRole) return false;
  const permissions = ROLE_PERMISSIONS[normalizedRole] || [];
  return permissions.includes(permission);
}

export function isPrimaryOwner(user) {
  if (!user) return false;
  if (user.role !== 'admin') return false;
  const normalized = normalizeAdminRole(user.adminRole);
  if (normalized !== ADMIN_ROLES.SUPER_ADMIN) return false;
  return Boolean(user.isPrimaryOwner);
}


