/**
 * Centralized Role-Based Access Control (RBAC) Architecture for Hirevoxa Admin
 * Defines canonical admin roles, fine-grained permission flags, table-driven permission matrix,
 * legacy role normalization, and role-based field redaction.
 */

export const ADMIN_ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  OPERATIONS_ADMIN: 'operations_admin',
  RECRUITER: 'recruiter',
  SUPPORT_ADMIN: 'support_admin',
  ANALYST: 'analyst'
});

export const PERMISSIONS = Object.freeze({
  MANAGE_TEAM: 'manage_team',
  INVITE_ADMIN: 'invite_admin',
  REVOKE_ADMIN: 'revoke_admin',
  CHANGE_ADMIN_ROLES: 'change_admin_roles',
  MANAGE_EMPLOYERS: 'manage_employers',
  MANAGE_CANDIDATES: 'manage_candidates',
  MANAGE_JOBS: 'manage_jobs',
  MANAGE_APPLICATIONS: 'manage_applications',
  MONITOR_INTERVIEWS: 'monitor_interviews',
  VIEW_OPERATIONAL_ANALYTICS: 'view_operational_analytics',
  VIEW_AUDIT_LOGS: 'view_audit_logs',
  VIEW_SETTINGS: 'view_settings',
  MANAGE_SETTINGS: 'manage_settings',
  HANDLE_SUPPORT_TICKETS: 'handle_support_tickets',
  VIEW_SUPPORT_TICKETS: 'view_support_tickets',
  EXPORT_REPORTS: 'export_reports'
});

/**
 * Table-driven Role Permissions Matrix.
 * Super Admin has full platform privileges.
 * Analyst is strictly read-only for aggregate dashboards and approved exports.
 * Per Amendment 7: VIEW_AUDIT_LOGS, VIEW_SETTINGS, and VIEW_SUPPORT_TICKETS are excluded from ANALYST.
 */
export const ROLE_PERMISSIONS = Object.freeze({
  [ADMIN_ROLES.SUPER_ADMIN]: Object.freeze(Object.values(PERMISSIONS)),

  [ADMIN_ROLES.OPERATIONS_ADMIN]: Object.freeze([
    PERMISSIONS.MANAGE_EMPLOYERS,
    PERMISSIONS.MANAGE_CANDIDATES,
    PERMISSIONS.MANAGE_JOBS,
    PERMISSIONS.MANAGE_APPLICATIONS,
    PERMISSIONS.MONITOR_INTERVIEWS,
    PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS,
    PERMISSIONS.HANDLE_SUPPORT_TICKETS,
    PERMISSIONS.VIEW_SUPPORT_TICKETS,
    PERMISSIONS.EXPORT_REPORTS
  ]),

  [ADMIN_ROLES.RECRUITER]: Object.freeze([
    PERMISSIONS.MANAGE_CANDIDATES,
    PERMISSIONS.MANAGE_JOBS,
    PERMISSIONS.MANAGE_APPLICATIONS,
    PERMISSIONS.MONITOR_INTERVIEWS,
    PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS
  ]),

  [ADMIN_ROLES.SUPPORT_ADMIN]: Object.freeze([
    PERMISSIONS.HANDLE_SUPPORT_TICKETS,
    PERMISSIONS.VIEW_SUPPORT_TICKETS,
    PERMISSIONS.MANAGE_EMPLOYERS,
    PERMISSIONS.MANAGE_CANDIDATES
  ]),

  [ADMIN_ROLES.ANALYST]: Object.freeze([
    PERMISSIONS.VIEW_OPERATIONAL_ANALYTICS,
    PERMISSIONS.EXPORT_REPORTS
  ])
});

/**
 * Normalizes legacy and canonical admin role identifiers.
 * Preserves legacy database documents:
 * - null or undefined -> 'super_admin' (preserving authController legacy behavior: null becomes 'owner')
 * - 'owner' -> 'super_admin'
 * - 'ops_admin' -> 'operations_admin'
 * - 'analyst' -> 'analyst'
 */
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

/**
 * Validates whether a specific admin role possesses a required permission.
 */
export function hasPermission(adminRole, permission) {
  const normalizedRole = normalizeAdminRole(adminRole);
  if (!normalizedRole) return false;
  const permissions = ROLE_PERMISSIONS[normalizedRole] || [];
  return permissions.includes(permission);
}

/**
 * MongoDB query criteria that authoritatively identifies all Super Admin documents,
 * including legacy documents with role 'admin' and adminRole null, undefined, '', or 'owner'.
 */
export const SUPER_ADMIN_MONGO_CRITERIA = Object.freeze({
  role: 'admin',
  $or: [
    { adminRole: { $in: ['super_admin', 'owner', null, ''] } },
    { adminRole: { $exists: false } }
  ]
});

/**
 * Checks if a user object or (role, adminRole) pair corresponds to a Super Admin,
 * including legacy representations.
 */
export function isSuperAdminUser(userOrRole, maybeAdminRole) {
  if (typeof userOrRole === 'object' && userOrRole !== null) {
    if (userOrRole.role !== 'admin') return false;
    return normalizeAdminRole(userOrRole.adminRole) === ADMIN_ROLES.SUPER_ADMIN;
  }
  if (userOrRole !== 'admin') return false;
  return normalizeAdminRole(maybeAdminRole) === ADMIN_ROLES.SUPER_ADMIN;
}

/**
 * Field-level redaction per role (least privilege).
 * Guarantees passwords, tokens, resume contents, and raw message bodies
 * are never returned in administrative API responses.
 */
export function redactSensitiveFields(data, role) {
  if (!data) return data;

  if (Array.isArray(data)) {
    return data.map((item) => redactSensitiveFields(item, role));
  }

  if (typeof data !== 'object') {
    return data;
  }

  // Clone to avoid mutating original objects
  const clean = { ...(data.toObject ? data.toObject() : data) };

  // Always strip security-critical secrets across all administrative roles
  delete clean.password;
  delete clean.passwordHash;
  delete clean.token;
  delete clean.tokenHash;
  delete clean.tokens;
  delete clean.verificationToken;
  delete clean.resetPasswordToken;

  // Never return raw resume binary data or private candidate file contents
  delete clean.resumeData;
  delete clean.resumeContent;
  delete clean.resumeBuffer;

  // Redact private communication message bodies from overview/listing views
  if (clean.messages && Array.isArray(clean.messages)) {
    clean.messages = clean.messages.map((m) => {
      const { body, text, content, ...meta } = m;
      return meta;
    });
  }

  // For read-only analysts, redact detailed personal contact info from user records
  const normalizedRole = normalizeAdminRole(role);
  if (normalizedRole === ADMIN_ROLES.ANALYST) {
    if (clean.phone) clean.phone = '[REDACTED]';
  }

  return clean;
}

